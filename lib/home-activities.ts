// lib/home-activities.ts
//
// Pure rules for the weekly recreation activity every home does: the activity
// list, what counts as a week, when a week is met, who can change an entry,
// when to remind, and input validation. No database or clock access here;
// "today" is always the operational date passed in, so these rules are
// unit-tested directly (lib/home-activities.test.ts), like lib/appointments.ts.
//
// Plans: docs/plans/2026-12-21-001-feat-recreation-activities-plan.md and
// docs/plans/2026-12-23-001-feat-recreation-suggestions-plan.md

import {
	LATE_ENTRY_MAX_DAYS,
	daysBetween,
	isCalendarDate,
	isWithinCareLogEditWindow,
	shiftDate,
} from './care-log-policy';

// ---------------------------------------------------------------------------
// Fixed lists. Only labels: to add an activity, add a line. The column has no
// CHECK constraint, so no migration is needed. `other` stays last.
// ---------------------------------------------------------------------------

export const ACTIVITY_TYPES = [
	{key: 'bowling', label: 'Bowling', icon: '🎳', atHome: false, backFrom: 'bowling'},
	{key: 'movies', label: 'Movies', icon: '🎬', atHome: false, backFrom: 'the movies'},
	{key: 'zoo_museum', label: 'Zoo or museum', icon: '🦁', atHome: false, backFrom: 'the zoo or museum'},
	{key: 'park_walk', label: 'Park or walk', icon: '🌳', atHome: false, backFrom: 'the park or walk'},
	{key: 'eating_out', label: 'Eating out', icon: '🍽️', atHome: false, backFrom: 'eating out'},
	{key: 'shopping', label: 'Shopping', icon: '🛍️', atHome: false, backFrom: 'shopping'},
	{key: 'community_event', label: 'Community or church event', icon: '🎉', atHome: false, backFrom: 'the community or church event'},
	// Nobody comes "back from" these two, so tonight's question is worded differently.
	{key: 'home_activity', label: 'Games or crafts at home', icon: '🎲', atHome: true, backFrom: null},
	{key: 'other', label: 'Other', icon: '⭐', atHome: false, backFrom: null},
] as const;

export type ActivityType = (typeof ACTIVITY_TYPES)[number]['key'];

/** Filled into "Where" for activities that happen at the home. */
export const AT_HOME_PLACE = 'At home';

export const isActivityType = (value: unknown): value is ActivityType =>
	typeof value === 'string' && ACTIVITY_TYPES.some((type) => type.key === value);

/** What to call an activity on screen. "Other" shows what staff typed. */
export function activityLabel(type: string, typeOther: string | null): string {
	if (type === 'other' && typeOther) return typeOther;
	return ACTIVITY_TYPES.find((item) => item.key === type)?.label ?? 'Other';
}

/**
 * planned  – intended for a day; does not meet the week's goal by itself
 * done     – it happened, and who took part is recorded
 * not_done – it was planned and did not happen
 * void     – entered by mistake; kept, but counts for nothing
 */
export const ACTIVITY_STATUSES = ['planned', 'done', 'not_done', 'void'] as const;
export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number];

/** Fired on window after an activity is added or changed anywhere in the portal. */
export const HOME_ACTIVITIES_CHANGED_EVENT = 'home-activities:changed';

/**
 * Fired on window to answer one of today's plans from elsewhere on the shift
 * screen; the card above the calendar listens and opens its form.
 */
export const ANSWER_ACTIVITY_EVENT = 'home-activities:answer';
export type AnswerActivityDetail = {id: string; action: 'done' | 'not_done'};

// ---------------------------------------------------------------------------
// Weeks: Sunday to Saturday, the same rows the calendar draws
// ---------------------------------------------------------------------------

/** The Sunday that starts the week `isoDate` falls in. */
export function weekStartOf(isoDate: string): string {
	return shiftDate(isoDate, -weekdayOf(isoDate));
}

export const weekEndOf = (isoDate: string) => shiftDate(weekStartOf(isoDate), 6);

/** 0 = Sunday … 6 = Saturday. */
function weekdayOf(isoDate: string): number {
	return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

export interface WeekActivity {
	activityDate: string;
	status: ActivityStatus;
}

export type WeekStatus = 'done' | 'planned' | 'not_yet' | 'missed';

/**
 * The first week homes are expected to do this: the first full week of
 * January 2027 (the 1st is a Friday). Earlier weeks are never missed and send
 * no reminder. Activities can still be logged or planned for them.
 */
export const TRACKING_STARTS_ON = '2027-01-03';

/** Whether the week containing `day` is one homes are expected to meet. */
export const trackingStarted = (day: string) => weekEndOf(day) >= TRACKING_STARTS_ON;

/**
 * Where one home stands for the week containing `day`. One done activity
 * meets the week. A plan never does, and a plan whose day has gone by is not
 * a plan any more. The current week is never "missed"; it can still be met.
 */
export function weekStatus(
	activities: readonly WeekActivity[],
	day: string,
	today: string
): WeekStatus {
	const from = weekStartOf(day);
	const to = weekEndOf(day);
	const inWeek = activities.filter((a) => a.activityDate >= from && a.activityDate <= to);
	if (inWeek.some((a) => a.status === 'done')) return 'done';
	if (inWeek.some((a) => a.status === 'planned' && a.activityDate >= today)) return 'planned';
	return to < today ? 'missed' : 'not_yet';
}

/**
 * A week as the week-by-week page shows it. On top of the four above:
 * ahead       – has not started yet and nothing is planned
 * not_counted – went by with nothing, but nobody was expected to record it
 */
export type OverviewWeekStatus = WeekStatus | 'ahead' | 'not_counted';

/**
 * `countFrom` is the day this home started being expected to do this: weeks
 * that ended before it are never "missed". Null means nothing is expected of
 * the home at all (nobody lives there now).
 */
export function overviewWeekStatus(
	activities: readonly WeekActivity[],
	weekStart: string,
	today: string,
	countFrom: string | null
): OverviewWeekStatus {
	const status = weekStatus(activities, weekStart, today);
	if (status === 'done' || status === 'planned') return status;
	if (countFrom === null || weekEndOf(weekStart) < countFrom) return 'not_counted';
	if (weekStart > today) return 'ahead';
	return status;
}

/** The Sundays of every week that has at least one day in "YYYY-MM". */
export function weeksOfMonth(month: string): string[] {
	const weeks: string[] = [];
	let start = weekStartOf(`${month}-01`);
	while (start.slice(0, 7) <= month) {
		weeks.push(start);
		start = shiftDate(start, 7);
	}
	return weeks;
}

/** "3 of 4": weeks met, out of the weeks already decided one way or the other. */
export function tallyWeeks(statuses: readonly OverviewWeekStatus[]) {
	const met = statuses.filter((s) => s === 'done').length;
	return {met, of: met + statuses.filter((s) => s === 'missed').length};
}

/** Why a home did nothing in a week. `other` stays last and needs a note. */
export const WEEK_REASONS = [
	{key: 'illness', label: 'Illness'},
	{key: 'weather', label: 'Weather'},
	{key: 'staffing', label: 'Staffing'},
	{key: 'declined', label: 'Residents declined'},
	{key: 'other', label: 'Other'},
] as const;

export type WeekReason = (typeof WEEK_REASONS)[number]['key'];

export const weekReasonLabel = (key: string) =>
	WEEK_REASONS.find((reason) => reason.key === key)?.label ?? 'Other';

// ---------------------------------------------------------------------------
// Reminders: quiet feed items, never a banner
// ---------------------------------------------------------------------------

/** Nothing is said before Thursday; most of the week is still ahead. */
export const REMIND_FROM_WEEKDAY = 4;

/** A planned day has gone by and nobody has said whether it happened. */
export function needsAnswer(activity: WeekActivity, today: string): boolean {
	return (
		activity.status === 'planned' &&
		activity.activityDate < today &&
		// Past the late-entry limit it can no longer be logged, so stop asking.
		daysBetween(activity.activityDate, today) <= LATE_ENTRY_MAX_DAYS
	);
}

/**
 * When the same evening's question starts, in minutes after midnight in the
 * organization's time zone: 5:00 PM.
 */
export const ASK_TONIGHT_FROM_MINUTE = 17 * 60;

/**
 * An activity planned for today that nobody has confirmed by 5 PM. From
 * midnight on `needsAnswer` asks instead, so the two never ask together.
 */
export const shouldAskTonight = (activity: WeekActivity, today: string, minuteOfDay: number) =>
	activity.status === 'planned' &&
	activity.activityDate === today &&
	minuteOfDay >= ASK_TONIGHT_FROM_MINUTE;

/** "Back from bowling?", or a plain question where that would read oddly. */
export function tonightQuestion(type: string, typeOther: string | null): string {
	const back = ACTIVITY_TYPES.find((item) => item.key === type)?.backFrom;
	return back ? `Back from ${back}?` : `Did this happen today? ${activityLabel(type, typeOther)}`;
}

/** How long after the day itself it was logged. Information, not a penalty. */
export function loggedWhen(daysLater: number): string {
	if (daysLater <= 0) return 'same day';
	return daysLater === 1 ? '1 day later' : `${daysLater} days later`;
}

/**
 * True when the home should be told "No activity logged this week": tracking
 * has started, Thursday or later, nothing done, nothing still planned, and no plan from this week
 * waiting for an answer (that one is already asking).
 */
export function shouldRemindForWeek(
	activities: readonly WeekActivity[],
	today: string
): boolean {
	if (!trackingStarted(today) || weekdayOf(today) < REMIND_FROM_WEEKDAY) return false;
	if (weekStatus(activities, today, today) !== 'not_yet') return false;
	const from = weekStartOf(today);
	return !activities.some((a) => a.activityDate >= from && needsAnswer(a, today));
}

// ---------------------------------------------------------------------------
// Who can see and change what
// ---------------------------------------------------------------------------

export interface ActivityViewer {
	clerkUserId: string;
	/** Lower-cased role: 'admin' | 'supervisor' | 'staff'. */
	role: string;
	locations: readonly string[];
	/**
	 * Holds the `manage_recreation` privilege: may post suggestions and see
	 * every home's weeks. It does NOT widen canSeeHome, which also guards
	 * logging, correcting and explaining; those stay with the person's own homes.
	 */
	managesRecreation?: boolean;
}

export interface ActivityFacts extends WeekActivity {
	location: string;
	/** When it was recorded as done (or created, for a plan). */
	recordedAt: Date;
}

/** Everyone who works at the home sees its activities. Admins see all homes. */
export function canSeeHome(viewer: ActivityViewer, location: string) {
	return viewer.role === 'admin' || viewer.locations.includes(location);
}

const isManager = (viewer: ActivityViewer) =>
	viewer.role === 'admin' || viewer.role === 'supervisor';

/** Posts suggestions, and sees every home on the Recreation page. */
export const canManageRecreation = (viewer: ActivityViewer) =>
	viewer.role === 'admin' || viewer.managesRecreation === true;

export interface ActivityPermissions {
	canEdit: boolean;
	/** Say that a plan happened. */
	canMarkDone: boolean;
	/** Say that a plan did not happen. */
	canMarkNotDone: boolean;
	/** Mark an entry "entered by mistake". */
	canVoid: boolean;
}

/**
 *  - A plan can be changed or answered by anyone at the home. It can only be
 *    marked done once its day has come, and not past the late-entry limit.
 *  - A done activity can be corrected by anyone at the home for 14 days after
 *    it was recorded, then only by supervisors and admins.
 *  - Only supervisors and admins can mark something entered by mistake.
 */
export function activityPermissions(
	viewer: ActivityViewer,
	activity: ActivityFacts,
	today: string,
	now: Date
): ActivityPermissions {
	const none = {canEdit: false, canMarkDone: false, canMarkNotDone: false, canVoid: false};
	if (!canSeeHome(viewer, activity.location)) return none;
	const manager = isManager(viewer);

	if (activity.status === 'planned') {
		return {
			canEdit: true,
			canMarkDone:
				activity.activityDate <= today &&
				daysBetween(activity.activityDate, today) <= LATE_ENTRY_MAX_DAYS,
			canMarkNotDone: true,
			canVoid: manager,
		};
	}
	if (activity.status === 'done') {
		return {
			...none,
			canEdit: manager || isWithinCareLogEditWindow(activity.recordedAt, now),
			canVoid: manager,
		};
	}
	return none;
}

/**
 * Who can say why a week was missed: anyone at the home for 14 days after the
 * week ended, then only supervisors and admins, the same as for an activity.
 */
export function canExplainWeek(
	viewer: ActivityViewer,
	location: string,
	weekStart: string,
	status: OverviewWeekStatus,
	today: string
): boolean {
	if (status !== 'missed' || !canSeeHome(viewer, location)) return false;
	return isManager(viewer) || daysBetween(weekEndOf(weekStart), today) <= LATE_ENTRY_MAX_DAYS;
}

/**
 * Was this resident already living here on that day? Someone who moved in
 * later is not offered, and is not recorded as having stayed behind. No
 * placement date on file means we assume they were here.
 */
export function livedHereOn(placementDate: string | null, day: string) {
	return !placementDate || placementDate.slice(0, 10) <= day;
}

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

export class ActivityValidationError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'ActivityValidationError';
	}
}

export const ACTIVITY_PLACE_MAX = 255;
export const ACTIVITY_OTHER_MAX = 80;
export const ACTIVITY_NOTE_MAX = 2000;
/** How far ahead an activity can be planned. */
export const PLAN_AHEAD_MAX_DAYS = 366;

function text(value: unknown, field: string, max: number): string | null {
	if (value === undefined || value === null) return null;
	if (typeof value !== 'string') throw new ActivityValidationError(`${field} must be text`);
	const trimmed = value.trim();
	if (trimmed.length > max) {
		throw new ActivityValidationError(`${field} must be ${max} characters or fewer`);
	}
	return trimmed || null;
}

export const validateNote = (value: unknown) => text(value, 'Note', ACTIVITY_NOTE_MAX);

export interface ActivityInput {
	activityDate: string;
	type: ActivityType;
	typeOther: string | null;
	place: string;
	note: string | null;
}

/** Which activity it is. Shared by activities and suggestions. */
function validateType(raw: Record<string, unknown>, missing: string) {
	if (!isActivityType(raw.type)) throw new ActivityValidationError(missing);
	const type = raw.type;
	const typeOther = type === 'other' ? text(raw.typeOther, 'Activity', ACTIVITY_OTHER_MAX) : null;
	if (type === 'other' && !typeOther) {
		throw new ActivityValidationError('Say what the activity was');
	}
	const atHome = ACTIVITY_TYPES.find((item) => item.key === type)?.atHome;
	const place = text(raw.place, 'Where', ACTIVITY_PLACE_MAX) ?? (atHome ? AT_HOME_PLACE : null);
	return {type, typeOther, place};
}

/**
 * Normalizes what was typed for a done or planned activity.
 *
 * A done activity is dated today or up to 14 days back; a plan is dated today
 * or later. `keepDate` is the date already on the entry being corrected: it
 * is always accepted, so a supervisor can fix an old entry's place or names.
 */
export function validateActivityInput(
	raw: Record<string, unknown>,
	options: {status: 'planned' | 'done'; today: string; keepDate?: string}
): ActivityInput {
	const {status, today, keepDate} = options;

	const {type, typeOther, place} = validateType(raw, 'Choose what you did');
	if (!place) throw new ActivityValidationError('Say where it was');

	const day = raw.activityDate;
	if (!isCalendarDate(day)) throw new ActivityValidationError('Choose a valid date');
	if (day !== keepDate) {
		const daysBack = daysBetween(day, today);
		if (status === 'done') {
			if (daysBack < 0) {
				throw new ActivityValidationError('This day has not come yet. Plan it instead.');
			}
			if (daysBack > LATE_ENTRY_MAX_DAYS) {
				throw new ActivityValidationError(
					`Activities can only be logged up to ${LATE_ENTRY_MAX_DAYS} days late`
				);
			}
		} else {
			if (daysBack > 0) {
				throw new ActivityValidationError('A plan must be for today or later');
			}
			if (-daysBack > PLAN_AHEAD_MAX_DAYS) {
				throw new ActivityValidationError('That date is too far ahead');
			}
		}
	}

	return {activityDate: day, type, typeOther, place, note: validateNote(raw.note)};
}

export interface WeekReasonInput {
	weekStart: string;
	reason: WeekReason;
	note: string | null;
}

export function validateWeekReason(raw: Record<string, unknown>): WeekReasonInput {
	const {weekStart} = raw;
	if (!isCalendarDate(weekStart) || weekStartOf(weekStart) !== weekStart) {
		throw new ActivityValidationError('Choose a week');
	}
	const reason = WEEK_REASONS.find((item) => item.key === raw.reason)?.key;
	if (!reason) throw new ActivityValidationError('Choose a reason');
	const note = validateNote(raw.note);
	if (reason === 'other' && !note) {
		throw new ActivityValidationError('Say what the reason was');
	}
	return {weekStart, reason, note};
}

/**
 * Who went, checked against the residents who could have. At least one person
 * must have gone, and nobody from outside the home's list is accepted.
 */
export function validateTookPart(raw: unknown, allowedIds: ReadonlySet<string>): Set<string> {
	if (!Array.isArray(raw) || raw.some((id) => typeof id !== 'string')) {
		throw new ActivityValidationError('Choose who went');
	}
	const ids = new Set(raw as string[]);
	if (ids.size === 0) throw new ActivityValidationError('Choose at least one resident who went');
	for (const id of ids) {
		if (!allowedIds.has(id)) {
			throw new ActivityValidationError(
				'Someone on the list was not living at this home that day. Check who went.'
			);
		}
	}
	return ids;
}

// ---------------------------------------------------------------------------
// Suggestions: ideas posted for a week. A home may pick one or ignore them.
//
// A suggestion belongs to a whole week and never to a day: each home chooses
// its own day, and only has to be done by Saturday. It never meets a week,
// so nothing above this line knows that suggestions exist.
// ---------------------------------------------------------------------------

export interface SuggestionFacts {
	/** The Sunday the week starts on. */
	weekStart: string;
	/** Homes it is for; null means every home, including ones added later. */
	locations: readonly string[] | null;
}

export const suggestionReaches = (suggestion: SuggestionFacts, location: string) =>
	suggestion.locations === null || suggestion.locations.includes(location);

/** Suggestions can be posted, changed and removed until their week is over. */
export const suggestionsOpen = (weekStart: string, today: string) => weekEndOf(weekStart) >= today;

export interface SuggestionInput {
	weekStart: string;
	locations: string[] | null;
	type: ActivityType;
	typeOther: string | null;
	place: string | null;
	note: string | null;
}

/**
 * `homes` is every home that can be chosen. Choosing all of them is saved as
 * "every home", so a home that opens later gets the suggestion as well.
 */
export function validateSuggestion(
	raw: Record<string, unknown>,
	options: {today: string; homes: readonly string[]}
): SuggestionInput {
	const {today, homes} = options;
	const {weekStart} = raw;
	if (!isCalendarDate(weekStart) || weekStartOf(weekStart) !== weekStart) {
		throw new ActivityValidationError('Choose a week');
	}
	if (!suggestionsOpen(weekStart, today)) {
		throw new ActivityValidationError('That week is already over');
	}
	if (daysBetween(today, weekStart) > PLAN_AHEAD_MAX_DAYS) {
		throw new ActivityValidationError('That week is too far ahead');
	}

	let locations: string[] | null = null;
	if (raw.locations !== undefined && raw.locations !== null) {
		const chosen = raw.locations;
		if (!Array.isArray(chosen) || chosen.some((home) => !homes.includes(home))) {
			throw new ActivityValidationError('Choose homes from the list');
		}
		if (chosen.length === 0) throw new ActivityValidationError('Choose at least one home');
		if (!homes.every((home) => chosen.includes(home))) {
			locations = homes.filter((home) => chosen.includes(home));
		}
	}

	return {
		weekStart,
		locations,
		...validateType(raw, 'Choose what to suggest'),
		note: validateNote(raw.note),
	};
}

/**
 * Is this activity really that suggestion? The link is only kept while the
 * activity, the home and the week still match; a home that swaps bowling for
 * a movie has done its own thing, and should not be shown as having picked it.
 */
export function matchesSuggestion(
	activity: {location: string; activityDate: string; type: string; typeOther: string | null},
	suggestion: SuggestionFacts & {type: string; typeOther: string | null}
): boolean {
	return (
		suggestionReaches(suggestion, activity.location) &&
		weekStartOf(activity.activityDate) === suggestion.weekStart &&
		activity.type === suggestion.type &&
		activity.typeOther === suggestion.typeOther
	);
}

/**
 * What one home did with a week's suggestions, from that home's activities in
 * the week. What happened outranks what is planned, and a picked suggestion
 * outranks the home's own idea when it did both.
 */
export function homeChoice<T extends {status: ActivityStatus; suggestionId: string | null}>(
	activities: readonly T[]
): {kind: 'picked' | 'own'; activity: T} | null {
	for (const status of ['done', 'planned'] as const) {
		const matching = activities.filter((a) => a.status === status);
		const picked = matching.find((a) => a.suggestionId !== null);
		if (picked) return {kind: 'picked', activity: picked};
		if (matching.length > 0) return {kind: 'own', activity: matching[0]};
	}
	return null;
}
