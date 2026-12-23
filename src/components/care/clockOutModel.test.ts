import {afterEach, mock, test} from 'node:test';
import assert from 'node:assert/strict';
import {clockOutWarnings, loadActivitiesToConfirm} from './clockOutModel';

const bowling = {id: 'a1', location: 'Maple House', question: 'Back from bowling?', place: 'Lanes'};

afterEach(() => mock.restoreAll());

test('nothing outstanding means no warning at all', () => {
	assert.equal(clockOutWarnings('no_shift', []), null);
});

test('either warning shows alone, and both show together', () => {
	assert.deepEqual(clockOutWarnings('no_shift', [bowling]), {water: null, activities: [bowling]});
	const water = clockOutWarnings('due', []);
	assert.match(water?.water ?? '', /water temperature/i);
	assert.deepEqual(water?.activities, []);
	const both = clockOutWarnings('due', [bowling]);
	assert.ok(both?.water && both.activities.length === 1);
});

test('asks about the home by name', async () => {
	const fetched = mock.method(globalThis, 'fetch', async () =>
		Response.json({activities: [bowling]})
	);
	assert.deepEqual(await loadActivitiesToConfirm("St. Mary's & Co"), [bowling]);
	assert.equal(
		fetched.mock.calls[0].arguments[0],
		"/api/care/activities?tonight=St.%20Mary's%20%26%20Co"
	);
});

test('a refusal, a broken answer or no connection never holds up clock-out', async () => {
	const answers: Array<() => Promise<Response>> = [
		async () => new Response('{}', {status: 500}),
		async () => new Response('not json'),
		async () => Response.json({}),
		async () => {
			throw new TypeError('offline');
		},
	];
	for (const answer of answers) {
		mock.method(globalThis, 'fetch', answer);
		assert.deepEqual(await loadActivitiesToConfirm('Maple House'), []);
	}
});
