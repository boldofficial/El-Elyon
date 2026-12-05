import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
	hashLinkToken,
	hashOtp,
	isEmail,
	isWellFormedToken,
	maskEmail,
	newLinkToken,
	newOtp,
	newSessionSecret,
	hashSession,
	parseSignatureInput,
	safeEqualHex,
	clientIp
} from './signing';

// 1x1 transparent PNG, padded so it passes the minimum-length check.
const PNG =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

test('link tokens are 43-char base64url and only their hash is comparable', () => {
	const {token, tokenHash} = newLinkToken();
	assert.ok(isWellFormedToken(token));
	assert.equal(tokenHash, hashLinkToken(token));
	assert.notEqual(tokenHash, hashLinkToken(token + 'x'));
	assert.notEqual(newLinkToken().token, token);
	assert.equal(isWellFormedToken('short'), false);
	assert.equal(isWellFormedToken(`${token.slice(0, 42)}/`), false);
	assert.equal(isWellFormedToken(undefined), false);
});

test('OTP codes are 6 digits and bound to the signature id', () => {
	const {code, otpHash} = newOtp('sig-1');
	assert.match(code, /^\d{6}$/);
	assert.equal(otpHash, hashOtp('sig-1', code));
	assert.notEqual(otpHash, hashOtp('sig-2', code), 'a code for one request cannot unlock another');
});

test('session secrets hash consistently', () => {
	const {secret, sessionHash} = newSessionSecret();
	assert.equal(hashSession(secret), sessionHash);
	assert.ok(safeEqualHex(sessionHash, hashSession(secret)));
	assert.equal(safeEqualHex(sessionHash, hashSession('nope')), false);
	assert.equal(safeEqualHex(null, sessionHash), false);
	assert.equal(safeEqualHex('ab', 'abcd'), false);
});

test('emails are masked for display and validated', () => {
	assert.equal(maskEmail('guardian@example.com'), 'g*******@example.com');
	assert.equal(maskEmail('a@b.co'), 'a**@b.co');
	assert.equal(isEmail('g@example.com'), true);
	assert.equal(isEmail('not an email'), false);
	assert.equal(isEmail(42), false);
});

test('signature input accepts PNG data URLs and typed names only', () => {
	const drawn = parseSignatureInput({signatureKind: 'drawn', signatureImage: PNG});
	assert.equal(drawn.ok, true);
	assert.deepEqual(parseSignatureInput({signatureKind: 'typed', typedSignature: '  Test Person '}), {
		ok: true,
		value: {signatureKind: 'typed', typedSignature: 'Test Person'}
	});
	assert.equal(parseSignatureInput({signatureKind: 'typed', typedSignature: 'x'}).ok, false);
	assert.equal(parseSignatureInput({signatureKind: 'drawn', signatureImage: 'data:image/svg+xml;base64,PHN2Zz4='}).ok, false);
	assert.equal(parseSignatureInput({signatureKind: 'drawn', signatureImage: 'javascript:alert(1)'}).ok, false);
	// right prefix, wrong bytes (a GIF)
	assert.equal(parseSignatureInput({signatureKind: 'drawn', signatureImage: `data:image/png;base64,${Buffer.alloc(80, 0x47).toString('base64')}`}).ok, false);
	assert.equal(parseSignatureInput({signatureKind: 'drawn', signatureImage: `${PNG}${'A'.repeat(160_000)}`}).ok, false);
	assert.equal(parseSignatureInput({}).ok, false);
});

test('client IP takes the first forwarded hop', () => {
	assert.equal(clientIp(new Headers({'x-forwarded-for': '203.0.113.5, 10.0.0.1'})), '203.0.113.5');
	assert.equal(clientIp(new Headers({'x-real-ip': '198.51.100.7'})), '198.51.100.7');
	assert.equal(clientIp(new Headers()), null);
});
