import {clerkMiddleware, createRouteMatcher} from '@clerk/nextjs/server';
import {NextResponse} from 'next/server';
import type {NextRequest} from 'next/server';
import {Ratelimit} from '@upstash/ratelimit';
import {Redis} from '@upstash/redis';
import {
	DEVICE_COOKIE,
	DEVICE_NOT_PAIRED_PATH,
	isDeviceEnforcementOn,
	type DeviceGateDecision,
} from '@/lib/device-enforcement';
import {checkDeviceGate} from '@/lib/device-gate';

// Initialize rate limiter (optional - gracefully degrades if Redis not configured)
let ratelimit: Ratelimit | null = null;

if (
	process.env.KV_REST_API_URL &&
	process.env.KV_REST_API_TOKEN &&
	process.env.NODE_ENV === 'production'
) {
	const redis = new Redis({
		url: process.env.KV_REST_API_URL,
		token: process.env.KV_REST_API_TOKEN,
	});

	ratelimit = new Ratelimit({
		redis,
		limiter: Ratelimit.slidingWindow(20, '10 s'),
		analytics: true,
		prefix: '@upstash/ratelimit',
	});
}

// Any route under /api. Page routes are deliberately NOT covered - they render
// their own signed-out UI (e.g. `/` and `/kiosk` show a sign-in form) and must
// stay reachable without a Clerk session.
const isApiRoute = createRouteMatcher(['/api/(.*)']);

// Public API allowlist: endpoints that must work WITHOUT a Clerk session
// because they carry their own non-Clerk guard (or are intentionally open).
// Adding a route here removes it from the middleware safety net, so only do it
// when the route enforces its own authentication.
//   - /api/inspector/*        signed httpOnly `inspector_session` cookie
//                             (lib/inspector-auth.ts) - inspectors have no
//                             Clerk accounts at all
//   - /api/cron/*             CRON_SECRET bearer header (Vercel cron)
//   - /api/internal/*         INTERNAL_API_KEY header (server-to-server)
//   - /api/auth/webhook       Svix signature (Clerk webhook)
//   - guardian checklist      signed guardian link token, no Clerk account
//   - /api/sign/*             ISP remote signing: 256-bit link token + emailed
//                             one-time code + httpOnly session cookie
//                             (db/mutations/isp-signatures.ts). Signers are
//                             guardians/consultants with no Clerk account.
//   - /api/copy/*             signed ISP copies: same link token + emailed code
//                             guard as /api/sign (db/mutations/isp-copies.ts)
//   - /api/kiosk/complete-pairing  device pairing happens before any sign-in
//   - /api/auth/code-login    staff/supervisor code sign-in; there is no Clerk
//                             session yet. Guarded by the httpOnly
//                             `ee_device` cookie (paired device) + per-device
//                             lockout, then mints a Clerk sign-in token
//   - /api/devices/this-device  signed-out sign-in screen asks "is this a
//                             paired device?"; answers only from the httpOnly
//                             `ee_device` cookie (lib/device-session.ts)
//   - /api/health             health check
//   - /api/admin/has-admin    first-run bootstrap, must work before any admin
//   - /api/care/log-templates static form definitions, no DB access, no PHI
const isPublicApiRoute = createRouteMatcher([
	'/api/inspector/(.*)',
	'/api/cron/(.*)',
	'/api/internal/(.*)',
	'/api/auth/webhook',
	'/api/guardian-checklists/by-token',
	'/api/guardian-checklists/submit',
	'/api/sign/(.*)',
	'/api/copy/(.*)',
	'/api/kiosk/complete-pairing',
	'/api/auth/code-login',
	'/api/devices/this-device',
	'/api/health',
	'/api/admin/has-admin',
	'/api/care/log-templates',
]);

// Pages a signed-in person on an unpaired device may still open once
// ENFORCE_DEVICE_COOKIE is on: the page that explains why and signs them out,
// and the public ISP signing page, which is gated by its own link token + code
// (not the Clerk session), so a signer who also happens to be signed in on a
// personal device is not bounced away from it.
const isDeviceGateExemptPage = createRouteMatcher([DEVICE_NOT_PAIRED_PATH, '/sign/(.*)', '/copy/(.*)']);

// Clerk middleware with integrated rate limiting
export default clerkMiddleware(async (auth, request: NextRequest) => {
	// Apply rate limiting to API routes (if configured)
	if (ratelimit && request.nextUrl.pathname.startsWith('/api')) {
		const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';

		// Different limits for different route types
		let identifier = ip;

		if (request.nextUrl.pathname.startsWith('/api/auth')) {
			identifier = `auth:${ip}`;
		} else if (request.nextUrl.pathname.startsWith('/api/uploads')) {
			identifier = `upload:${ip}`;
		}

		try {
			const {success, limit: rateLimitMax, remaining, reset} = await ratelimit.limit(identifier);

			if (!success) {
				const response = NextResponse.json({error: 'Too many requests'}, {status: 429});
				response.headers.set('X-RateLimit-Limit', rateLimitMax.toString());
				response.headers.set('X-RateLimit-Remaining', remaining.toString());
				response.headers.set('X-RateLimit-Reset', new Date(reset).toISOString());
				return response;
			}
		} catch (error) {
			// If rate limiting fails, log error but allow request through
			console.error('Rate limiting error:', error);
		}
	}

	// Deny-by-default safety net for API routes.
	//
	// This only guarantees that SOME authenticated Clerk user is present; it is
	// NOT the authorization model. Per-route `requireAuth()` / `requireRole()`
	// checks (lib/auth.ts) still do all fine-grained role and ownership
	// authorization and must stay in place. The point of this block is that a
	// new route which forgets its own check fails closed instead of being
	// silently public.
	//
	// A 401 JSON body is returned rather than a sign-in redirect: these are
	// fetch() callers, and a redirect would be useless to them.
	const isApi = isApiRoute(request);
	const isPublicApi = isPublicApiRoute(request);

	if (isApi && !isPublicApi) {
		const {userId} = await auth();

		if (!userId) {
			return NextResponse.json({error: 'Unauthorized'}, {status: 401});
		}
	}

	// Paired devices only (code sign-in plan, section 5). Off until
	// ENFORCE_DEVICE_COOKIE=true. Once on, a signed-in person who is neither
	// on an active paired device nor an admin is turned away from every API
	// route (401) and every page (sent to /device-not-paired, which lets them
	// sign out). Signed-out requests are untouched: the sign-in screen and the
	// public API routes must keep working.
	if (
		isDeviceEnforcementOn() &&
		!isPublicApi &&
		!isDeviceGateExemptPage(request)
	) {
		const {userId} = await auth();

		if (userId) {
			let decision: DeviceGateDecision;
			try {
				decision = await checkDeviceGate(
					userId,
					request.cookies.get(DEVICE_COOKIE)?.value ?? null
				);
			} catch (error) {
				// Fail closed for data, open for page shells: a page with no
				// working API shows nothing anyway.
				console.error('Device check failed:', error);
				if (isApi) {
					return NextResponse.json(
						{error: 'Device check unavailable'},
						{status: 503}
					);
				}
				return;
			}

			if (decision === 'block') {
				if (isApi) {
					return NextResponse.json(
						{error: 'device_not_paired'},
						{status: 401}
					);
				}
				return NextResponse.redirect(
					new URL(DEVICE_NOT_PAIRED_PATH, request.url)
				);
			}
		}
	}
});

export const config = {
	matcher: [
		// Skip Next.js internals and all static files, unless found in search params
		'/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
		// Always run for API routes
		'/(api|trpc)(.*)',
	],
};
