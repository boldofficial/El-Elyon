// POST /api/auth/code-login - sign a staff member or supervisor in with
// their code, on a paired facility device.
//
// Public in src/proxy.ts (there is no Clerk session yet). Its own guard is
// the httpOnly `ee_device` cookie: without an active paired device, no code
// is even looked at.
//
// On success it returns a 60-second Clerk sign-in token ("ticket"); the
// browser exchanges it with signIn.create({strategy: 'ticket'}) and from
// then on it is an ordinary Clerk session, so every existing requireAuth /
// requireRole check works unchanged.
//
// Plan: docs/plans/2026-11-23-001-feat-code-login-plan.md (section 4)

import {NextResponse} from 'next/server';
import {clerkClient} from '@clerk/nextjs/server';
import {findCodeLoginCandidate} from '@/db/queries/login-code';
import {recordCodeFailure, resetCodeFailures} from '@/db/mutations/devices';
import {logAudit} from '@/lib/db-helpers';
import {getPairedDevice} from '@/lib/device-session';
import {
	decideCodeLogin,
	getLoginCodePepper,
	hashLoginCode,
	normalizeLoginCode,
} from '@/lib/login-code';

const TICKET_LIFETIME_SECONDS = 60;

function lockedResponse(lockedUntil: Date, now: Date) {
	const retryAfterSeconds = Math.max(
		1,
		Math.ceil((lockedUntil.getTime() - now.getTime()) / 1000)
	);
	return NextResponse.json(
		{error: 'locked', retryAfterSeconds},
		{status: 429, headers: {'Retry-After': String(retryAfterSeconds)}}
	);
}

export async function POST(request: Request) {
	const pepper = getLoginCodePepper();
	if (!pepper) {
		console.error('Code sign-in is off: LOGIN_CODE_PEPPER is missing or too short');
		return NextResponse.json({error: 'unavailable'}, {status: 503});
	}

	const device = await getPairedDevice();
	if (!device) {
		return NextResponse.json({error: 'device_not_paired'}, {status: 403});
	}

	const now = new Date();
	if (device.lockedUntil && device.lockedUntil > now) {
		return lockedResponse(device.lockedUntil, now);
	}

	let rawCode: unknown;
	try {
		rawCode = (await request.json())?.code;
	} catch {
		rawCode = undefined;
	}

	// A malformed entry still counts as a miss: the keypad can only produce
	// well-formed codes, so anything else is not our sign-in screen.
	const code = typeof rawCode === 'string' ? normalizeLoginCode(rawCode) : null;
	const candidate = code ? await findCodeLoginCandidate(hashLoginCode(code, pepper)) : null;
	const decision = decideCodeLogin(candidate, device.location);

	if (!decision.ok) {
		const {attempts, lockedUntil} = await recordCodeFailure(device.id, now);

		await logAudit({
			clerkUserId: candidate?.clerkUserId ?? null,
			event: 'CODE_LOGIN_FAILED',
			details:
				`reason=${code ? decision.reason : 'malformed'} attempt=${attempts}` +
				(candidate ? ` employee=${candidate.employeeId}` : '') +
				(lockedUntil ? ` locked_until=${lockedUntil.toISOString()}` : ''),
			deviceId: device.deviceId,
			location: device.location,
		});

		if (lockedUntil) return lockedResponse(lockedUntil, now);
		return NextResponse.json({error: 'not_recognised'}, {status: 401});
	}

	let ticket: string;
	try {
		const client = await clerkClient();
		const signInToken = await client.signInTokens.createSignInToken({
			userId: decision.clerkUserId,
			expiresInSeconds: TICKET_LIFETIME_SECONDS,
		});
		ticket = signInToken.token;
	} catch (error) {
		// Don't count this against the device: the code was right.
		console.error('Code sign-in: Clerk sign-in token failed:', error);
		return NextResponse.json({error: 'unavailable'}, {status: 503});
	}

	await resetCodeFailures(device.id);

	await logAudit({
		clerkUserId: decision.clerkUserId,
		event: 'CODE_LOGIN_SUCCESS',
		details: `employee=${candidate!.employeeId} device="${device.deviceName}"`,
		deviceId: device.deviceId,
		location: device.location,
	});

	return NextResponse.json({ticket});
}
