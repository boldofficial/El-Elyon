import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
	admissionFireEvacDueDate,
	fireEvacAnchorDate,
	fireEvacDueDate,
	fireEvacDueState,
	isFinalFireEvac,
	latestFinalFireEvac
} from './fire-evac-status';

const d = (s: string) => new Date(`${s}T12:00:00Z`);

test('drafts never count, legacy rows without status count as final', () => {
	assert.equal(isFinalFireEvac({status: 'draft', completedAt: null, createdAt: d('2026-01-01')}), false);
	assert.equal(isFinalFireEvac({status: 'final', completedAt: null, createdAt: d('2026-01-01')}), true);
	assert.equal(isFinalFireEvac({status: null, completedAt: null, createdAt: d('2026-01-01')}), true);
});

test('the clock runs from the date completed, falling back to created', () => {
	const form = {status: 'final', completedAt: d('2026-03-01'), createdAt: d('2026-03-05')};
	assert.deepEqual(fireEvacAnchorDate(form), d('2026-03-01'));
	assert.deepEqual(fireEvacDueDate(form), new Date(d('2026-03-01').getTime() + 365 * 86400000));
	assert.deepEqual(fireEvacAnchorDate({status: 'final', completedAt: null, createdAt: d('2026-02-01')}), d('2026-02-01'));
});

test('latest final assessment ignores newer drafts and orders by anchor date', () => {
	const upload = {id: 'upload', status: 'final', completedAt: null, createdAt: d('2026-05-01')};
	const backdatedForm = {id: 'form', status: 'final', completedAt: d('2026-04-01'), createdAt: d('2026-06-01')};
	const draft = {id: 'draft', status: 'draft', completedAt: null, createdAt: d('2026-07-01')};
	assert.equal(latestFinalFireEvac([draft, backdatedForm, upload])?.id, 'upload');
	assert.equal(latestFinalFireEvac([draft]), null);
	assert.equal(latestFinalFireEvac([]), null);
});

test('admission deadline is placement (or creation) + 3 days', () => {
	assert.deepEqual(admissionFireEvacDueDate({placementDate: d('2026-11-01'), createdAt: d('2026-10-01')}), d('2026-11-04'));
	assert.deepEqual(admissionFireEvacDueDate({placementDate: null, createdAt: d('2026-10-01')}), d('2026-10-04'));
	assert.equal(admissionFireEvacDueDate({placementDate: null, createdAt: null}), null);
});

test('due state uses a 30-day lead by default', () => {
	const now = d('2026-12-01');
	assert.equal(fireEvacDueState(d('2027-02-01'), now), 'ok');
	assert.equal(fireEvacDueState(d('2026-12-20'), now), 'due-soon');
	assert.equal(fireEvacDueState(d('2026-11-30'), now), 'overdue');
});
