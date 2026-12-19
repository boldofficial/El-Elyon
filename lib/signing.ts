import {createHash, randomBytes, randomInt, timingSafeEqual} from 'node:crypto';

/**
 * Primitives for native ISP signing. Server-only.
 *
 * Remote signing is guarded three ways: a 256-bit link token (only its hash is
 * stored), a 6-digit code emailed separately (hash stored, 10-minute expiry,
 * 10 wrong guesses per link, whatever the number of codes), and after the code is verified a short-lived session secret
 * kept in an httpOnly cookie (its hash replaces the code hash on the row).
 */

export const SIGN_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const OTP_TTL_MS = 10 * 60 * 1000;
/** Wrong codes allowed per link, across every code sent for it; a new link resets it. */
export const OTP_MAX_ATTEMPTS = 10;
export const OTP_RESEND_GAP_MS = 60 * 1000;
export const SIGN_SESSION_TTL_MS = 60 * 60 * 1000;
export const LINK_RESEND_GAP_MS = 10 * 60 * 1000;
export const SIGN_SESSION_COOKIE = 'isp_sign_session';
/** Signed-copy links (DECIDED 12/18): 30 days, same code + session guard as signing. */
export const COPY_LINK_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const COPY_SESSION_COOKIE = 'isp_copy_session';
export const MAX_SIGNATURE_IMAGE_CHARS = 150_000;

export {CONSENT_TEXT, CONSENT_VERSION} from './forms/consent';

function sha256(value: string) {
	return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** New link token (sent in the email) and the hash to store. */
export function newLinkToken() {
	const token = randomBytes(32).toString('base64url');
	return {token, tokenHash: hashLinkToken(token)};
}

export function hashLinkToken(token: string) {
	return sha256(`link:${token}`);
}

/** Link tokens are 43 base64url characters; reject anything else early. */
export function isWellFormedToken(token: unknown): token is string {
	return typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);
}

export function newOtp(signatureId: string) {
	const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
	return {code, otpHash: hashOtp(signatureId, code)};
}

export function hashOtp(signatureId: string, code: string) {
	return sha256(`otp:${signatureId}:${code}`);
}

export function newSessionSecret() {
	const secret = randomBytes(32).toString('base64url');
	return {secret, sessionHash: hashSession(secret)};
}

export function hashSession(secret: string) {
	return sha256(`session:${secret}`);
}

/** Constant-time comparison of two hex digests. */
export function safeEqualHex(a: string | null | undefined, b: string | null | undefined) {
	if (!a || !b || a.length !== b.length) return false;
	return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

/** "guardian@example.com" → "g*******@example.com" */
export function maskEmail(email: string) {
	const [user, domain] = email.split('@');
	if (!domain) return '***';
	return `${user.slice(0, 1)}${'*'.repeat(Math.max(2, user.length - 1))}@${domain}`;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function isEmail(value: unknown): value is string {
	return typeof value === 'string' && value.length <= 255 && EMAIL_RE.test(value);
}

export type SignatureInput =
	| {signatureKind: 'drawn'; signatureImage: string}
	| {signatureKind: 'typed'; typedSignature: string};

/**
 * Validates a submitted signature. Drawn signatures must be a PNG data URL
 * (checked down to the PNG magic bytes) under the size cap; typed ones a
 * non-empty name. Returns a clean value or an error message.
 */
export function parseSignatureInput(body: unknown): {ok: true; value: SignatureInput} | {ok: false; error: string} {
	const b = (body ?? {}) as Record<string, unknown>;
	if (b.signatureKind === 'typed') {
		const typed = typeof b.typedSignature === 'string' ? b.typedSignature.trim() : '';
		if (typed.length < 2 || typed.length > 120) return {ok: false, error: 'Type your full name to sign'};
		return {ok: true, value: {signatureKind: 'typed', typedSignature: typed}};
	}
	if (b.signatureKind === 'drawn') {
		const img = typeof b.signatureImage === 'string' ? b.signatureImage : '';
		const prefix = 'data:image/png;base64,';
		if (!img.startsWith(prefix) || img.length > MAX_SIGNATURE_IMAGE_CHARS) {
			return {ok: false, error: 'The signature image is missing or too large'};
		}
		const payload = img.slice(prefix.length);
		if (!/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) return {ok: false, error: 'The signature image is not valid'};
		const bytes = Buffer.from(payload, 'base64');
		const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
		if (bytes.length < 64 || PNG.some((v, i) => bytes[i] !== v)) {
			return {ok: false, error: 'The signature image is not valid'};
		}
		return {ok: true, value: {signatureKind: 'drawn', signatureImage: img}};
	}
	return {ok: false, error: 'Choose to draw or type your signature'};
}

/** Best-effort client IP from proxy headers (Vercel sets x-forwarded-for). */
export function clientIp(headers: Headers): string | null {
	const xff = headers.get('x-forwarded-for');
	if (xff) return xff.split(',')[0].trim().slice(0, 100) || null;
	return headers.get('x-real-ip')?.slice(0, 100) ?? null;
}
