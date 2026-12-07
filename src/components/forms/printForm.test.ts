import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildFormPrintHtml, type PrintSignature} from './printForm';
import {fireEvacAssessmentDef} from '@/lib/forms/fire-evac-assessment';
import {ispDaneAfhDef} from '@/lib/forms/isp-dane-afh';

const fmt = (iso: string) => `T(${iso})`;

test('evac print marks the chosen box and escapes every answer', () => {
	const html = buildFormPrintHtml({
		def: fireEvacAssessmentDef,
		data: {
			header: {facilityName: 'Maple <House>', residentName: 'Test "Person"', dateCompleted: '2026-11-30', evaluators: 'A & B'},
			resistance: {minimal: 'yes'},
			remarks: {remarks: '<script>alert(1)</script>'}
		},
		statusLine: 'Version 2 · Final',
		finalizedAt: '2026-11-30T15:00:00Z',
		finalizedBy: 'A. Supervisor',
		contentHash: 'a'.repeat(64),
		formatDateTime: fmt
	});
	assert.ok(html.includes('Maple &lt;House&gt;'));
	assert.ok(html.includes('Test &quot;Person&quot;'));
	assert.ok(html.includes('A &amp; B'));
	assert.ok(!html.includes('<script>alert(1)</script>'));
	assert.ok(html.includes('&lt;script&gt;'));
	assert.ok(html.includes('F-62373 (Rev. 04/09)'));
	assert.ok(html.includes('Finalized by A. Supervisor on T(2026-11-30T15:00:00Z).'));
	assert.ok(html.includes('Fingerprint aaaaaaaaaaaaaaaa'));
	// exactly one checked box (the Yes on item I.1)
	assert.equal((html.match(/<span class="box">&#10003;<\/span>/g) ?? []).length, 1);
	assert.ok(!html.includes('Signature Certificate'), 'no certificate without signatures');
});

test('draft print is labelled as a draft', () => {
	const html = buildFormPrintHtml({def: fireEvacAssessmentDef, data: {}, statusLine: 'Draft', formatDateTime: fmt});
	assert.ok(html.includes('DRAFT — not finalized.'));
	assert.ok(html.includes('class="draft"'));
});

function sig(p: Partial<PrintSignature>): PrintSignature {
	return {
		participantIndex: 0,
		signerName: 'Test Person',
		roleLabel: 'Individual (resident)',
		required: true,
		method: 'in_person',
		status: 'signed',
		signedAt: '2026-12-01T10:00:00Z',
		signatureImage: 'data:image/png;base64,iVBORw0KGgo=',
		typedSignature: null,
		verification: 'Signed in person, facilitated by A. Supervisor',
		ipAddress: '203.0.113.5',
		declineReason: null,
		...p
	};
}

test('ISP print places signatures by participant row and adds the certificate', () => {
	const html = buildFormPrintHtml({
		def: ispDaneAfhDef,
		data: {
			header: {individual: 'Test Person', adultFamilyHome: 'Maple House', planStart: '2026-12', planEnd: '2027-05'},
			goals: {goals: ['Walk daily']},
			participants: {
				people: [
					{name: 'Test Person', role: 'resident'},
					{name: 'Guardian Example', role: 'guardian', email: 'g@example.com'}
				]
			}
		},
		statusLine: 'Final',
		finalizedAt: '2026-12-01T09:00:00Z',
		finalizedBy: 'A. Supervisor',
		contentHash: 'b'.repeat(64),
		integrity: 'ok',
		signatures: [
			sig({}),
			sig({participantIndex: 1, signerName: 'Guardian Example', roleLabel: 'Guardian', method: 'remote', status: 'pending', signedAt: null, signatureImage: null, verification: 'Link sent'})
		],
		formatDateTime: fmt
	});
	assert.ok(html.includes('<img class="sig" src="data:image/png;base64,iVBORw0KGgo="'));
	assert.equal((html.match(/class="sig"/g) ?? []).length, 1, 'only the signed participant shows a signature');
	assert.ok(html.includes('Signature Certificate'));
	assert.ok(html.includes('b'.repeat(64)));
	assert.ok(html.includes('Content verified against the fingerprint'));
	assert.ok(html.includes('Pending'));
	assert.ok(html.includes('<li>Walk daily</li>'));
	assert.ok(html.includes('Individual (resident)'));
});

test('altered content is flagged on the certificate', () => {
	const html = buildFormPrintHtml({
		def: ispDaneAfhDef,
		data: {participants: {people: [{name: 'Test Person', role: 'resident'}]}},
		statusLine: 'Final',
		contentHash: 'c'.repeat(64),
		integrity: 'altered',
		signatures: [sig({})],
		formatDateTime: fmt
	});
	assert.ok(html.includes('WARNING: the stored content no longer matches'));
});
