// lib/shift-clock-out.ts
//
// Clocking out a worker who forgot to. Their shift stays open until someone
// closes it, and while it is open they cannot clock in anywhere and no missed
// shift can be recorded for them after it (an open shift runs until "now").
// A supervisor or admin closes it with the time the worker actually left; the
// shift is marked with who did that and when (shifts.clockedOutBy / At).
//
// Rules (decided 2026-12-17):
// - Admins, and supervisors for shifts at their own houses. No one closes
//   their own shift this way (they use Clock Out), and only an admin closes
//   an admin's.
// - The clock-out time is the real one, entered by the supervisor: after the
//   clock-in, not in the future, and at most MAX_SHIFT_HOURS after clock-in so
//   a shift forgotten for days is not paid as days.
//
// Kept free of Clerk and the database so the rules are tested directly.

import {localDateTimeUtc} from '@/lib/care-log-report';
import {isCalendarDate} from '@/lib/care-log-policy';
import type {MissedShiftPerson} from '@/lib/missed-shift';

/** The longest a closed shift may run. Covers a double shift with overlap. */
export const MAX_SHIFT_HOURS = 24;

export type ClockOutInput = {
	shiftId: string;
	/** Day of the clock-out (YYYY-MM-DD) in the organization's timezone. */
	date: string;
	/** Wall-clock HH:MM in the organization's timezone. */
	time: string;
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function parseClockOutInput(
	body: unknown
): {ok: true; value: ClockOutInput} | {ok: false; error: string} {
	const input = (body ?? {}) as Record<string, unknown>;
	if (typeof input.shiftId !== 'string' || !input.shiftId.trim()) {
		return {ok: false, error: 'Choose the shift to clock out'};
	}
	if (!isCalendarDate(input.date)) return {ok: false, error: 'Choose the clock-out day'};
	if (typeof input.time !== 'string' || !TIME.test(input.time)) {
		return {ok: false, error: 'Enter the clock-out time'};
	}
	return {ok: true, value: {shiftId: input.shiftId.trim(), date: input.date, time: input.time}};
}

export function clockOutTimeFor(input: Pick<ClockOutInput, 'date' | 'time'>, timeZone: string): Date {
	return localDateTimeUtc(input.date, input.time, timeZone);
}

/**
 * Null when `actor` may clock out `staff`'s shift at `location`, otherwise
 * the message to show.
 */
export function clockOutAccessError(
	actor: MissedShiftPerson,
	staff: MissedShiftPerson,
	location: string
): string | null {
	const actorRole = actor.role?.toLowerCase();
	if (actorRole !== 'admin' && actorRole !== 'supervisor') {
		return 'Only supervisors and admins can clock out other staff';
	}
	if (staff.clerkUserId === actor.clerkUserId) {
		return 'Use Clock Out on your Shift screen to end your own shift';
	}
	if (actorRole !== 'admin') {
		if (staff.role?.toLowerCase() === 'admin') {
			return "Only an admin can clock out an admin's shift";
		}
		if (!actor.locations.includes(location)) {
			return 'You can only clock out shifts at your own houses';
		}
	}
	return null;
}

/** Null when `clockOutTime` is a believable end for a shift that began at `clockInTime`. */
export function clockOutTimeError(clockInTime: Date, clockOutTime: Date, now: Date): string | null {
	if (clockOutTime.getTime() <= clockInTime.getTime()) {
		return 'The clock-out time must be after the clock-in time';
	}
	if (clockOutTime.getTime() > now.getTime()) {
		return "The clock-out time can't be in the future";
	}
	if (clockOutTime.getTime() - clockInTime.getTime() > MAX_SHIFT_HOURS * 60 * 60 * 1000) {
		return `A shift can't be longer than ${MAX_SHIFT_HOURS} hours. Enter the time they actually left.`;
	}
	return null;
}

/** Open shifts `actor` may see in the list: admins see all, supervisors their houses. Never their own. */
export function visibleOpenShift(
	actor: MissedShiftPerson,
	shift: {clerkUserId: string; location: string; staffRole: string | null}
): boolean {
	if (shift.clerkUserId === actor.clerkUserId) return false;
	const actorRole = actor.role?.toLowerCase();
	if (actorRole === 'admin') return true;
	if (actorRole !== 'supervisor') return false;
	return shift.staffRole?.toLowerCase() !== 'admin' && actor.locations.includes(shift.location);
}
