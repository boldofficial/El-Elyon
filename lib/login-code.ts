// Code-based sign-in: pure helpers shared by the code-login endpoint, device
// pairing and the admin "Sign-in code" card.
//
// Plan: docs/plans/2026-11-23-001-feat-code-login-plan.md
//
// Server-only (node:crypto). Never import this from a client component - the
// pepper must never reach the browser.

import {createHash, createHmac, randomBytes, randomInt} from 'node:crypto';

// 31 characters: A-Z without I, L, O (they read as 1 / 0) and digits 2-9
// (no 0 or 1 for the same reason). 31^6 ≈ 887 million codes.
export const LOGIN_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const LOGIN_CODE_LENGTH = 6;

const ALPHABET_SET = new Set(LOGIN_CODE_ALPHABET);

// Per-device lockout: 5 wrong codes in a row -> 5 minute wait.
export const LOCKOUT_AFTER_FAILURES = 5;
export const LOCKOUT_MINUTES = 5;

// The HMAC key needs real entropy; refuse anything shorter.
const MIN_PEPPER_LENGTH = 32;

/**
 * A new random code. `pick` is injectable for tests; production uses
 * crypto.randomInt (uniform, cryptographically secure - never Math.random).
 */
export function generateLoginCode(
	pick: (max: number) => number = randomInt
): string {
	let code = '';
	for (let i = 0; i < LOGIN_CODE_LENGTH; i++) {
		code += LOGIN_CODE_ALPHABET[pick(LOGIN_CODE_ALPHABET.length)];
	}
	return code;
}

/**
 * Canonical form of what someone typed, or null if it can't be a code.
 * Case-insensitive; spaces and dashes are ignored so "k7m-3qx" and
 * "K7M 3QX" both work. Characters outside the alphabet (including the
 * look-alikes I, L, O, 0, 1) make it invalid rather than being guessed at.
 */
export function normalizeLoginCode(input: string): string | null {
	const code = input.toUpperCase().replace(/[\s-]/g, '');
	if (code.length !== LOGIN_CODE_LENGTH) return null;
	for (const ch of code) {
		if (!ALPHABET_SET.has(ch)) return null;
	}
	return code;
}

/** "K7M3QX" -> "K7M 3QX", for showing a new code to an admin once. */
export function formatLoginCodeForDisplay(code: string): string {
	return `${code.slice(0, 3)} ${code.slice(3)}`;
}

/** The HMAC key from env, or null when code sign-in must stay switched off. */
export function getLoginCodePepper(
	env: Record<string, string | undefined> = process.env
): string | null {
	const pepper = env.LOGIN_CODE_PEPPER;
	if (!pepper || pepper.length < MIN_PEPPER_LENGTH) return null;
	return pepper;
}

/**
 * Keyed hash stored in employee_login_codes.code_hash. Deterministic (so it can be
 * looked up by the unique index) but useless without the pepper, so a leaked
 * employees table doesn't leak codes. Takes an already-normalized code.
 */
export function hashLoginCode(normalizedCode: string, pepper: string): string {
	return createHmac('sha256', pepper).update(normalizedCode).digest('hex');
}

/** A new device pairing secret for the `ee_device` cookie (256 bits). */
export function generateDeviceSecret(): string {
	return randomBytes(32).toString('base64url');
}

/**
 * Hash stored in devices.secret_hash. Plain SHA-256 is enough here: the
 * secret is 256 random bits, so there is nothing to brute-force.
 */
export function hashDeviceSecret(secret: string): string {
	return createHash('sha256').update(secret).digest('hex');
}

/**
 * Lockout policy for a device after a wrong code.
 *
 * Called with the device's failed-attempt count INCLUDING this failure, and
 * the current time. Return the moment the device unlocks, or null to let the
 * next attempt through immediately. A successful sign-in resets the count to
 * zero, so this only ever sees a run of consecutive failures.
 *
 * Requirements (see lib/login-code.test.ts):
 *   - the result is null or in the future
 *   - a long run of failures (a script hammering the keypad) must lock
 */
export function lockoutAfterFailure(
	failedAttempts: number,
	now: Date
): Date | null {
	// Every 5th wrong code in a row locks the keypad for 5 minutes; after
	// the wait the device gets another 5 tries. Decided 2026-11-30.
	if (failedAttempts > 0 && failedAttempts % LOCKOUT_AFTER_FAILURES === 0) {
		return new Date(now.getTime() + LOCKOUT_MINUTES * 60_000);
	}
	return null;
}

// ---------------------------------------------------------------------------
// Who may sign in with a code on a given device
// ---------------------------------------------------------------------------

/** The employee a code hash matched, joined with their role row. */
export interface CodeLoginCandidate {
	employeeId: string;
	clerkUserId: string | null;
	employmentStatus: string | null;
	// Lower-cased roles.role; null when the employee has no role row.
	role: string | null;
	// Union of roles.locations and employees.locations - the same set the
	// rest of the app treats as "their homes" (db/queries/users.ts).
	locations: string[];
}

export type CodeLoginRefusal =
	| 'no_match' // no employee has this code
	| 'inactive' // employee marked inactive
	| 'no_account' // no Clerk account linked
	| 'admin' // admins sign in with email, never a code
	| 'unknown_role' // no role row, or a role codes aren't for
	| 'wrong_home'; // device's home isn't one of theirs (decision 10)

export const CODE_LOGIN_ROLES = ['staff', 'supervisor'] as const;

/**
 * Decide whether a matched code may sign in on a device at `deviceLocation`.
 * Every refusal looks the same to the person at the keypad ("Code not
 * recognised"); the reason is only for the audit log.
 */
export function decideCodeLogin(
	candidate: CodeLoginCandidate | null,
	deviceLocation: string
):
	| {ok: true; clerkUserId: string}
	| {ok: false; reason: CodeLoginRefusal} {
	if (!candidate) return {ok: false, reason: 'no_match'};
	if (candidate.employmentStatus === 'inactive') {
		return {ok: false, reason: 'inactive'};
	}
	if (!candidate.clerkUserId) return {ok: false, reason: 'no_account'};
	if (candidate.role === 'admin') return {ok: false, reason: 'admin'};
	if (
		!candidate.role ||
		!(CODE_LOGIN_ROLES as readonly string[]).includes(candidate.role)
	) {
		return {ok: false, reason: 'unknown_role'};
	}
	if (!candidate.locations.includes(deviceLocation)) {
		return {ok: false, reason: 'wrong_home'};
	}
	return {ok: true, clerkUserId: candidate.clerkUserId};
}

/**
 * Why an admin can't issue a code to this employee, or null if they can.
 * The same rules as decideCodeLogin, minus the device: there is no point
 * handing out a code that could never sign anyone in.
 */
export function codeIssueRefusal(employee: {
	clerkUserId: string | null;
	employmentStatus: string | null;
	role: string | null;
}): string | null {
	if (employee.employmentStatus === 'inactive') {
		return 'This employee is marked inactive.';
	}
	if (!employee.clerkUserId) {
		return "This employee doesn't have an account yet.";
	}
	if (employee.role === 'admin') {
		return 'Admins sign in with email and password, not a code.';
	}
	if (
		!employee.role ||
		!(CODE_LOGIN_ROLES as readonly string[]).includes(employee.role)
	) {
		return 'Only staff and supervisors sign in with a code.';
	}
	return null;
}

/**
 * Why the cut-over's password scramble (plan section 6) leaves this person's
 * password alone, or null if it should be replaced with a random one.
 *
 * Only people who could sign in with a code are scrambled. Anyone without a
 * code yet is skipped: their password is still their only way in, and the
 * admin gives them a code and runs the scramble again.
 */
export function passwordScrambleSkipReason(employee: {
	clerkUserId: string | null;
	employmentStatus: string | null;
	role: string | null;
	hasCode: boolean;
}): string | null {
	const refusal = codeIssueRefusal(employee);
	if (refusal) return refusal;
	if (!employee.hasCode) {
		return 'No sign-in code yet, so their password is still their only way in.';
	}
	return null;
}

/**
 * A password nobody will ever know: 256 random bits, base64url (43
 * characters, inside Clerk's 72-character limit).
 */
export function generateUnusablePassword(): string {
	return randomBytes(32).toString('base64url');
}
