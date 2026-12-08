import {test} from 'node:test';
import assert from 'node:assert/strict';
import {describeNoActiveIsp, type IspRowFile} from './isp-compliance-row';

const file = (over: Partial<IspRowFile>): IspRowFile => ({
	status: 'draft',
	versionLabel: 'ISP 2026',
	uploadedAt: new Date('2026-12-01T12:00:00'),
	finalizedAt: null,
	archivedAt: null,
	...over,
});

const day = (s: string) => new Date(s).toLocaleDateString();

test('no files at all keeps the old wording', () => {
	assert.deepEqual(describeNoActiveIsp([]), {
		description: 'No ISP on file',
		lastAction: 'Never uploaded',
	});
});

test('an unfinished draft says so and when it was started', () => {
	assert.deepEqual(describeNoActiveIsp([file({})]), {
		description: 'ISP 2026: draft in progress',
		lastAction: `Started ${day('2026-12-01T12:00:00')}`,
	});
});

test('a finished draft waiting for activation says so', () => {
	const r = describeNoActiveIsp([
		file({finalizedAt: new Date('2026-12-05T12:00:00')}),
	]);
	assert.equal(r.description, 'ISP 2026: finished, not activated yet');
	assert.equal(r.lastAction, `Finished ${day('2026-12-05T12:00:00')}`);
});

test('the newest draft wins, and drafts win over archived plans', () => {
	const r = describeNoActiveIsp([
		file({status: 'archived', versionLabel: 'Old', archivedAt: new Date('2026-12-07T12:00:00')}),
		file({versionLabel: 'First draft', uploadedAt: new Date('2026-11-01T12:00:00')}),
		file({versionLabel: 'Second draft', uploadedAt: new Date('2026-12-02T12:00:00')}),
	]);
	assert.equal(r.description, 'Second draft: draft in progress');
});

test('only archived plans: no active ISP, with the latest archive date', () => {
	const r = describeNoActiveIsp([
		file({status: 'archived', archivedAt: new Date('2026-10-01T12:00:00')}),
		file({status: 'archived', archivedAt: new Date('2026-11-15T12:00:00')}),
	]);
	assert.deepEqual(r, {
		description: 'No active ISP',
		lastAction: `Last plan archived ${day('2026-11-15T12:00:00')}`,
	});
});
