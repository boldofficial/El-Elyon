// db/queries/appointments.ts
//
// Read side of resident appointments. Every entry point takes the caller's
// Clerk id and goes through `loadVisibleResident`, which denies (and audits)
// a resident at a home the caller does not work at. Who may do what is
// decided by the pure rules in lib/appointments.ts; this file only loads the
// facts and shapes them for the UI.

import {and, asc, between, desc, eq, inArray, lte, type SQL} from 'drizzle-orm';
import {db} from '../index';
import {residentAppointments, residents} from '../schema';
import {AccessDeniedError, logAudit, requireCareAccess} from '@/lib/db-helpers';
import {isInactiveResident} from '@/lib/resident-status';
import {
	allowedOutcomes,
	addDaysIso,
	appointmentAlertKind,
	appointmentTypeLabel,
	monthRange,
	AppointmentValidationError,
	calledOffByLabel,
	canEditAppointment,
	canSeeAppointment,
	needsOutcome,
	transportLabel,
	type AppointmentFacts,
	type AppointmentStatus,
	type AppointmentViewer,
} from '@/lib/appointments';
import {getTaskAssigneeOptions, operationalToday, type TaskAssigneeOption} from './tasks';

export {operationalToday};

export type AppointmentRow = typeof residentAppointments.$inferSelect;

/** Another appointment in the same reschedule chain, for "moved to / from". */
export type AppointmentLink = {id: string; date: string; time: string};

export type AppointmentDto = {
	id: string;
	residentId: string;
	location: string;
	appointmentDate: string;
	appointmentTime: string;
	type: string;
	typeLabel: string;
	purpose: string;
	placeName: string;
	address: string;
	phone: string | null;
	escortStaffId: string | null;
	escortName: string | null;
	transport: string | null;
	transportLabel: string | null;
	notes: string | null;
	status: AppointmentStatus;
	statusReason: string | null;
	calledOffBy: string | null;
	calledOffByLabel: string | null;
	outcomeNote: string | null;
	statusChangedAt: string | null;
	statusChangedByName: string | null;
	rescheduledFrom: AppointmentLink | null;
	rescheduledTo: AppointmentLink | null;
	followUpTaskId: string | null;
	createdByName: string;
	createdAt: string;
	/** Still scheduled after its date: nobody has recorded what happened. */
	needsOutcome: boolean;
	/** What the caller may do, so the UI does not re-derive the rules. */
	canEdit: boolean;
	allowedOutcomes: AppointmentStatus[];
};

export async function loadAppointmentViewer(clerkUserId: string): Promise<AppointmentViewer> {
	const userRole = await requireCareAccess(clerkUserId);
	return {
		clerkUserId,
		role: (userRole.role ?? '').toLowerCase(),
		locations: userRole.locations ?? [],
	};
}

export function appointmentFacts(row: AppointmentRow): AppointmentFacts {
	return {
		location: row.location,
		status: row.status as AppointmentStatus,
		appointmentDate: row.appointmentDate,
	};
}

const link = (row: AppointmentRow | undefined | null): AppointmentLink | null =>
	row ? {id: row.id, date: row.appointmentDate, time: row.appointmentTime} : null;

export function toAppointmentDto(
	row: AppointmentRow,
	viewer: AppointmentViewer,
	today: string,
	chain: {from?: AppointmentRow | null; to?: AppointmentRow | null} = {}
): AppointmentDto {
	const facts = appointmentFacts(row);
	return {
		id: row.id,
		residentId: row.residentId,
		location: row.location,
		appointmentDate: row.appointmentDate,
		appointmentTime: row.appointmentTime,
		type: row.type,
		typeLabel: appointmentTypeLabel(row.type),
		purpose: row.purpose,
		placeName: row.placeName,
		address: row.address,
		phone: row.phone,
		escortStaffId: row.escortStaffId,
		escortName: row.escortNameSnapshot,
		transport: row.transport,
		transportLabel: transportLabel(row.transport),
		notes: row.notes,
		status: facts.status,
		statusReason: row.statusReason,
		calledOffBy: row.calledOffBy,
		calledOffByLabel: calledOffByLabel(row.calledOffBy),
		outcomeNote: row.outcomeNote,
		statusChangedAt: row.statusChangedAt?.toISOString() ?? null,
		statusChangedByName: row.statusChangedByNameSnapshot,
		rescheduledFrom: link(chain.from),
		rescheduledTo: link(chain.to),
		followUpTaskId: row.followUpTaskId,
		createdByName: row.createdByNameSnapshot,
		createdAt: row.createdAt.toISOString(),
		needsOutcome: needsOutcome(facts, today),
		canEdit: canEditAppointment(viewer, facts),
		allowedOutcomes: canSeeAppointment(viewer, facts) ? allowedOutcomes(facts, today) : [],
	};
}

export type VisibleResident = {id: string; name: string; location: string; status: string | null};

/**
 * Loads a resident the caller may see. A resident that does not exist and
 * one at another home are both denied, so the 403/404 split cannot be used
 * to probe which resident ids are real.
 */
export async function loadVisibleResident(
	viewer: AppointmentViewer,
	residentId: string
): Promise<VisibleResident> {
	const resident = await db.query.residents.findFirst({
		where: eq(residents.id, residentId),
		columns: {id: true, name: true, location: true, status: true},
	});
	if (!resident || !canSeeAppointment(viewer, resident)) {
		await logAudit({
			clerkUserId: viewer.clerkUserId,
			event: 'access_denied',
			details: `appointments_resident_not_visible_${residentId}`,
			deviceId: 'system',
			location: resident?.location ?? '',
		});
		throw new AccessDeniedError('Access denied');
	}
	return resident;
}

/** Links every row to the rows it was rescheduled from / to. */
export function withChains(rows: AppointmentRow[]) {
	const byId = new Map(rows.map((row) => [row.id, row]));
	const byFrom = new Map(
		rows.filter((row) => row.rescheduledFromId).map((row) => [row.rescheduledFromId!, row])
	);
	return rows.map((row) => ({
		row,
		from: row.rescheduledFromId ? byId.get(row.rescheduledFromId) ?? null : null,
		to: byFrom.get(row.id) ?? null,
	}));
}

export type ResidentAppointments = {
	today: string;
	residentName: string;
	location: string;
	residentActive: boolean;
	/** Scheduled or postponed, soonest first. "Outcome needed" ones lead. */
	upcoming: AppointmentDto[];
	/** Everything with a final outcome, most recent first. */
	past: AppointmentDto[];
};

/**
 * All of one resident's appointments. The full history comes back (a
 * resident has at most a few dozen a year), so the reschedule chain can be
 * resolved in memory and the year filter is applied in the UI.
 */
export async function getAppointmentsForResident(
	clerkUserId: string,
	residentId: string
): Promise<ResidentAppointments> {
	const viewer = await loadAppointmentViewer(clerkUserId);
	const resident = await loadVisibleResident(viewer, residentId);
	const today = await operationalToday();

	const rows = await db
		.select()
		.from(residentAppointments)
		.where(eq(residentAppointments.residentId, residentId))
		.orderBy(
			asc(residentAppointments.appointmentDate),
			asc(residentAppointments.appointmentTime),
			desc(residentAppointments.createdAt)
		);

	const dtos = withChains(rows).map(({row, from, to}) =>
		toAppointmentDto(row, viewer, today, {from, to})
	);
	const open = (dto: AppointmentDto) => dto.status === 'scheduled' || dto.status === 'postponed';

	return {
		today,
		residentName: resident.name,
		location: resident.location,
		residentActive: !isInactiveResident(resident),
		upcoming: dtos.filter(open),
		past: dtos.filter((dto) => !open(dto)).reverse(),
	};
}

/** Pickers for the appointment form: who can escort, at the resident's home. */
export async function getAppointmentFormOptions(
	clerkUserId: string,
	residentId: string
): Promise<{escorts: TaskAssigneeOption[]}> {
	const viewer = await loadAppointmentViewer(clerkUserId);
	const resident = await loadVisibleResident(viewer, residentId);
	return {escorts: await getTaskAssigneeOptions(clerkUserId, resident.location)};
}

// ---------------------------------------------------------------------------
// Across homes: shift calendar and dashboard feed
// ---------------------------------------------------------------------------

/** One appointment as the shift calendar and feed show it. */
export type AppointmentSummary = {
	id: string;
	residentId: string;
	residentName: string;
	location: string;
	appointmentDate: string;
	appointmentTime: string;
	typeLabel: string;
	purpose: string;
	placeName: string;
	escortName: string | null;
	transportLabel: string | null;
	needsOutcome: boolean;
	/** Relative to the operational date, so the client needs no clock. */
	day: 'past' | 'today' | 'tomorrow' | 'later';
};

/**
 * SQL location gate: admins see every home, everyone else only their own.
 * Returns null when the caller has no homes at all.
 */
function homesCondition(viewer: AppointmentViewer): SQL | undefined | null {
	if (viewer.role === 'admin') return undefined;
	if (viewer.locations.length === 0) return null;
	return inArray(residentAppointments.location, [...viewer.locations]);
}

const summaryColumns = {
	appt: residentAppointments,
	residentName: residents.name,
	residentStatus: residents.status,
};

function toSummary(
	row: {appt: AppointmentRow; residentName: string},
	today: string
): AppointmentSummary {
	const a = row.appt;
	return {
		id: a.id,
		residentId: a.residentId,
		residentName: row.residentName,
		location: a.location,
		appointmentDate: a.appointmentDate,
		appointmentTime: a.appointmentTime,
		typeLabel: appointmentTypeLabel(a.type),
		purpose: a.purpose,
		placeName: a.placeName,
		escortName: a.escortNameSnapshot,
		transportLabel: transportLabel(a.transport),
		needsOutcome: needsOutcome(appointmentFacts(a), today),
		day:
			a.appointmentDate < today
				? 'past'
				: a.appointmentDate === today
					? 'today'
					: a.appointmentDate === addDaysIso(today, 1)
						? 'tomorrow'
						: 'later',
	};
}

/**
 * Scheduled appointments in one month at the caller's homes, for the shift
 * calendar. Only `scheduled` ones: a moved or cancelled appointment would
 * otherwise sit on a day nobody is going anywhere. Their history lives on
 * the resident's Appointments tab.
 */
export async function getAppointmentCalendar(
	clerkUserId: string,
	month: string
): Promise<{today: string; appointments: AppointmentSummary[]}> {
	const range = monthRange(month);
	if (!range) throw new AppointmentValidationError('Month must be in YYYY-MM form');
	const viewer = await loadAppointmentViewer(clerkUserId);
	const today = await operationalToday();
	const scope = homesCondition(viewer);
	if (scope === null) return {today, appointments: []};

	const rows = await db
		.select(summaryColumns)
		.from(residentAppointments)
		.innerJoin(residents, eq(residentAppointments.residentId, residents.id))
		.where(
			and(
				scope,
				eq(residentAppointments.status, 'scheduled'),
				between(residentAppointments.appointmentDate, range.from, range.to)
			)
		)
		.orderBy(asc(residentAppointments.appointmentDate), asc(residentAppointments.appointmentTime));

	return {
		today,
		appointments: rows
			.filter((row) => !isInactiveResident({status: row.residentStatus}))
			.map((row) => toSummary(row, today)),
	};
}

export type AppointmentAlerts = {
	/** Today and tomorrow, soonest first. */
	appointmentsComingUp: AppointmentSummary[];
	/** Day has passed, still scheduled. Oldest first. */
	appointmentsNeedingOutcome: AppointmentSummary[];
};

/**
 * Quiet feed items (decision 5): appointments coming up today or tomorrow,
 * and ones whose day has passed with no outcome recorded. Residents who have
 * become inactive stop alerting; their appointments are kept.
 */
export async function getAppointmentAlertsForUser(
	clerkUserId: string
): Promise<AppointmentAlerts> {
	const alerts: AppointmentAlerts = {appointmentsComingUp: [], appointmentsNeedingOutcome: []};
	const viewer = await loadAppointmentViewer(clerkUserId);
	const scope = homesCondition(viewer);
	if (scope === null) return alerts;
	const today = await operationalToday();

	const rows = await db
		.select(summaryColumns)
		.from(residentAppointments)
		.innerJoin(residents, eq(residentAppointments.residentId, residents.id))
		.where(
			and(
				scope,
				eq(residentAppointments.status, 'scheduled'),
				lte(residentAppointments.appointmentDate, addDaysIso(today, 1))
			)
		)
		.orderBy(asc(residentAppointments.appointmentDate), asc(residentAppointments.appointmentTime));

	for (const row of rows) {
		if (isInactiveResident({status: row.residentStatus})) continue;
		const kind = appointmentAlertKind(appointmentFacts(row.appt), today);
		if (kind === 'coming_up') alerts.appointmentsComingUp.push(toSummary(row, today));
		if (kind === 'outcome_needed') alerts.appointmentsNeedingOutcome.push(toSummary(row, today));
	}
	return alerts;
}
