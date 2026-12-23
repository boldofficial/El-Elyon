// db/queries/home-activities.ts
//
// Read side of the weekly recreation activities. Every entry point takes the
// caller's Clerk id and only ever returns homes that person works at (admins:
// all homes; holders of Manage Recreation: all homes, on the week-by-week
// overview only, and read-only outside their own). Who may do what, and whether a week is met, is decided by the
// pure rules in lib/home-activities.ts; this file loads the facts.

import {and, asc, between, desc, eq, inArray, isNull, ne, or, type SQL} from 'drizzle-orm';
import {db} from '../index';
import {
	homeActivities,
	homeActivityResidents,
	homeActivityWeekNotes,
	locations,
	recreationSuggestions,
	residents,
} from '../schema';
import {computeOperationalDate, computeOperationalMinute} from '@/lib/operational-time';
import {isActiveResident} from '@/lib/resident-status';
import {LATE_ENTRY_MAX_DAYS, daysBetween, shiftDate} from '@/lib/care-log-policy';
import {monthRange} from '@/lib/appointments';
import {
	ACTIVITY_TYPES,
	ASK_TONIGHT_FROM_MINUTE,
	ActivityValidationError,
	activityLabel,
	activityPermissions,
	canExplainWeek,
	canManageRecreation,
	canSeeHome,
	needsAnswer,
	overviewWeekStatus,
	shouldAskTonight,
	shouldRemindForWeek,
	suggestionReaches,
	suggestionsOpen,
	tonightQuestion,
	weekEndOf,
	weekReasonLabel,
	weekStartOf,
	weekStatus,
	weeksOfMonth,
	type ActivityFacts,
	type ActivityPermissions,
	type ActivityStatus,
	type ActivityViewer,
	type OverviewWeekStatus,
	type WeekStatus,
} from '@/lib/home-activities';
import {loadAppointmentViewer, loadVisibleResident, operationalToday} from './appointments';
import {hasAdminPrivilege} from './admin-privileges';
import {getOperationalTimeZone} from './care';

export {operationalToday};

export type ActivityRow = typeof homeActivities.$inferSelect;
export type ActivityPerson = {id: string; name: string};

export type HomeActivityDto = ActivityPermissions & {
	id: string;
	location: string;
	activityDate: string;
	type: string;
	typeOther: string | null;
	label: string;
	icon: string;
	place: string;
	note: string | null;
	status: ActivityStatus;
	/** Why a plan did not happen, when somebody said. */
	statusReason: string | null;
	/** Empty for a plan: nobody has gone yet. */
	tookPart: ActivityPerson[];
	stayedBehind: ActivityPerson[];
	recordedByName: string;
	/** Planned for a day that has passed, and nobody has said what happened. */
	needsAnswer: boolean;
	/** The suggestion this home picked, or null when it was the home's own idea. */
	suggestionId: string | null;
	/** Days between the activity and its being logged; null until it is done. */
	loggedDaysLater: number | null;
};

/** An idea posted for a week. It names no day: each home picks its own. */
export type SuggestionDto = {
	id: string;
	/** The Sunday its week starts on. */
	weekStart: string;
	type: string;
	typeOther: string | null;
	label: string;
	icon: string;
	place: string | null;
	note: string | null;
	/** Homes it is for; null is every home. Never names homes the caller cannot see. */
	locations: string[] | null;
	postedByName: string;
	canChange: boolean;
};

export type HomeResident = ActivityPerson & {
	/** "YYYY-MM-DD", or null when no placement date is on file. */
	placedOn: string | null;
};

/** One home, its residents for the form, and where it stands this week. */
export type ActivityHome = {
	location: string;
	residents: HomeResident[];
	week: {
		status: WeekStatus;
		/** The activity that met the week, or the next one planned. */
		label: string | null;
		date: string | null;
	};
};

/** Same people, same scope as appointments: anyone who works in care. */
export const loadActivityViewer: (clerkUserId: string) => Promise<ActivityViewer> =
	loadAppointmentViewer;

/**
 * The same person, plus whether they manage recreation for every home. Only
 * the overview and the suggestion writes ask; logging and correcting use
 * loadActivityViewer, so this privilege cannot reach them by accident.
 */
export async function loadRecreationViewer(clerkUserId: string): Promise<ActivityViewer> {
	const [viewer, managesRecreation] = await Promise.all([
		loadActivityViewer(clerkUserId),
		hasAdminPrivilege(clerkUserId, 'manage_recreation'),
	]);
	return {...viewer, managesRecreation};
}

/** Whose rows to READ: every home for whoever manages recreation. */
const readScope = (viewer: ActivityViewer): ActivityViewer =>
	canManageRecreation(viewer) ? {...viewer, role: 'admin'} : viewer;

export function activityFacts(row: ActivityRow): ActivityFacts {
	return {
		location: row.location,
		activityDate: row.activityDate,
		status: row.status as ActivityStatus,
		recordedAt: row.statusChangedAt ?? row.createdAt,
	};
}

const activityIcon = (type: string) =>
	ACTIVITY_TYPES.find((t) => t.key === type)?.icon ?? '⭐';

function toDto(
	row: ActivityRow,
	people: Array<typeof homeActivityResidents.$inferSelect>,
	viewer: ActivityViewer,
	today: string,
	timeZone: string
): HomeActivityDto {
	const facts = activityFacts(row);
	const named = (tookPart: boolean) =>
		people
			.filter((p) => p.tookPart === tookPart)
			.map((p) => ({id: p.residentId, name: p.residentNameSnapshot}))
			.sort((a, b) => a.name.localeCompare(b.name));
	return {
		id: row.id,
		location: row.location,
		activityDate: row.activityDate,
		type: row.type,
		typeOther: row.typeOther,
		label: activityLabel(row.type, row.typeOther),
		icon: activityIcon(row.type),
		place: row.place,
		note: row.note,
		status: facts.status,
		statusReason: row.statusReason,
		tookPart: named(true),
		stayedBehind: named(false),
		recordedByName: row.statusChangedByNameSnapshot ?? row.createdByNameSnapshot,
		needsAnswer: needsAnswer(facts, today),
		suggestionId: row.suggestionId,
		loggedDaysLater:
			facts.status === 'done'
				? daysBetween(row.activityDate, computeOperationalDate(facts.recordedAt, timeZone))
				: null,
		...activityPermissions(viewer, facts, today, new Date()),
	};
}

/**
 * SQL location gate: admins see every home, everyone else only their own.
 * Returns null when the caller has no homes at all.
 */
function homesCondition(
	viewer: ActivityViewer,
	column:
		| typeof homeActivities.location
		| typeof homeActivityWeekNotes.location
		| typeof residents.location
): SQL | undefined | null {
	if (viewer.role === 'admin') return undefined;
	if (viewer.locations.length === 0) return null;
	return inArray(column, [...viewer.locations]);
}

/**
 * The caller's homes and who lives in them. Only homes with at least one
 * active resident: an empty home has nobody to take out, so it is neither
 * offered on the form nor reminded.
 */
async function loadHomes(viewer: ActivityViewer): Promise<Map<string, HomeResident[]>> {
	const homes = new Map<string, HomeResident[]>();
	const scope = homesCondition(viewer, residents.location);
	if (scope === null) return homes;
	const rows = await db
		.select({
			id: residents.id,
			name: residents.name,
			location: residents.location,
			status: residents.status,
			placementDate: residents.placementDate,
		})
		.from(residents)
		.where(scope)
		.orderBy(asc(residents.location), asc(residents.name));
	for (const row of rows) {
		if (!isActiveResident(row) || !row.location) continue;
		const list = homes.get(row.location) ?? [];
		list.push({
			id: row.id,
			name: row.name,
			// Saved as UTC midnight from a date input, so the UTC day is the day.
			placedOn: row.placementDate?.toISOString().slice(0, 10) ?? null,
		});
		homes.set(row.location, list);
	}
	return homes;
}

function summarizeWeek(rows: ActivityRow[], today: string): ActivityHome['week'] {
	const status = weekStatus(rows.map(activityFacts), today, today);
	const from = weekStartOf(today);
	const to = weekEndOf(today);
	// Rows arrive oldest first: the first done one met the week, and the first
	// plan still ahead is the next thing happening.
	const match = rows.find(
		(row) =>
			row.activityDate >= from &&
			row.activityDate <= to &&
			row.status === status &&
			(status === 'done' || row.activityDate >= today)
	);
	return {
		status,
		label: match ? activityLabel(match.type, match.typeOther) : null,
		date: match?.activityDate ?? null,
	};
}

export type ActivityCalendar = {
	today: string;
	homes: ActivityHome[];
	activities: HomeActivityDto[];
	/** Ideas posted for the week or weeks shown, oldest first. */
	suggestions: SuggestionDto[];
};

/** Planned and done activities for one calendar month, for the shift calendar. */
export async function getActivityCalendar(
	clerkUserId: string,
	month: string
): Promise<ActivityCalendar> {
	const viewer = await loadActivityViewer(clerkUserId);
	const today = await operationalToday();
	const [calendar, suggestions] = await Promise.all([
		loadMonth(viewer, viewer, month, today, ['planned', 'done']),
		// The card above the calendar is always about this week.
		loadSuggestions(viewer, [weekStartOf(today)], today),
	]);
	return {...calendar, suggestions};
}

/** Suggestions for these weeks that reach a home the caller can see. */
async function loadSuggestions(
	viewer: ActivityViewer,
	weekStarts: string[],
	today: string
): Promise<SuggestionDto[]> {
	const everyHome = canManageRecreation(viewer);
	const rows = await db
		.select()
		.from(recreationSuggestions)
		.where(
			and(
				inArray(recreationSuggestions.weekStart, weekStarts),
				isNull(recreationSuggestions.removedAt)
			)
		)
		.orderBy(asc(recreationSuggestions.weekStart), asc(recreationSuggestions.createdAt));
	return rows
		.filter((row) => everyHome || viewer.locations.some((home) => suggestionReaches(row, home)))
		.map((row) => ({
			id: row.id,
			weekStart: row.weekStart,
			type: row.type,
			typeOther: row.typeOther,
			label: activityLabel(row.type, row.typeOther),
			icon: activityIcon(row.type),
			place: row.place,
			note: row.note,
			locations: everyHome
				? row.locations
				: (row.locations?.filter((home) => viewer.locations.includes(home)) ?? null),
			postedByName: row.createdByNameSnapshot,
			canChange: everyHome && suggestionsOpen(row.weekStart, today),
		}));
}

/** Every home somebody lives in: the ones a suggestion can be posted to. */
export async function getHomesForSuggestions(): Promise<string[]> {
	const homes = await loadHomes({clerkUserId: '', role: 'admin', locations: []});
	return [...homes.keys()];
}

/**
 * One month of activities (including the days it borrows from its neighbours
 * to make whole weeks), plus this week's standing for each home. The current
 * week is always loaded, so the standing is right on any month.
 *
 * `reader` decides which homes' rows are loaded; `viewer` decides what may be
 * done to each. They differ only for somebody who manages recreation.
 */
async function loadMonth(
	viewer: ActivityViewer,
	reader: ActivityViewer,
	month: string,
	today: string,
	statuses: ActivityStatus[]
): Promise<Omit<ActivityCalendar, 'suggestions'>> {
	const range = monthRange(month);
	if (!range) throw new ActivityValidationError('Month must be in YYYY-MM form');
	const scope = homesCondition(reader, homeActivities.location);
	if (scope === null) return {today, homes: [], activities: []};

	const [homes, timeZone, rows] = await Promise.all([
		loadHomes(reader),
		getOperationalTimeZone(),
		db
			.select()
			.from(homeActivities)
			.where(
				and(
					scope,
					inArray(homeActivities.status, statuses),
					or(
						between(
							homeActivities.activityDate,
							weekStartOf(range.from),
							weekEndOf(range.to)
						),
						between(homeActivities.activityDate, weekStartOf(today), weekEndOf(today))
					)
				)
			)
			.orderBy(asc(homeActivities.activityDate), asc(homeActivities.createdAt)),
	]);

	const people = rows.length
		? await db
				.select()
				.from(homeActivityResidents)
				.where(
					inArray(
						homeActivityResidents.activityId,
						rows.map((row) => row.id)
					)
				)
		: [];

	return {
		today,
		homes: [...homes].map(([location, homeResidents]) => ({
			location,
			residents: homeResidents,
			week: summarizeWeek(
				rows.filter((row) => row.location === location),
				today
			),
		})),
		activities: rows.map((row) =>
			toDto(
				row,
				people.filter((p) => p.activityId === row.id),
				viewer,
				today,
				timeZone
			)
		),
	};
}

// ---------------------------------------------------------------------------
// Week by week, for supervisors, admins and the monthly record
// ---------------------------------------------------------------------------

export type OverviewWeek = {
	/** The Sunday it starts on, and the Saturday it ends on. */
	start: string;
	end: string;
	status: OverviewWeekStatus;
	/** Why it was missed, when somebody said. Only on a missed week. */
	reason: {key: string; label: string; note: string | null; recordedByName: string} | null;
	canExplain: boolean;
};

export type ActivityOverview = ActivityCalendar & {
	month: string;
	/** Homes a suggestion can be posted to. Empty when the caller may not post. */
	suggestionHomes: string[];
	rows: Array<{location: string; weeks: OverviewWeek[]}>;
};

/**
 * The day each home started being expected to do this. Nobody is marked as
 * having missed weeks from before the feature was in use, so counting starts
 * on the day the first activity anywhere was entered, or the day the home was
 * added if that is later. Entered by mistake does not count as a start.
 */
export async function loadCountFrom(today: string): Promise<(location: string) => string> {
	const [timeZone, [first], homes] = await Promise.all([
		getOperationalTimeZone(),
		db
			.select({createdAt: homeActivities.createdAt})
			.from(homeActivities)
			.where(ne(homeActivities.status, 'void'))
			.orderBy(asc(homeActivities.createdAt))
			.limit(1),
		db.select({name: locations.name, createdAt: locations.createdAt}).from(locations),
	]);
	const firstUse = first ? computeOperationalDate(first.createdAt, timeZone) : today;
	const added = new Map(
		homes.map((h) => [h.name, h.createdAt ? computeOperationalDate(h.createdAt, timeZone) : ''])
	);
	return (location) => {
		const addedOn = added.get(location) ?? '';
		return addedOn > firstUse ? addedOn : firstUse;
	};
}

/**
 * Every home the caller can see against every week that touches the month,
 * with the activities behind each one. A home whose residents have all left
 * still shows in months it has records for, but is not expected to do more.
 */
export async function getActivityOverview(
	clerkUserId: string,
	month: string
): Promise<ActivityOverview> {
	const viewer = await loadRecreationViewer(clerkUserId);
	const reader = readScope(viewer);
	const today = await operationalToday();
	const calendar = await loadMonth(viewer, reader, month, today, ['planned', 'done', 'not_done']);
	const scope = homesCondition(reader, homeActivityWeekNotes.location);
	if (scope === null) {
		return {...calendar, month, suggestions: [], suggestionHomes: [], rows: []};
	}

	const starts = weeksOfMonth(month);
	const lastDay = weekEndOf(starts[starts.length - 1]);
	const [countFrom, suggestions, notes] = await Promise.all([
		loadCountFrom(today),
		loadSuggestions(viewer, starts, today),
		db
			.select()
			.from(homeActivityWeekNotes)
			.where(and(scope, inArray(homeActivityWeekNotes.weekStart, starts))),
	]);

	const occupied = new Set(calendar.homes.map((home) => home.location));
	const names = new Set([
		...occupied,
		...calendar.activities
			.filter((a) => a.activityDate >= starts[0] && a.activityDate <= lastDay)
			.map((a) => a.location),
	]);

	return {
		...calendar,
		// Fills the log form's list of homes, so only homes they may log for.
		homes: calendar.homes.filter((home) => canSeeHome(viewer, home.location)),
		month,
		suggestions,
		suggestionHomes: canManageRecreation(viewer) ? [...occupied].sort() : [],
		rows: [...names].sort().map((location) => {
			const activities = calendar.activities.filter((a) => a.location === location);
			const from = occupied.has(location) ? countFrom(location) : null;
			return {
				location,
				weeks: starts.map((start) => {
					const status = overviewWeekStatus(activities, start, today, from);
					const note =
						status === 'missed'
							? notes.find((n) => n.location === location && n.weekStart === start)
							: undefined;
					return {
						start,
						end: weekEndOf(start),
						status,
						reason: note
							? {
									key: note.reason,
									label: weekReasonLabel(note.reason),
									note: note.note,
									recordedByName: note.recordedByNameSnapshot,
								}
							: null,
						canExplain: canExplainWeek(viewer, location, start, status, today),
					};
				}),
			};
		}),
	};
}

// ---------------------------------------------------------------------------
// One resident's history
// ---------------------------------------------------------------------------

export type ResidentRecreation = {
	today: string;
	residentName: string;
	/** Done activities at the resident's home, newest first. */
	entries: Array<{
		id: string;
		activityDate: string;
		label: string;
		icon: string;
		place: string;
		location: string;
		tookPart: boolean;
	}>;
};

/**
 * Every activity this resident could have gone to, and whether they did. The
 * activity's note is left out: it is about the whole outing and may name
 * other residents, who do not belong on this person's record.
 */
export async function getResidentRecreation(
	clerkUserId: string,
	residentId: string
): Promise<ResidentRecreation> {
	const viewer = await loadActivityViewer(clerkUserId);
	const resident = await loadVisibleResident(viewer, residentId);
	const rows = await db
		.select({activity: homeActivities, tookPart: homeActivityResidents.tookPart})
		.from(homeActivityResidents)
		.innerJoin(homeActivities, eq(homeActivityResidents.activityId, homeActivities.id))
		.where(
			and(eq(homeActivityResidents.residentId, residentId), eq(homeActivities.status, 'done'))
		)
		.orderBy(desc(homeActivities.activityDate), desc(homeActivities.createdAt));
	return {
		today: await operationalToday(),
		residentName: resident.name,
		entries: rows.map(({activity: a, tookPart}) => ({
			id: a.id,
			activityDate: a.activityDate,
			label: activityLabel(a.type, a.typeOther),
			icon: activityIcon(a.type),
			place: a.place,
			location: a.location,
			tookPart,
		})),
	};
}

/** Active residents of one home, for checking who went. */
export async function getHomeResidents(location: string): Promise<HomeResident[]> {
	const homes = await loadHomes({clerkUserId: '', role: 'staff', locations: [location]});
	return homes.get(location) ?? [];
}

/** Planned for today, and nobody has said what happened by 5 PM. */
export type TonightActivity = {
	id: string;
	location: string;
	/** "Back from bowling?" */
	question: string;
	place: string;
};

export type ActivityAlerts = {
	/** Today's plans to confirm this evening. */
	activitiesToConfirmTonight: TonightActivity[];
	/**
	 * Milliseconds until today's plans start being asked about, so a screen
	 * left open knows when to look again. Null when there is nothing to wait for.
	 */
	askTonightInMs: number | null;
	/** Homes with nothing done or planned this week, from Thursday on. */
	homesWithoutActivity: string[];
	/** Plans whose day has passed with no answer, oldest first. */
	activitiesNeedingAnswer: Array<{
		id: string;
		location: string;
		activityDate: string;
		label: string;
		place: string;
	}>;
};

/** Today and the time of day on the organization's clock, from one instant. */
async function operationalNow() {
	const timeZone = await getOperationalTimeZone();
	const now = new Date();
	return {
		today: computeOperationalDate(now, timeZone),
		minute: computeOperationalMinute(now, timeZone),
	};
}

const toTonight = (row: ActivityRow): TonightActivity => ({
	id: row.id,
	location: row.location,
	question: tonightQuestion(row.type, row.typeOther),
	place: row.place,
});

/**
 * The same evening question for one home, asked once more at clock-out. A
 * home the caller does not work at simply has nothing to ask.
 */
export async function getActivitiesToConfirmTonight(
	clerkUserId: string,
	location: string
): Promise<TonightActivity[]> {
	const viewer = await loadActivityViewer(clerkUserId);
	if (!canSeeHome(viewer, location)) return [];
	const {today, minute} = await operationalNow();
	if (minute < ASK_TONIGHT_FROM_MINUTE) return [];
	const rows = await db
		.select()
		.from(homeActivities)
		.where(
			and(
				eq(homeActivities.location, location),
				eq(homeActivities.activityDate, today),
				eq(homeActivities.status, 'planned')
			)
		)
		.orderBy(asc(homeActivities.createdAt));
	return rows.map(toTonight);
}

/** Quiet feed items for the shift dashboard. Never a banner. */
export async function getActivityAlertsForUser(clerkUserId: string): Promise<ActivityAlerts> {
	const viewer = await loadActivityViewer(clerkUserId);
	const scope = homesCondition(viewer, homeActivities.location);
	if (scope === null) {
		return {
			activitiesToConfirmTonight: [],
			askTonightInMs: null,
			homesWithoutActivity: [],
			activitiesNeedingAnswer: [],
		};
	}
	const {today, minute} = await operationalNow();

	const [homes, rows] = await Promise.all([
		loadHomes(viewer),
		db
			.select()
			.from(homeActivities)
			.where(
				and(
					scope,
					inArray(homeActivities.status, ['planned', 'done']),
					between(
						homeActivities.activityDate,
						shiftDate(today, -LATE_ENTRY_MAX_DAYS),
						weekEndOf(today)
					)
				)
			)
			.orderBy(asc(homeActivities.activityDate)),
	]);

	const waiting =
		minute < ASK_TONIGHT_FROM_MINUTE &&
		rows.some(
			(row) =>
				homes.has(row.location) && row.status === 'planned' && row.activityDate === today
		);

	return {
		activitiesToConfirmTonight: rows
			.filter(
				(row) =>
					homes.has(row.location) && shouldAskTonight(activityFacts(row), today, minute)
			)
			.map(toTonight),
		askTonightInMs: waiting ? (ASK_TONIGHT_FROM_MINUTE - minute) * 60_000 : null,
		homesWithoutActivity: [...homes.keys()].filter((location) =>
			shouldRemindForWeek(
				rows.filter((row) => row.location === location).map(activityFacts),
				today
			)
		),
		activitiesNeedingAnswer: rows
			.filter((row) => homes.has(row.location) && needsAnswer(activityFacts(row), today))
			.map((row) => ({
				id: row.id,
				location: row.location,
				activityDate: row.activityDate,
				label: activityLabel(row.type, row.typeOther),
				place: row.place,
			})),
	};
}
