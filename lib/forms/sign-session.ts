import type {NextRequest, NextResponse} from 'next/server';
import {SIGN_SESSION_COOKIE, SIGN_SESSION_TTL_MS} from '@/lib/signing';

/**
 * The remote signer's session cookie: httpOnly, scoped to this link's API
 * path so two links in one browser never share a session.
 */
export function readSignSession(req: NextRequest) {
	return req.cookies.get(SIGN_SESSION_COOKIE)?.value ?? null;
}

export function writeSignSession(res: NextResponse, token: string, secret: string | null) {
	res.cookies.set(SIGN_SESSION_COOKIE, secret ?? '', {
		httpOnly: true,
		secure: process.env.NODE_ENV === 'production',
		sameSite: 'strict',
		path: `/api/sign/${token}`,
		maxAge: secret ? Math.floor(SIGN_SESSION_TTL_MS / 1000) : 0
	});
	res.headers.set('Cache-Control', 'no-store');
	return res;
}
