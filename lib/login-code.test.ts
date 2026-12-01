import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
	LOGIN_CODE_ALPHABET,
	LOGIN_CODE_LENGTH,
	formatLoginCodeForDisplay,
	generateDeviceSecret,
	generateLoginCode,
	getLoginCodePepper,
	hashDeviceSecret,
	hashLoginCode,
	lockoutAfterFailure,
	normalizeLoginCode,
	decideCodeLogin,
	codeIssueRefusal,
	passwordScrambleSkipReason,
	generateUnusablePassword,
	type CodeLoginCandidate,
} from './login-code';
import {decideDeviceGate, isDeviceEnforcementOn} from './device-enforcement';

const PEPPER = 'p'.repeat(32);

test('alphabet is 31 characters with no look-alikes', () => {
	assert.equal(LOGIN_CODE_ALPHABET.length, 31);
	assert.equal(new Set(LOGIN_CODE_ALPHABET).size, 31);
	for (const ch of 'ILO01') {
		assert.ok(!LOGIN_CODE_ALPHABET.includes(ch), `${ch} must be excluded`);
	}
});

test('generated codes are the right length and only use the alphabet', () => {
	for (let i = 0; i < 500; i++) {
		const code = generateLoginCode();
		assert.equal(code.length, LOGIN_CODE_LENGTH);
		assert.equal(normalizeLoginCode(code), code);
	}
});

test('generateLoginCode maps picks onto the alphabet', () => {
	let i = 0;
	const picks = [0, 1, 2, 28, 29, 30];
	assert.equal(generateLoginCode(() => picks[i++]), 'ABC789');
});

test('normalize: case, spaces and dashes are forgiven', () => {
	assert.equal(normalizeLoginCode('k7m3qx'), 'K7M3QX');
	assert.equal(normalizeLoginCode(' K7M 3QX '), 'K7M3QX');
	assert.equal(normalizeLoginCode('k7m-3qx'), 'K7M3QX');
});

test('normalize: wrong length or look-alike characters are rejected', () => {
	assert.equal(normalizeLoginCode(''), null);
	assert.equal(normalizeLoginCode('K7M3Q'), null);
	assert.equal(normalizeLoginCode('K7M3QXX'), null);
	assert.equal(normalizeLoginCode('K7M3Q0'), null); // zero
	assert.equal(normalizeLoginCode('K7M3QO'), null); // letter O
	assert.equal(normalizeLoginCode('K7M3Q1'), null);
	assert.equal(normalizeLoginCode('K7M3QI'), null);
	assert.equal(normalizeLoginCode('K7M3QL'), null);
	assert.equal(normalizeLoginCode('K7M3Q!'), null);
});

test('display format splits the code in two', () => {
	assert.equal(formatLoginCodeForDisplay('K7M3QX'), 'K7M 3QX');
});

test('pepper: missing or short disables code sign-in', () => {
	assert.equal(getLoginCodePepper({}), null);
	assert.equal(getLoginCodePepper({LOGIN_CODE_PEPPER: 'short'}), null);
	assert.equal(getLoginCodePepper({LOGIN_CODE_PEPPER: PEPPER}), PEPPER);
});

test('code hash is deterministic, keyed, and hex', () => {
	const a = hashLoginCode('K7M3QX', PEPPER);
	assert.equal(a, hashLoginCode('K7M3QX', PEPPER));
	assert.match(a, /^[0-9a-f]{64}$/);
	assert.notEqual(a, hashLoginCode('K7M3QY', PEPPER));
	assert.notEqual(a, hashLoginCode('K7M3QX', 'q'.repeat(32)));
});

test('device secrets are random and hash to 64 hex chars', () => {
	const s1 = generateDeviceSecret();
	const s2 = generateDeviceSecret();
	assert.notEqual(s1, s2);
	assert.ok(s1.length >= 43);
	assert.match(hashDeviceSecret(s1), /^[0-9a-f]{64}$/);
	assert.equal(hashDeviceSecret(s1), hashDeviceSecret(s1));
});

test('lockout result is null or in the future', () => {
	const now = new Date('2026-11-30T12:00:00Z');
	for (let n = 1; n <= 50; n++) {
		const until = lockoutAfterFailure(n, now);
		assert.ok(until === null || until > now, `attempt ${n}`);
	}
});

test('a long run of failures locks the device', () => {
	const now = new Date('2026-11-30T12:00:00Z');
	assert.notEqual(lockoutAfterFailure(20, now), null);
});

test('policy: every 5th miss in a row locks for 5 minutes', () => {
	const now = new Date('2026-11-30T12:00:00Z');
	const fiveMinLater = new Date('2026-11-30T12:05:00Z');
	for (const n of [1, 2, 3, 4, 6, 7, 8, 9]) {
		assert.equal(lockoutAfterFailure(n, now), null, `miss ${n} should not lock`);
	}
	assert.deepEqual(lockoutAfterFailure(5, now), fiveMinLater);
	assert.deepEqual(lockoutAfterFailure(10, now), fiveMinLater);
	assert.equal(lockoutAfterFailure(0, now), null);
});

const candidate = (over: Partial<CodeLoginCandidate> = {}): CodeLoginCandidate => ({
	employeeId: 'e1',
	clerkUserId: 'user_1',
	employmentStatus: 'active',
	role: 'staff',
	locations: ['SHALOM FAMILY HOME'],
	...over,
});

test('decide: staff and supervisors at their own home get in', () => {
	assert.deepEqual(decideCodeLogin(candidate(), 'SHALOM FAMILY HOME'), {
		ok: true,
		clerkUserId: 'user_1',
	});
	assert.equal(
		decideCodeLogin(candidate({role: 'supervisor'}), 'SHALOM FAMILY HOME').ok,
		true
	);
});

test('decide: each refusal reason', () => {
	const home = 'SHALOM FAMILY HOME';
	const reason = (c: CodeLoginCandidate | null) => {
		const d = decideCodeLogin(c, home);
		return d.ok ? 'ok' : d.reason;
	};
	assert.equal(reason(null), 'no_match');
	assert.equal(reason(candidate({employmentStatus: 'inactive'})), 'inactive');
	assert.equal(reason(candidate({clerkUserId: null})), 'no_account');
	assert.equal(reason(candidate({role: 'admin'})), 'admin');
	assert.equal(reason(candidate({role: null})), 'unknown_role');
	assert.equal(reason(candidate({role: 'inspector'})), 'unknown_role');
	assert.equal(reason(candidate({locations: ['GRACE FAMILY HOME']})), 'wrong_home');
	assert.equal(reason(candidate({locations: []})), 'wrong_home');
});

test('decide: a status other than inactive does not block', () => {
	assert.equal(
		decideCodeLogin(candidate({employmentStatus: null}), 'SHALOM FAMILY HOME').ok,
		true
	);
});

test('codes can only be issued to active staff and supervisors with an account', () => {
	const ok = {clerkUserId: 'user_1', employmentStatus: 'active', role: 'staff'};
	assert.equal(codeIssueRefusal(ok), null);
	assert.equal(codeIssueRefusal({...ok, role: 'supervisor'}), null);
	assert.match(codeIssueRefusal({...ok, role: 'admin'}) ?? '', /Admins/);
	assert.match(codeIssueRefusal({...ok, role: null}) ?? '', /Only staff/);
	assert.match(codeIssueRefusal({...ok, clerkUserId: null}) ?? '', /account/);
	assert.match(codeIssueRefusal({...ok, employmentStatus: 'inactive'}) ?? '', /inactive/);
});

test('password scramble: only staff and supervisors who already have a code', () => {
	const ok = {clerkUserId: 'user_1', employmentStatus: 'active', role: 'staff', hasCode: true};
	assert.equal(passwordScrambleSkipReason(ok), null);
	assert.equal(passwordScrambleSkipReason({...ok, role: 'supervisor'}), null);
	assert.match(passwordScrambleSkipReason({...ok, hasCode: false}) ?? '', /No sign-in code/);
	assert.match(passwordScrambleSkipReason({...ok, role: 'admin'}) ?? '', /Admins/);
	assert.match(passwordScrambleSkipReason({...ok, clerkUserId: null}) ?? '', /account/);
	assert.match(passwordScrambleSkipReason({...ok, employmentStatus: 'inactive'}) ?? '', /inactive/);
});

test('unusable passwords are long, random and within Clerk limits', () => {
	const a = generateUnusablePassword();
	const b = generateUnusablePassword();
	assert.notEqual(a, b);
	assert.equal(a.length, 43);
	assert.ok(a.length <= 72);
	assert.match(a, /^[A-Za-z0-9_-]+$/);
});

test('device enforcement is off unless the switch says exactly true', () => {
	assert.equal(isDeviceEnforcementOn({}), false);
	assert.equal(isDeviceEnforcementOn({ENFORCE_DEVICE_COOKIE: ''}), false);
	assert.equal(isDeviceEnforcementOn({ENFORCE_DEVICE_COOKIE: 'false'}), false);
	assert.equal(isDeviceEnforcementOn({ENFORCE_DEVICE_COOKIE: '1'}), false);
	assert.equal(isDeviceEnforcementOn({ENFORCE_DEVICE_COOKIE: 'yes'}), false);
	assert.equal(isDeviceEnforcementOn({ENFORCE_DEVICE_COOKIE: 'true'}), true);
	assert.equal(isDeviceEnforcementOn({ENFORCE_DEVICE_COOKIE: ' TRUE '}), true);
});

test('device gate: a paired device lets anyone in; elsewhere only admins', () => {
	assert.equal(decideDeviceGate({onPairedDevice: true, role: 'staff'}), 'allow');
	assert.equal(decideDeviceGate({onPairedDevice: true, role: null}), 'allow');
	assert.equal(decideDeviceGate({onPairedDevice: false, role: 'admin'}), 'allow');
	assert.equal(decideDeviceGate({onPairedDevice: false, role: 'Admin'}), 'allow');
	assert.equal(decideDeviceGate({onPairedDevice: false, role: 'staff'}), 'block');
	assert.equal(decideDeviceGate({onPairedDevice: false, role: 'supervisor'}), 'block');
	assert.equal(decideDeviceGate({onPairedDevice: false, role: null}), 'block');
});
