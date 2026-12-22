// db/mutations/appointments.ts
//
// Write side of resident appointments. The "who may do what" and "which
// outcome is allowed today" decisions live in lib/appointments.ts; this file
// loads the facts, checks what only the database knows (does the escort work
// at this home, is the resident still active), and writes.
//
// Rows are never deleted. Every status write is guarded on the status the
// caller saw, so a double tap or two people recording an outcome at once
// writes exactly one.

import {randomUUID} from 'node:crypto';
import {and, eq, sql} from 'drizzle-orm';
import {db} from '../index';
import {employees, residentAppointments, tasks} from '../schema';
import {AccessDeniedError, getUserRoleDoc, logAudit} from '@/lib/db-helpers';
import {getClerkUser} from '@/lib/clerk';
import {isInactiveResident} from '@/lib/resident-status';
import {
	AppointmentValidationError,
	canEditAppointment,
	canSeeAppointment,
	validateAppointmentInput,
	validateOutcomeInput,
	type AppointmentInput,
	type AppointmentViewer,
} from '@/lib/appointments';
import {
	appointmentFacts,
	loadAppointmentViewer,
	loadVisibleResident,
	operationalToday,
	toAppointmentDto,
	type AppointmentDto,
	type AppointmentRow,
} from '../queries/appointments';

export {AppointmentValidationError};

/** The appointment changed underneath the caller (outcome already recorded). */
export class AppointmentConflictError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'AppointmentConflictError';
	}
}

const ALREADY_CHANGED = 'Someone has already recorded what happened to this appointment';

export async function resolveStaffName(clerkUserId: string): Promise<string> {
	const employee = await db.query.employees.findFirst({
		where: eq(employees.clerkUserId, clerkUserId),
		columns: {name: true},
	});
	const name = employee?.name?.trim();
	if (name) return name;
	const clerkUser = await getClerkUser(clerkUserId);
	return clerkUser?.name || 'Unknown';
}

async function deny(viewer: AppointmentViewer, detail: string, location = ''): Promise<never> {
	await logAudit({
		clerkUserId: viewer.clerkUserId,
		event: 'access_denied',
		details: detail,
		deviceId: 'system',
		location,
	});
	throw new AccessDeniedError('Access denied');
}

/** Missing and not-visible are both denied, so ids cannot be probed. */
async function loadVisibleAppointment(
	viewer: AppointmentViewer,
	appointmentId: string
): Promise<AppointmentRow> {
	const row = await db.query.residentAppointments.findFirst({
		where: eq(residentAppointments.id, appointmentId),
	});
	if (!row || !canSeeAppointment(viewer, row)) {
		return deny(viewer, `appointments_not_visible_${appointmentId}`, row?.location);
	}
	return row;
}

/** The escort must work at the resident's home. Returns the name to snapshot. */
async function escortName(input: AppointmentInput, location: string): Promise<string | null> {
	if (!input.escortStaffId) return null;
	const escort = await getUserRoleDoc(input.escortStaffId);
	const role = (escort?.role ?? '').toLowerCase();
	const worksHere = role === 'admin' || (escort?.locations ?? []).includes(location);
	if (!escort || !['admin', 'supervisor', 'staff'].includes(role) || !worksHere) {
		throw new AppointmentValidationError('The escort does not work at this home');
	}
	return resolveStaffName(input.escortStaffId);
}

export async function createAppointment(
	clerkUserId: string,
	raw: Record<string, unknown>
): Promise<AppointmentDto> {
	const viewer = await loadAppointmentViewer(clerkUserId);
	if (typeof raw.residentId !== 'string' || !raw.residentId) {
		throw new AppointmentValidationError('Choose a resident');
	}
	const resident = await loadVisibleResident(viewer, raw.residentId);
	if (isInactiveResident(resident)) {
		throw new AppointmentValidationError('This resident is no longer active');
	}
	const today = await operationalToday();
	const input = validateAppointmentInput(raw, {today, requireNotPast: true});

	const [created] = await db
		.insert(residentAppointments)
		.values({
			...input,
			residentId: resident.id,
			location: resident.location,
			escortNameSnapshot: await escortName(input, resident.location),
			createdBy: clerkUserId,
			createdByNameSnapshot: await resolveStaffName(clerkUserId),
		})
		.returning();

	return toAppointmentDto(created, viewer, today);
}

/**
 * Edits the details of a scheduled appointment. Fields left out of `raw`
 * keep their value. The resident cannot be changed: an appointment for
 * someone else is a different appointment.
 */
export async function updateAppointment(
	clerkUserId: string,
	appointmentId: string,
	raw: Record<string, unknown>
): Promise<AppointmentDto> {
	const viewer = await loadAppointmentViewer(clerkUserId);
	const today = await operationalToday();
	const existing = await loadVisibleAppointment(viewer, appointmentId);

	if (existing.status !== 'scheduled') throw new AppointmentConflictError(ALREADY_CHANGED);
	if (!canEditAppointment(viewer, appointmentFacts(existing))) {
		await deny(viewer, `appointments_edit_denied_${appointmentId}`, existing.location);
	}

	const pick = (key: keyof AppointmentInput) => (key in raw ? raw[key] : existing[key]);
	const input = validateAppointmentInput(
		{
			appointmentDate: pick('appointmentDate'),
			appointmentTime: pick('appointmentTime'),
			type: pick('type'),
			purpose: pick('purpose'),
			placeName: pick('placeName'),
			address: pick('address'),
			phone: pick('phone'),
			escortStaffId: pick('escortStaffId'),
			transport: pick('transport'),
			notes: pick('notes'),
		},
		// A past date may be left alone, but not moved to another day gone by.
		{today, requireNotPast: dateChanged(raw, existing)}
	);

	const [updated] = await db
		.update(residentAppointments)
		.set({
			...input,
			escortNameSnapshot:
				input.escortStaffId === existing.escortStaffId
					? existing.escortNameSnapshot
					: await escortName(input, existing.location),
			updatedAt: new Date(),
			updatedBy: clerkUserId,
		})
		.where(
			and(
				eq(residentAppointments.id, appointmentId),
				eq(residentAppointments.status, 'scheduled')
			)
		)
		.returning();
	if (!updated) throw new AppointmentConflictError(ALREADY_CHANGED);

	return toAppointmentDto(updated, viewer, today);
}

function dateChanged(raw: Record<string, unknown>, existing: AppointmentRow) {
	return 'appointmentDate' in raw && raw.appointmentDate !== existing.appointmentDate;
}

/**
 * Records what happened: attended, missed, cancelled, postponed or
 * rescheduled.
 *
 *  - Rescheduled marks this row and creates the new appointment in ONE SQL
 *    statement (a data-modifying CTE), so there is never a "rescheduled"
 *    row without its replacement, and the guard on the old status decides
 *    whether either happens.
 *  - Postponed does the same with a "Find a new date" task for the home.
 *  - Rescheduling a postponed appointment closes its open follow-up task.
 */
export async function recordAppointmentOutcome(
	clerkUserId: string,
	appointmentId: string,
	raw: Record<string, unknown>
): Promise<AppointmentDto> {
	const viewer = await loadAppointmentViewer(clerkUserId);
	const today = await operationalToday();
	const existing = await loadVisibleAppointment(viewer, appointmentId);
	const outcome = validateOutcomeInput(raw, appointmentFacts(existing), today);
	const actorName = await resolveStaffName(clerkUserId);

	const guard = and(
		eq(residentAppointments.id, appointmentId),
		eq(residentAppointments.status, existing.status)
	);
	const stamp = {
		status: outcome.status,
		statusChangedAt: new Date(),
		statusChangedBy: clerkUserId,
		statusChangedByNameSnapshot: actorName,
	};

	if (outcome.status === 'attended') {
		const [updated] = await db
			.update(residentAppointments)
			.set({...stamp, outcomeNote: outcome.note})
			.where(guard)
			.returning();
		if (!updated) throw new AppointmentConflictError(ALREADY_CHANGED);
		return toAppointmentDto(updated, viewer, today);
	}

	const calledOff = {statusReason: outcome.reason, calledOffBy: outcome.calledOffBy};

	if (outcome.status === 'rescheduled') {
		const newId = randomUUID();
		const result = await db.execute(sql`
			with moved as (
				update ${residentAppointments}
				set status = 'rescheduled',
					status_reason = ${outcome.reason},
					called_off_by = ${outcome.calledOffBy},
					status_changed_at = now(),
					status_changed_by = ${clerkUserId},
					status_changed_by_name_snapshot = ${actorName}
				where id = ${appointmentId} and status = ${existing.status}
				returning *
			)
			insert into ${residentAppointments} (
				id, resident_id, location, appointment_date, appointment_time, type,
				purpose, place_name, address, phone, escort_staff_id,
				escort_name_snapshot, transport, notes, rescheduled_from_id,
				created_by, created_by_name_snapshot
			)
			select ${newId}::uuid, resident_id, location, ${outcome.newDate}::date, ${outcome.newTime}, type,
				purpose, place_name, address, phone, escort_staff_id,
				escort_name_snapshot, transport, notes, id,
				${clerkUserId}, ${actorName}
			from moved
			returning id
		`);
		if (result.rows.length === 0) throw new AppointmentConflictError(ALREADY_CHANGED);

		if (existing.followUpTaskId) {
			// Best effort: the date has been found, so the reminder is done.
			await db
				.update(tasks)
				.set({
					status: 'done',
					completedAt: new Date(),
					completedBy: clerkUserId,
					completedByNameSnapshot: actorName,
					completionNote: `New date booked: ${outcome.newDate} ${outcome.newTime}`,
				})
				.where(and(eq(tasks.id, existing.followUpTaskId), eq(tasks.status, 'open')));
		}

		const fresh = await db.query.residentAppointments.findFirst({
			where: eq(residentAppointments.id, appointmentId),
		});
		const replacement = await db.query.residentAppointments.findFirst({
			where: eq(residentAppointments.id, newId),
		});
		return toAppointmentDto(fresh!, viewer, today, {to: replacement});
	}

	if (outcome.status === 'postponed') {
		const taskId = randomUUID();
		const resident = await loadVisibleResident(viewer, existing.residentId);
		const title = `Find a new date: ${existing.purpose} (${resident.name})`.slice(0, 200);
		const description =
			`Postponed appointment at ${existing.placeName}, originally ${existing.appointmentDate} ` +
			`${existing.appointmentTime}. Reason: ${outcome.reason}. ` +
			`When a date is found, open the resident's Appointments tab and choose Reschedule.`;

		// The task insert runs only if the guarded update matched, and the
		// foreign key from follow_up_task_id is checked at the end of the
		// statement, after both writes.
		const result = await db.execute(sql`
			with postponed as (
				update ${residentAppointments}
				set status = 'postponed',
					status_reason = ${outcome.reason},
					called_off_by = ${outcome.calledOffBy},
					status_changed_at = now(),
					status_changed_by = ${clerkUserId},
					status_changed_by_name_snapshot = ${actorName},
					follow_up_task_id = ${taskId}::uuid
				where id = ${appointmentId} and status = ${existing.status}
				returning location, resident_id
			)
			insert into ${tasks} (
				id, kind, title, description, location, resident_id, visibility,
				due_date, created_by, created_by_name_snapshot
			)
			select ${taskId}::uuid, 'appointment', ${title}, ${description}, location, resident_id,
				'home', ${outcome.followUpDate}::date, ${clerkUserId}, ${actorName}
			from postponed
			returning id
		`);
		if (result.rows.length === 0) throw new AppointmentConflictError(ALREADY_CHANGED);

		const fresh = await db.query.residentAppointments.findFirst({
			where: eq(residentAppointments.id, appointmentId),
		});
		return toAppointmentDto(fresh!, viewer, today);
	}

	// Cancelled or missed.
	const [updated] = await db
		.update(residentAppointments)
		.set({...stamp, ...calledOff})
		.where(guard)
		.returning();
	if (!updated) throw new AppointmentConflictError(ALREADY_CHANGED);
	return toAppointmentDto(updated, viewer, today);
}
