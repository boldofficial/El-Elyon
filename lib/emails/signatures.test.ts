import {test} from 'node:test';
import assert from 'node:assert/strict';
import {signedCopyEmailHtml, signingLinkEmailHtml} from './signatures';

// All names below are invented.

test('the signing email names who asked, but never the resident', () => {
	const html = signingLinkEmailHtml({
		signerName: 'Guardian Example',
		requestedBy: 'Supervisor Example',
		token: 'a'.repeat(43),
		expiresAt: new Date('2026-12-23T12:00:00Z')
	});
	assert.ok(html.includes('<p>Hello Guardian Example,</p>'));
	assert.ok(
		html.includes('Supervisor Example at El Elyon has asked you to review and sign an Individual Support Plan.</p>')
	);
	assert.ok(!html.includes('helped develop'));
	assert.ok(html.includes(`/sign/${'a'.repeat(43)}`));
	assert.ok(html.includes('December 23, 2026'));
});

test('names are escaped in the signing email', () => {
	const html = signingLinkEmailHtml({
		signerName: '<script>x</script>',
		requestedBy: 'S & Co',
		token: 'b'.repeat(43),
		expiresAt: new Date('2026-12-23T12:00:00Z')
	});
	assert.ok(!html.includes('<script>'));
	assert.ok(html.includes('&lt;script&gt;x&lt;/script&gt;'));
	assert.ok(html.includes('S &amp; Co'));
});

test('the signed-copy email names who sent it, never the resident', () => {
	const html = signedCopyEmailHtml({
		recipientName: 'Guardian Example',
		sentBy: 'Supervisor Example',
		token: 'c'.repeat(43),
		expiresAt: new Date('2027-01-17T12:00:00Z')
	});
	assert.ok(html.includes('<p>Hello Guardian Example,</p>'));
	assert.ok(html.includes('Supervisor Example at El Elyon has sent you a copy of the Individual Support Plan you signed.</p>'));
	assert.ok(html.includes(`/copy/${'c'.repeat(43)}`));
	assert.ok(html.includes('January 17, 2027'));
	assert.ok(html.includes('6-digit code'));
});
