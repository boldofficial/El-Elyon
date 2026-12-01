// Paired-device credential: the httpOnly `ee_device` cookie.
//
// A facility device is "paired" when an admin, signed in on that device,
// clicks "Pair this device". The server then hands the browser a random
// 256-bit secret in this cookie and stores only its SHA-256 on the devices
// row. Unlike the old localStorage device ID, page scripts can't read it and
// nobody can copy it off the screen.
//
// Plan: docs/plans/2026-11-23-001-feat-code-login-plan.md (section 1)
//
// Server-only.

import {cache} from 'react';
import {cookies} from 'next/headers';
import {getActiveDeviceBySecretHash} from '@/db/queries/devices';
import {hashDeviceSecret} from '@/lib/login-code';
import {DEVICE_COOKIE} from '@/lib/device-enforcement';

export {DEVICE_COOKIE};

// 400 days: the longest lifetime browsers accept for a cookie.
const DEVICE_COOKIE_MAX_AGE = 400 * 24 * 60 * 60;

// Lax rather than Strict: a staff member who opens the app from a link (an
// email, a bookmark sync) must still be recognised as on a paired device.
// Lax still withholds the cookie from cross-site POSTs, which is what matters
// for the pairing and code-login endpoints.
function cookieAttributes(maxAge: number) {
	return {
		httpOnly: true,
		secure: process.env.NODE_ENV === 'production',
		sameSite: 'lax' as const,
		path: '/',
		maxAge,
	};
}

export async function setDeviceCookie(secret: string) {
	const jar = await cookies();
	jar.set(DEVICE_COOKIE, secret, cookieAttributes(DEVICE_COOKIE_MAX_AGE));
}

export async function clearDeviceCookie() {
	const jar = await cookies();
	jar.set(DEVICE_COOKIE, '', cookieAttributes(0));
}

/**
 * The active, paired device this request comes from, or null.
 *
 * Cached per request (React `cache`), so the code-login endpoint, the
 * server-side device check and clock-in can all call it without repeating
 * the database lookup.
 */
export const getPairedDevice = cache(async () => {
	const jar = await cookies();
	const secret = jar.get(DEVICE_COOKIE)?.value;
	if (!secret) return null;
	return (await getActiveDeviceBySecretHash(hashDeviceSecret(secret))) ?? null;
});
