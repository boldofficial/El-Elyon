import assert from 'node:assert/strict';
import test from 'node:test';
import {createOpenShiftHandlers, type OpenShiftRow} from './handler';

const ENDPOINT = 'http://localhost/api/supervisor/open-shifts';
const NOW = new Date('2026-12-17T18:00:00.000Z'); // noon, Dec 17, in Chicago
const SHIFT_ID = '22222222-2222-4222-8222-222222222222';

const roles: Record<string, {role: string; locations: string[]}> = {
	'admin-1': {role: 'admin', locations: []},
	'sup-1': {role: 'supervisor', locations: ['Maple House']},
	'staff-1': {role: 'staff', locations: ['Maple House']},
};

const openShifts: OpenShiftRow[] = [
	{
		id: SHIFT_ID,
		clerkUserId: 'staff-1',
		staffName: 'Pat',
		staffRole: 'staff',
		location: 'Maple House',
		shiftSlot: 1,
		clockInTime: new Date('2026-12-16T13:00:00.000Z'), // 7 AM Dec 16
	},
	{
		id: 'oak-shift',
		clerkUserId: 'staff-oak',
		staffName: 'Oak Only',
		staffRole: 'staff',
		location: 'Oak',
		shiftSlot: 2,
		clockInTime: new Date('2026-12-10T21:00:00.000Z'),
	},
];

function handlersFor(userId: string | null, {alreadyClosed = false, raceLost = false} = {}) {
	const closed: {id: string; clockOutTime: Date; clockedOutBy: string; clockedOutAt: Date}[] = [];
	const audited: string[] = [];
	const handlers = createOpenShiftHandlers({
		getUserId: async () => userId,
		getRole: async (id) => roles[id] ?? null,
		listOpenShifts: async () => openShifts,
		findShift: async (id) =>
			id === SHIFT_ID
				? {
						id,
						clerkUserId: 'staff-1',
						location: 'Maple House',
						clockInTime: openShifts[0].clockInTime,
						clockOutTime: alreadyClosed ? new Date('2026-12-16T21:00:00.000Z') : null,
					}
				: null,
		getTimeZone: async () => 'America/Chicago',
		closeShift: async (change) => {
			if (raceLost) return false;
			closed.push(change);
			return true;
		},
		audit: async ({actorId, staffId, location}) => {
			audited.push(`${actorId}:${staffId}:${location}`);
		},
		now: () => NOW,
	});
	return {...handlers, closed, audited};
}

function post(body: Record<string, unknown>) {
	return new Request(ENDPOINT, {
		method: 'POST',
		headers: {'Content-Type': 'application/json'},
		body: JSON.stringify(body),
	});
}

const form = {shiftId: SHIFT_ID, date: '2026-12-16', time: '15:00'};

test('a supervisor sees only open shifts at their houses', async () => {
	const res = await handlersFor('sup-1').GET();
	assert.equal(res.status, 200);
	const body = await res.json();
	assert.deepEqual(
		body.shifts.map((shift: {id: string}) => shift.id),
		[SHIFT_ID]
	);
	assert.equal('staffRole' in body.shifts[0], false);
});

test('an admin sees every open shift, oldest first', async () => {
	const body = await (await handlersFor('admin-1').GET()).json();
	assert.deepEqual(
		body.shifts.map((shift: {id: string}) => shift.id),
		['oak-shift', SHIFT_ID]
	);
});

test('staff cannot list or close open shifts', async () => {
	assert.equal((await handlersFor('staff-1').GET()).status, 403);
	assert.equal((await handlersFor('staff-1').POST(post(form))).status, 403);
	assert.equal((await handlersFor(null).GET()).status, 401);
});

test('a supervisor clocks out a forgotten shift at the time entered, flagged and audited', async () => {
	const {POST, closed, audited} = handlersFor('sup-1');
	const res = await POST(post(form));
	assert.equal(res.status, 200);
	assert.deepEqual(closed, [
		{
			id: SHIFT_ID,
			clockOutTime: new Date('2026-12-16T21:00:00.000Z'), // 3 PM Chicago
			clockedOutBy: 'sup-1',
			clockedOutAt: NOW,
		},
	]);
	assert.deepEqual(audited, ['sup-1:staff-1:Maple House']);
});

test('a clock-out more than 24 hours after clock-in is refused', async () => {
	const {POST, closed} = handlersFor('admin-1');
	const res = await POST(post({...form, date: '2026-12-17', time: '09:00'}));
	assert.equal(res.status, 400);
	assert.match((await res.json()).error, /24 hours/);
	assert.equal(closed.length, 0);
});

test('a shift already clocked out, or closed by someone else first, gets 409', async () => {
	assert.equal((await handlersFor('sup-1', {alreadyClosed: true}).POST(post(form))).status, 409);
	const raced = handlersFor('sup-1', {raceLost: true});
	assert.equal((await raced.POST(post(form))).status, 409);
	assert.equal(raced.audited.length, 0);
});

test('an unknown shift is 404', async () => {
	assert.equal((await handlersFor('admin-1').POST(post({...form, shiftId: 'nope'}))).status, 404);
});
