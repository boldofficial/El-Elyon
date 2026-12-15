import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildFormPrintHtml, type PrintSignature} from './printForm';
import {fireEvacAssessmentDef} from '@/lib/forms/fire-evac-assessment';
import {ispDaneAfh2014Def, ispDaneAfhDef} from '@/lib/forms/isp-dane-afh';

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

test('ISP prints like the standard template', () => {
	const html = buildFormPrintHtml({
		def: ispDaneAfhDef,
		data: {
			header: {individual: 'Test Person', adultFamilyHome: 'Maple House', caseManager: 'Case Example', planStart: '2026-11', planEnd: '2027-04'},
			routine: {dailyRoutine: 'Up at 7.', likes: ['Music', 'Walks']},
			adls: {bathing: 'Standby assist'},
			household: {shopping: 'With staff'},
			health: {
				careTeam: 'Clinic Example 555-0100',
				lastDentalExam: '2026-05-04',
				nextDentalVisit: '2027-01-12',
				medications: 'See MAR',
				otherProviders: [
					{service: 'Podiatry', provider: 'Foot Example', phone: '555-0102', lastVisit: '2026-09-01', nextVisit: '2027-03-01'},
					{service: 'Psychiatry', provider: 'Mind Example'}
				]
			},
			supervision: {requires24h: 'yes'},
			participants: {
				people: [
					{name: 'Case Example', role: 'case_manager', title: 'Case Manager'},
					{name: 'Guardian Example', role: 'guardian'}
				]
			}
		},
		statusLine: 'Final',
		finalizedAt: '2026-12-01T09:00:00Z',
		finalizedBy: 'A. Supervisor',
		contentHash: 'd'.repeat(64),
		signatures: [sig({signerName: 'Case Example'})],
		formatDateTime: fmt
	});
	assert.ok(html.includes('Dane County Department of Human Services'), 'county letterhead');
	assert.ok(html.includes('Adult Family Home – Individual Support Plan'));
	assert.ok(html.includes('<p class="hl">Case manager: Case Example</p>'));
	assert.ok(html.includes('<p class="hl">Plan date: November 2026 – April 2027</p>'), 'plan dates on one line');
	assert.ok(!html.includes('hgrid'), 'no boxed header grid');
	assert.ok(html.includes('<b>Bathing</b> – Standby assist'), 'ADLs read "Label – answer"');
	assert.ok(html.includes('Please describe what support is currently needed in each of the following areas:</p><div class="df"><p><b>Shopping</b>'));
	assert.ok(html.includes('<ul><li>Music</li><li>Walks</li></ul>'), 'likes are bullets');
	assert.ok(html.includes('<b>Date of Last Visit:</b> 5/4/2026'), 'template wording on paper');
	assert.ok(html.includes('<b>Date of Next Visit:</b> 1/12/2027'), 'a booked next visit prints');
	assert.equal((html.match(/Date of Next Visit/g) ?? []).length, 1, 'unbooked next visits are left off');
	assert.ok(!html.includes('IRIS'), 'no IRIS line when the resident has none');
	assert.ok(html.includes('<li><b>Podiatry</b> – Foot Example, 555-0102, last visit 9/1/2026, next visit 3/1/2027</li>'));
	assert.ok(html.includes('<li><b>Psychiatry</b> – Mind Example</li>'));
	assert.ok(html.includes('<div class="dv"><p>Clinic Example 555-0100</p></div>'), 'care team prints without a label');
	assert.ok(html.includes('<b>Is 24-hour supervision required both at home and in the community?</b> Yes'));
	assert.ok(!html.includes('Daily routine, likes and dislikes'), 'first block has no heading, as on the template');
	assert.ok(html.includes('CASE EXAMPLE, CASE MANAGER') || html.includes('Case Example, Case Manager'));
	assert.ok(html.includes('Guardian Example, Guardian'), 'falls back to the role when no title is given');
	assert.equal((html.match(/SIGN\/DATE:/g) ?? []).length, 2);
	assert.equal((html.match(/class="sig"/g) ?? []).length, 1);
	assert.ok(html.includes('content: "Afh-06-2014"'), 'form number in the page footer');
	assert.ok(html.includes('Signature Certificate'));
});

test('plans made with the first layout still print the old way', () => {
	const html = buildFormPrintHtml({
		def: ispDaneAfh2014Def,
		data: {header: {individual: 'Test Person', irisConsultant: 'Case Example'}},
		statusLine: 'Final',
		formatDateTime: fmt
	});
	assert.ok(html.includes('hgrid'));
	assert.ok(html.includes('Case Example'));
});

test('ISP header prints the IRIS consultant when there is one', () => {
	const html = buildFormPrintHtml({
		def: ispDaneAfhDef,
		data: {header: {individual: 'Test Person', caseManager: 'Case Example', irisConsultant: 'Iris Example'}},
		statusLine: 'Draft',
		formatDateTime: fmt
	});
	assert.ok(html.includes('<p class="hl">IRIS consultant: Iris Example</p>'));
	assert.ok(html.includes('<p class="hl">Case manager: Case Example</p>'));
});
