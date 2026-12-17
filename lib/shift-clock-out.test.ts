import assert from 'node:assert/strict';
import test from 'node:test';
import {
	clockOutAccessError,
	clockOutTimeError,
	clockOutTimeFor,
	parseClockOutInput,
	visibleOpenShift,
} from './shift-clock-out';

const admin = {clerkUserId: 'admin-1', role: 'admin', locations: []};
const supervisor = {clerkUserId: 'sup-1', role: 'supervisor', locations: ['Maple House']};
const staff = {clerkUserId: 'staff-1', role: 'staff', locations: ['Maple House']};
const otherAdmin = {clerkUserId: 'admin-2', role: 'admin', locations: ['Maple House']};

test('parse accepts a shift, day and time and rejects anything else', () => {
	const body = {shiftId: 'abc', date: '2026-12-16', time: '15:30'};
	assert.deepEqual(parseClockOutInput(body), {ok: true, value: body});
	assert.equal(parseClockOutInput({...body, shiftId: ' '}).ok, false);
	assert.equal(parseClockOutInput({...body, date: '2026-02-30'}).ok, false);
	assert.equal(parseClockOutInput({...body, time: '25:00'}).ok, false);
	assert.equal(parseClockOutInput(null).ok, false);
});

test('the clock-out time is read in the organization timezone', () => {
	assert.equal(
		clockOutTimeFor({date: '2026-12-16', time: '15:00'}, 'America/Chicago').toISOString(),
		'2026-12-16T21:00:00.000Z'
	);
});

test('supervisors clock out staff at their own houses; admins anyone; nobody themselves', () => {
	assert.equal(clockOutAccessError(supervisor, staff, 'Maple House'), null);
	assert.equal(clockOutAccessError(admin, staff, 'Oak'), null);
	assert.equal(clockOutAccessError(admin, otherAdmin, 'Maple House'), null);
	assert.match(clockOutAccessError(supervisor, staff, 'Oak')!, /own houses/);
	assert.match(clockOutAccessError(supervisor, otherAdmin, 'Maple House')!, /admin/);
	assert.match(clockOutAccessError(supervisor, supervisor, 'Maple House')!, /your own shift/);
	assert.match(clockOutAccessError(staff, supervisor, 'Maple House')!, /Only supervisors and admins/);
});

test('the clock-out must follow the clock-in, be past, and end a believable shift', () => {
	const clockIn = new Date('2026-12-16T13:00:00.000Z');
	const now = new Date('2026-12-17T18:00:00.000Z');
	assert.equal(clockOutTimeError(clockIn, new Date('2026-12-16T21:00:00.000Z'), now), null);
	assert.match(clockOutTimeError(clockIn, clockIn, now)!, /after the clock-in/);
	assert.match(clockOutTimeError(clockIn, new Date('2026-12-17T19:00:00.000Z'), now)!, /future/);
	// 24h is the limit; one minute more is refused.
	assert.equal(clockOutTimeError(clockIn, new Date('2026-12-17T13:00:00.000Z'), now), null);
	assert.match(clockOutTimeError(clockIn, new Date('2026-12-17T13:01:00.000Z'), now)!, /24 hours/);
});

test('the open-shift list shows supervisors their houses, admins everything, nobody their own', () => {
	const at = (clerkUserId: string, location: string, staffRole: string | null = 'staff') => ({
		clerkUserId,
		location,
		staffRole,
	});
	assert.equal(visibleOpenShift(supervisor, at('staff-1', 'Maple House')), true);
	assert.equal(visibleOpenShift(supervisor, at('staff-1', 'Oak')), false);
	assert.equal(visibleOpenShift(supervisor, at('admin-2', 'Maple House', 'admin')), false);
	assert.equal(visibleOpenShift(supervisor, at('sup-1', 'Maple House', 'supervisor')), false);
	assert.equal(visibleOpenShift(admin, at('staff-1', 'Oak')), true);
	assert.equal(visibleOpenShift(admin, at('admin-1', 'Oak', 'admin')), false);
	assert.equal(visibleOpenShift(staff, at('staff-2', 'Maple House')), false);
});
