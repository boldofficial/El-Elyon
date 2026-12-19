import {test} from 'node:test';
import assert from 'node:assert/strict';
import {copyRecipients, toPrintSignatures, type SignatureLike} from './signed-copy';
import type {IspParticipant} from './isp-dane-afh';

// All names and addresses below are invented.

const participants: IspParticipant[] = [
	{index: 0, name: 'Guardian Example', role: 'guardian', email: 'guardian@example.com'},
	{index: 1, name: 'Case Example', role: 'case_manager', email: ''},
	{index: 2, name: 'Nurse Example', role: 'nurse', email: 'nurse@example.com'},
	{index: 3, name: 'Doctor Example', role: 'other', email: 'doctor@example.com'}
];

function sig(over: Partial<SignatureLike>): SignatureLike {
	return {
		id: 'x',
		participantIndex: 0,
		signerName: 'Guardian Example',
		signerRole: 'guardian',
		signerEmail: null,
		required: true,
		method: 'in_person',
		status: 'signed',
		signedAt: '2026-12-10T10:00:00Z',
		declinedAt: null,
		signatureImage: null,
		typedSignature: 'Guardian Example',
		facilitatedByName: 'Supervisor Example',
		ipAddress: '203.0.113.5',
		declineReason: null,
		...over
	};
}

test('only people who signed get a copy, once each, at the best address', () => {
	const recipients = copyRecipients(
		[
			// Signed in person: falls back to the participants list address.
			sig({id: 'g', participantIndex: 0}),
			// Signed remotely: the address the link went to wins.
			sig({id: 'c', participantIndex: 1, signerName: 'Case Example', method: 'remote', signerEmail: 'cm@example.com'}),
			// Declined and pending people get nothing.
			sig({id: 'n', participantIndex: 2, signerName: 'Nurse Example', status: 'declined', signedAt: null, declineReason: 'Wrong meds'}),
			sig({id: 'd', participantIndex: 3, signerName: 'Doctor Example', status: 'pending', signedAt: null})
		],
		participants
	);
	assert.deepEqual(recipients, [
		{signatureId: 'g', participantIndex: 0, name: 'Guardian Example', email: 'guardian@example.com'},
		{signatureId: 'c', participantIndex: 1, name: 'Case Example', email: 'cm@example.com'}
	]);
});

test('a signer with no address anywhere is listed with no email, so the manager is told', () => {
	const [r] = copyRecipients([sig({id: 'c', participantIndex: 1, signerName: 'Case Example'})], participants);
	assert.equal(r.email, null);
});

test('two signed rows for one participant send one copy, for the latest', () => {
	const recipients = copyRecipients(
		[sig({id: 'old', signedAt: '2026-12-01T10:00:00Z'}), sig({id: 'new', signedAt: '2026-12-05T10:00:00Z'})],
		participants
	);
	assert.equal(recipients.length, 1);
	assert.equal(recipients[0].signatureId, 'new');
});

test('the copy shows every signature but leaves out reasons for declining', () => {
	const rows = [
		sig({id: 'g'}),
		sig({id: 'n', participantIndex: 2, signerName: 'Nurse Example', status: 'declined', signedAt: null, declinedAt: '2026-12-11T09:00:00Z', declineReason: 'Wrong meds'}),
		sig({id: 'v', participantIndex: 3, status: 'voided'})
	];
	const copy = toPrintSignatures(rows, {forCopy: true});
	assert.equal(copy.length, 2, 'voided requests are left out');
	assert.equal(copy[0].verification, 'Signed in person, facilitated by Supervisor Example');
	assert.equal(copy[1].status, 'declined');
	assert.equal(copy[1].signedAt, '2026-12-11T09:00:00.000Z');
	assert.equal(copy[1].declineReason, null);
	// The house's own printout keeps the reason.
	assert.equal(toPrintSignatures(rows)[1].declineReason, 'Wrong meds');
});
