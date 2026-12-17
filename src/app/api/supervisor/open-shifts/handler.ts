// src/app/api/supervisor/open-shifts/handler.ts
//
// GET:  shifts still open (nobody clocked out) that the caller may close.
// POST: close one of them at the time the worker actually left
//       (lib/shift-clock-out.ts has the rules). Factored out of route.ts so
//       the permission and time rules are tested without Clerk or a database.

import {NextResponse} from 'next/server';
import {
	clockOutAccessError,
	clockOutTimeError,
	clockOutTimeFor,
	parseClockOutInput,
	visibleOpenShift,
} from '@/lib/shift-clock-out';
import type {MissedShiftPerson} from '@/lib/missed-shift';

type RoleDoc = {role: string | null; locations: string[] | null} | null | undefined;

export type OpenShiftRow = {
	id: string;
	clerkUserId: string;
	staffName: string;
	staffRole: string | null;
	location: string;
	shiftSlot: number | null;
	clockInTime: Date;
};

export type OpenShiftDependencies = {
	getUserId: () => Promise<string | null>;
	/** Role and assigned houses (role row plus employee row), or null for no role. */
	getRole: (clerkUserId: string) => Promise<RoleDoc>;
	listOpenShifts: () => Promise<OpenShiftRow[]>;
	/** The shift by id with its owner, or null. */
	findShift: (id: string) => Promise<{
		id: string;
		clerkUserId: string;
		location: string;
		clockInTime: Date;
		clockOutTime: Date | null;
	} | null>;
	getTimeZone: () => Promise<string>;
	/** Sets the clock-out only if the shift is still open; false when someone else closed it first. */
	closeShift: (change: {
		id: string;
		clockOutTime: Date;
		clockedOutBy: string;
		clockedOutAt: Date;
	}) => Promise<boolean>;
	audit: (event: {
		actorId: string;
		staffId: string;
		shiftId: string;
		location: string;
		clockInTime: Date;
		clockOutTime: Date;
	}) => Promise<void>;
	now?: () => Date;
};

const privateNoStore = {'Cache-Control': 'private, no-store'};

function error(status: number, message: string) {
	return NextResponse.json({error: message}, {status});
}

function person(clerkUserId: string, role: RoleDoc): MissedShiftPerson {
	return {clerkUserId, role: role?.role ?? null, locations: role?.locations ?? []};
}

function isSupervisorOrAdmin(role: RoleDoc) {
	const name = role?.role?.toLowerCase();
	return name === 'admin' || name === 'supervisor';
}

export function createOpenShiftHandlers(deps: OpenShiftDependencies) {
	const now = deps.now ?? (() => new Date());

	async function GET() {
		const userId = await deps.getUserId();
		if (!userId) return error(401, 'Unauthorized');

		const role = await deps.getRole(userId);
		if (!isSupervisorOrAdmin(role)) {
			return error(403, 'Only supervisors and admins can see open shifts');
		}

		const actor = person(userId, role);
		const shifts = (await deps.listOpenShifts())
			.filter((shift) => visibleOpenShift(actor, shift))
			.sort((a, b) => a.clockInTime.getTime() - b.clockInTime.getTime())
			.map(({staffRole: _staffRole, ...shift}) => shift);
		return NextResponse.json({shifts}, {headers: privateNoStore});
	}

	async function POST(request: Request) {
		try {
			return await closeShift(request);
		} catch (cause) {
			console.error('Error clocking out shift:', cause);
			return error(500, 'Could not clock out the shift. Please try again.');
		}
	}

	async function closeShift(request: Request) {
		const userId = await deps.getUserId();
		if (!userId) return error(401, 'Unauthorized');

		const actorRole = await deps.getRole(userId);
		if (!isSupervisorOrAdmin(actorRole)) {
			return error(403, 'Only supervisors and admins can clock out other staff');
		}

		const parsed = parseClockOutInput(await request.json().catch(() => null));
		if (!parsed.ok) return error(400, parsed.error);
		const input = parsed.value;

		const shift = await deps.findShift(input.shiftId);
		if (!shift) return error(404, 'Shift not found');

		const staffRole = await deps.getRole(shift.clerkUserId);
		const accessError = clockOutAccessError(
			person(userId, actorRole),
			person(shift.clerkUserId, staffRole),
			shift.location
		);
		if (accessError) return error(403, accessError);

		if (shift.clockOutTime) return error(409, 'This shift is already clocked out');

		const current = now();
		const clockOutTime = clockOutTimeFor(input, await deps.getTimeZone());
		const timeError = clockOutTimeError(shift.clockInTime, clockOutTime, current);
		if (timeError) return error(400, timeError);

		const closed = await deps.closeShift({
			id: shift.id,
			clockOutTime,
			clockedOutBy: userId,
			clockedOutAt: current,
		});
		if (!closed) return error(409, 'This shift is already clocked out');

		await deps.audit({
			actorId: userId,
			staffId: shift.clerkUserId,
			shiftId: shift.id,
			location: shift.location,
			clockInTime: shift.clockInTime,
			clockOutTime,
		});

		return NextResponse.json({id: shift.id, clockOutTime}, {status: 200});
	}

	return {GET, POST};
}
