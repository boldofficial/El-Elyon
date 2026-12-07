// lib/appointments.ts
//
// Pure rules for resident appointments: the fixed lists, who can see and
// change an appointment, which outcomes may be recorded when, and input
// validation. No database or clock access here; "today" is always the
// operational date passed in, so these rules are unit-tested directly
// (see lib/appointments.test.ts) the same way lib/tasks.ts is.
//
// Plan: docs/plans/2026-12-07-001-feat-resident-appointments-plan.md

// ---------------------------------------------------------------------------
// Fixed lists. Each is only a label: to add an entry, add a line. The
// database columns have no CHECK constraint, so no migration is needed.
// `other` stays last so nobody is ever unable to record an appointment.
// ---------------------------------------------------------------------------

export const APPOINTMENT_TYPES = [
	{key: 'primary_care', label: 'Primary care / Annual preventive health visit'},
	{key: 'dental', label: 'Dental'},
	{key: 'vision', label: 'Vision (eye doctor / optometry)'},
	{key: 'podiatry', label: 'Podiatry (foot care)'},
	{key: 'specialist', label: 'Specialist (cardiology, neurology, etc.)'},
	{key: 'mental_health', label: 'Mental health / Behavioural'},
	{key: 'therapy', label: 'Therapy (physical, occupational, speech)'},
	{key: 'lab_imaging', label: 'Lab work / Imaging'},
	{key: 'other', label: 'Other'},
] as const;

export type AppointmentType = (typeof APPOINTMENT_TYPES)[number]['key'];

export const TRANSPORT_OPTIONS = [
	{key: 'home_vehicle', label: 'Home vehicle'},
	{key: 'family', label: 'Family or guardian'},
	{key: 'medical_transport', label: 'Medical transport (NEMT)'},
	{key: 'public_transport', label: 'Public transport'},
	{key: 'other', label: 'Other'},
] as const;

export type TransportOption = (typeof TRANSPORT_OPTIONS)[number]['key'];

/** Who called an appointment off. Mirrors the CHECK on `called_off_by`. */
export const CALLED_OFF_BY = [
	{key: 'provider', label: 'Provider / clinic'},
	{key: 'home', label: 'The home'},
	{key: 'resident', label: 'Resident'},
	{key: 'family', label: 'Family or guardian'},
	{key: 'other', label: 'Other'},
] as const;

export type CalledOffBy = (typeof CALLED_OFF_BY)[number]['key'];

export const APPOINTMENT_STATUSES = [
	'scheduled',
	'attended',
	'rescheduled',
	'postponed',
	'cancelled',
	'missed',
] as const;

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/** Statuses that end an appointment some way other than "it happened". */
export type CalledOffStatus = Exclude<AppointmentStatus, 'scheduled' | 'attended'>;

export const STATUS_LABELS: Record<AppointmentStatus, string> = {
	scheduled: 'Scheduled',
	attended: 'Attended',
	rescheduled: 'Rescheduled',
	postponed: 'Postponed',
	cancelled: 'Cancelled',
	missed: 'Missed',
};

const labelFrom = (list: ReadonlyArray<{key: string; label: string}>, key: string | null) =>
	key ? (list.find((item) => item.key === key)?.label ?? 'Other') : null;

export const appointmentTypeLabel = (key: string) => labelFrom(APPOINTMENT_TYPES, key) ?? 'Other';
export const transportLabel = (key: string | null) => labelFrom(TRANSPORT_OPTIONS, key);
export const calledOffByLabel = (key: string | null) => labelFrom(CALLED_OFF_BY, key);

const hasKey = (list: ReadonlyArray<{key: string}>, value: unknown) =>
	typeof value === 'string' && list.some((item) => item.key === value);

export const isAppointmentType = (v: unknown): v is AppointmentType => hasKey(APPOINTMENT_TYPES, v);
export const isTransportOption = (v: unknown): v is TransportOption => hasKey(TRANSPORT_OPTIONS, v);
export const isCalledOffBy = (v: unknown): v is CalledOffBy => hasKey(CALLED_OFF_BY, v);

/** Fired on window after an appointment is added or changed anywhere in the portal. */
export const APPOINTMENTS_CHANGED_EVENT = 'appointments:changed';

// ---------------------------------------------------------------------------
// Who can see and change what
// ---------------------------------------------------------------------------

export interface AppointmentViewer {
	clerkUserId: string;
	/** Lower-cased role: 'admin' | 'supervisor' | 'staff'. */
	role: string;
	locations: readonly string[];
}

export interface AppointmentFacts {
	location: string;
	status: AppointmentStatus;
	/** "YYYY-MM-DD" */
	appointmentDate: string;
}

/**
 * Every staff member, supervisor and admin at the resident's home sees all of
 * its appointments (decision 7: nothing is supervisors-only). Admins see all.
 */
export function canSeeAppointment(viewer: AppointmentViewer, appt: Pick<AppointmentFacts, 'location'>) {
	return viewer.role === 'admin' || viewer.locations.includes(appt.location);
}

/**
 * Details (place, time, escort...) can be changed while the appointment is
 * still scheduled, by anyone at the home (decision 1). Once an outcome is
 * recorded the row is the record and is not edited here.
 */
export function canEditAppointment(viewer: AppointmentViewer, appt: AppointmentFacts) {
	return appt.status === 'scheduled' && canSeeAppointment(viewer, appt);
}

/**
 * Which outcomes can be recorded on an appointment today.
 *
 *  - Attended / Missed only once the day has come: nobody can have attended
 *    an appointment that is still in the future.
 *  - Rescheduled / Postponed / Cancelled at any time while it is scheduled.
 *  - A postponed appointment is still waiting for a date, so it can later be
 *    rescheduled (the new date was found) or cancelled (it was dropped).
 *  - Every other status is final.
 */
export function allowedOutcomes(
	appt: Pick<AppointmentFacts, 'status' | 'appointmentDate'>,
	today: string
): AppointmentStatus[] {
	if (appt.status === 'postponed') return ['rescheduled', 'cancelled'];
	if (appt.status !== 'scheduled') return [];
	const dayHasCome = appt.appointmentDate <= today;
	return dayHasCome
		? ['attended', 'missed', 'rescheduled', 'postponed', 'cancelled']
		: ['rescheduled', 'postponed', 'cancelled'];
}

/**
 * Still marked scheduled after its date has passed: nobody has said what
 * happened. Shown as "Outcome needed" (a quiet feed item, decision 5).
 */
export function needsOutcome(
	appt: Pick<AppointmentFacts, 'status' | 'appointmentDate'>,
	today: string
) {
	return appt.status === 'scheduled' && appt.appointmentDate < today;
}

/** "YYYY-MM-DD" moved by whole days (UTC arithmetic, so no DST surprises). */
export function addDaysIso(isoDate: string, days: number): string {
	const d = new Date(`${isoDate}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}

/** First and last day of a "YYYY-MM" month, or null if it is not one. */
export function monthRange(month: string): {from: string; to: string} | null {
	if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
	const [y, m] = month.split('-').map(Number);
	const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
	return {from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}`};
}

/**
 * What the shift should hear about a scheduled appointment in the feed:
 *  - coming_up      – today or tomorrow, so transport and paperwork get sorted
 *  - outcome_needed – the day has passed and nobody recorded what happened
 *  - null           – nothing to say (further out, or not scheduled)
 * Both are quiet feed items (decision 5); neither raises a banner.
 */
export function appointmentAlertKind(
	appt: Pick<AppointmentFacts, 'status' | 'appointmentDate'>,
	today: string
): 'coming_up' | 'outcome_needed' | null {
	if (appt.status !== 'scheduled') return null;
	if (appt.appointmentDate < today) return 'outcome_needed';
	if (appt.appointmentDate <= addDaysIso(today, 1)) return 'coming_up';
	return null;
}

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

export class AppointmentValidationError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'AppointmentValidationError';
	}
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const APPT_SHORT_MAX = 255;
export const APPT_TEXT_MAX = 2000;
export const APPT_PHONE_MAX = 40;

/** True for a real calendar date in "YYYY-MM-DD" form (rejects 2026-02-30). */
export function isIsoDate(value: unknown): value is string {
	if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) return false;
	const parsed = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function requiredText(value: unknown, field: string, max: number): string {
	if (typeof value !== 'string' || !value.trim()) {
		throw new AppointmentValidationError(`${field} is required`);
	}
	const trimmed = value.trim();
	if (trimmed.length > max) {
		throw new AppointmentValidationError(`${field} must be ${max} characters or fewer`);
	}
	return trimmed;
}

function optionalText(value: unknown, field: string, max: number): string | null {
	if (value === undefined || value === null) return null;
	if (typeof value !== 'string') throw new AppointmentValidationError(`${field} must be text`);
	const trimmed = value.trim();
	if (!trimmed) return null;
	if (trimmed.length > max) {
		throw new AppointmentValidationError(`${field} must be ${max} characters or fewer`);
	}
	return trimmed;
}

function requiredTime(value: unknown, field = 'Time'): string {
	if (typeof value !== 'string' || !CLOCK_TIME_RE.test(value)) {
		throw new AppointmentValidationError(`${field} must be in HH:MM form`);
	}
	return value;
}

function dateNotPast(value: unknown, field: string, today: string): string {
	if (!isIsoDate(value)) throw new AppointmentValidationError(`A valid ${field} is required`);
	if (value < today) {
		throw new AppointmentValidationError(`The ${field} cannot be in the past`);
	}
	return value;
}

export interface AppointmentInput {
	appointmentDate: string;
	appointmentTime: string;
	type: AppointmentType;
	purpose: string;
	placeName: string;
	address: string;
	phone: string | null;
	escortStaffId: string | null;
	transport: TransportOption | null;
	notes: string | null;
}

/**
 * Normalizes the details of a new or edited appointment. Checks that need
 * the database (is the resident at a home the caller works at, does the
 * escort work there) belong to the mutation layer.
 *
 * There is no back-filling (decision 6), so a new appointment, or a changed
 * date, must be today or later. An unchanged past date may be left alone.
 */
export function validateAppointmentInput(
	raw: Record<string, unknown>,
	options: {today: string; requireNotPast: boolean}
): AppointmentInput {
	if (!isAppointmentType(raw.type)) {
		throw new AppointmentValidationError('Choose the type of appointment');
	}

	if (!isIsoDate(raw.appointmentDate)) {
		throw new AppointmentValidationError('A valid appointment date is required');
	}
	const appointmentDate = options.requireNotPast
		? dateNotPast(raw.appointmentDate, 'appointment date', options.today)
		: raw.appointmentDate;

	let transport: TransportOption | null = null;
	if (raw.transport !== undefined && raw.transport !== null && raw.transport !== '') {
		if (!isTransportOption(raw.transport)) {
			throw new AppointmentValidationError('Choose how the resident is getting there');
		}
		transport = raw.transport;
	}

	let escortStaffId: string | null = null;
	if (raw.escortStaffId !== undefined && raw.escortStaffId !== null && raw.escortStaffId !== '') {
		if (typeof raw.escortStaffId !== 'string') {
			throw new AppointmentValidationError('Escort is invalid');
		}
		escortStaffId = raw.escortStaffId;
	}

	return {
		appointmentDate,
		appointmentTime: requiredTime(raw.appointmentTime),
		type: raw.type,
		purpose: requiredText(raw.purpose, 'Purpose', APPT_TEXT_MAX),
		placeName: requiredText(raw.placeName, 'Place', APPT_SHORT_MAX),
		address: requiredText(raw.address, 'Address', APPT_TEXT_MAX),
		phone: optionalText(raw.phone, 'Phone', APPT_PHONE_MAX),
		escortStaffId,
		transport,
		notes: optionalText(raw.notes, 'Notes', APPT_TEXT_MAX),
	};
}

export type OutcomeInput =
	| {status: 'attended'; note: string | null}
	| {
			status: CalledOffStatus;
			reason: string;
			calledOffBy: CalledOffBy;
			/** Rescheduled only: the new appointment's date and time. */
			newDate?: string;
			newTime?: string;
			/** Postponed only: when the "find a new date" task is due. */
			followUpDate?: string;
	  };

/**
 * Checks an outcome against what this appointment allows today. Attended
 * takes an optional short note (decision 8). Every other outcome needs a
 * reason and who called it off, so the yearly record explains itself.
 */
export function validateOutcomeInput(
	raw: Record<string, unknown>,
	appt: Pick<AppointmentFacts, 'status' | 'appointmentDate'>,
	today: string
): OutcomeInput {
	const status = raw.status;
	if (typeof status !== 'string' || !(APPOINTMENT_STATUSES as readonly string[]).includes(status)) {
		throw new AppointmentValidationError('Choose what happened');
	}
	if (!allowedOutcomes(appt, today).includes(status as AppointmentStatus)) {
		throw new AppointmentValidationError(
			appt.status === 'scheduled' && (status === 'attended' || status === 'missed')
				? 'This appointment has not happened yet'
				: `This appointment cannot be marked ${STATUS_LABELS[status as AppointmentStatus].toLowerCase()}`
		);
	}

	if (status === 'attended') {
		return {status, note: optionalText(raw.note, 'Note', APPT_TEXT_MAX)};
	}

	const reason = requiredText(raw.reason, 'A reason', APPT_TEXT_MAX);
	if (!isCalledOffBy(raw.calledOffBy)) {
		throw new AppointmentValidationError('Choose who called it off');
	}
	const base = {status: status as CalledOffStatus, reason, calledOffBy: raw.calledOffBy};

	if (status === 'rescheduled') {
		return {
			...base,
			newDate: dateNotPast(raw.newDate, 'new date', today),
			newTime: requiredTime(raw.newTime, 'New time'),
		};
	}
	if (status === 'postponed') {
		return {...base, followUpDate: dateNotPast(raw.followUpDate, 'follow-up date', today)};
	}
	return base;
}
