// db/mutations/home-activities.ts
//
// Write side of the weekly recreation activities. The rules live in
// lib/home-activities.ts; this file loads the facts, checks who lived at the
// home, and writes.
//
// Rows are never deleted. An activity and the list of who went are written
// together or not at all, and every change is guarded on the status the
// caller saw, so two people answering the same plan at once writes one answer.

import {randomUUID} from 'node:crypto';
import {and, between, eq, isNull, sql} from 'drizzle-orm';
import {db} from '../index';
import {
	homeActivities,
	homeActivityResidents,
	homeActivityWeekNotes,
	recreationSuggestions,
} from '../schema';
import {AccessDeniedError, logAudit} from '@/lib/db-helpers';
import {
	ActivityValidationError,
	activityPermissions,
	canExplainWeek,
	canSeeHome,
	livedHereOn,
	matchesSuggestion,
	overviewWeekStatus,
	validateActivityInput,
	validateNote,
	validateTookPart,
	validateWeekReason,
	weekEndOf,
	weekStartOf,
	type ActivityInput,
	type ActivityPermissions,
	type ActivityViewer,
} from '@/lib/home-activities';
import {
	activityFacts,
	getHomeResidents,
	loadActivityViewer,
	loadCountFrom,
	operationalToday,
	type ActivityRow,
} from '../queries/home-activities';
import {resolveStaffName} from './appointments';

export {ActivityValidationError};

/** The activity changed underneath the caller, or is past changing. */
export class ActivityConflictError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'ActivityConflictError';
	}
}

const ALREADY_CHANGED = 'Someone has already updated this activity';

export async function deny(viewer: ActivityViewer, detail: string, location = ''): Promise<never> {
	await logAudit({
		clerkUserId: viewer.clerkUserId,
		event: 'access_denied',
		details: detail,
		deviceId: 'system',
		location,
	});
	throw new AccessDeniedError('Access denied');
}

/**
 * The suggestion a new activity came from, if it really is that suggestion.
 * Anything else (changed on the form, removed meanwhile, meant for other
 * homes) is saved as the home's own idea: the link is a note about where the
 * activity came from, never a reason to refuse it.
 */
async function pickedSuggestion(
	raw: unknown,
	location: string,
	input: ActivityInput
): Promise<string | null> {
	if (typeof raw !== 'string' || !/^[0-9a-f-]{36}$/i.test(raw)) return null;
	const suggestion = await db.query.recreationSuggestions.findFirst({
		where: and(eq(recreationSuggestions.id, raw), isNull(recreationSuggestions.removedAt)),
	});
	return suggestion && matchesSuggestion({...input, location}, suggestion) ? suggestion.id : null;
}

/** Correcting an entry keeps its suggestion only while it is still the same outing. */
const keptSuggestion = (existing: ActivityRow, input: ActivityInput) =>
	matchesSuggestion(
		{...input, location: existing.location},
		{
			type: existing.type,
			typeOther: existing.typeOther,
			weekStart: weekStartOf(existing.activityDate),
			locations: null,
		}
	)
		? existing.suggestionId
		: null;

type PersonRow = {resident_id: string; resident_name: string; took_part: boolean};

/**
 * Everyone who could have gone, marked with whether they did. That is the
 * home's active residents living there that day, plus anyone already on the
 * entry: correcting it must not drop a resident who has since left.
 */
async function peopleFor(
	location: string,
	day: string,
	rawTookPart: unknown,
	activityId?: string
): Promise<PersonRow[]> {
	const names = new Map<string, string>();
	if (activityId) {
		const recorded = await db
			.select()
			.from(homeActivityResidents)
			.where(eq(homeActivityResidents.activityId, activityId));
		for (const p of recorded) names.set(p.residentId, p.residentNameSnapshot);
	}
	for (const r of await getHomeResidents(location)) {
		if (livedHereOn(r.placedOn, day) && !names.has(r.id)) names.set(r.id, r.name);
	}
	const went = validateTookPart(rawTookPart, new Set(names.keys()));
	return [...names].map(([id, name]) => ({
		resident_id: id,
		resident_name: name,
		took_part: went.has(id),
	}));
}

export async function createHomeActivity(
	clerkUserId: string,
	raw: Record<string, unknown>
): Promise<{id: string}> {
	const viewer = await loadActivityViewer(clerkUserId);
	const {location, status} = raw;
	if (typeof location !== 'string' || !location) {
		throw new ActivityValidationError('Choose a home');
	}
	if (!canSeeHome(viewer, location)) {
		return deny(viewer, 'home_activities_cross_location', location);
	}
	if (status !== 'done' && status !== 'planned') {
		throw new ActivityValidationError('Say whether this happened or is planned');
	}

	const today = await operationalToday();
	const input = validateActivityInput(raw, {status, today});
	const id = randomUUID();
	const values = {
		...input,
		id,
		location,
		status,
		suggestionId: await pickedSuggestion(raw.suggestionId, location, input),
		createdBy: clerkUserId,
		createdByNameSnapshot: await resolveStaffName(clerkUserId),
	};

	if (status === 'planned') {
		if ((await getHomeResidents(location)).length === 0) {
			throw new ActivityValidationError('This home has no active residents');
		}
		await db.insert(homeActivities).values(values);
		return {id};
	}

	const people = await peopleFor(location, input.activityDate, raw.tookPart);
	// One request, one transaction: never an activity without its people.
	await db.batch([
		db.insert(homeActivities).values(values),
		db.insert(homeActivityResidents).values(
			people.map((p) => ({
				activityId: id,
				residentId: p.resident_id,
				residentNameSnapshot: p.resident_name,
				tookPart: p.took_part,
			}))
		),
	]);
	return {id};
}

const ACTIONS = {
	edit: 'canEdit',
	done: 'canMarkDone',
	not_done: 'canMarkNotDone',
	void: 'canVoid',
} as const satisfies Record<string, keyof ActivityPermissions>;

const REFUSED: Record<keyof typeof ACTIONS, string> = {
	edit: 'This activity can no longer be changed. Ask a supervisor.',
	done: 'This plan cannot be marked done today. Check its date.',
	not_done: ALREADY_CHANGED,
	void: 'Only a supervisor or admin can mark this as a mistake',
};

/**
 * Changes one activity. `raw.action` is one of:
 *   edit      – correct a plan, or a done activity and who went
 *   done      – the plan happened: final details plus who went
 *   not_done  – the plan did not happen (reason optional)
 *   void      – entered by mistake (supervisors and admins)
 */
export async function changeHomeActivity(
	clerkUserId: string,
	activityId: string,
	raw: Record<string, unknown>
): Promise<{id: string}> {
	const viewer = await loadActivityViewer(clerkUserId);
	const existing = await db.query.homeActivities.findFirst({
		where: eq(homeActivities.id, activityId),
	});
	// Missing and not-visible are both denied, so ids cannot be probed.
	if (!existing || !canSeeHome(viewer, existing.location)) {
		return deny(viewer, `home_activities_not_visible_${activityId}`, existing?.location);
	}

	const action = raw.action;
	if (typeof action !== 'string' || !Object.hasOwn(ACTIONS, action)) {
		throw new ActivityValidationError('Choose what to do with this activity');
	}
	const verb = action as keyof typeof ACTIONS;
	const today = await operationalToday();
	const permissions = activityPermissions(viewer, activityFacts(existing), today, new Date());
	if (!permissions[ACTIONS[verb]]) throw new ActivityConflictError(REFUSED[verb]);

	if (verb === 'not_done' || verb === 'void') {
		const [updated] = await db
			.update(homeActivities)
			.set({
				status: verb,
				statusReason: validateNote(raw.reason),
				statusChangedAt: new Date(),
				statusChangedBy: clerkUserId,
				statusChangedByNameSnapshot: await resolveStaffName(clerkUserId),
			})
			.where(and(eq(homeActivities.id, activityId), eq(homeActivities.status, existing.status)))
			.returning({id: homeActivities.id});
		if (!updated) throw new ActivityConflictError(ALREADY_CHANGED);
		return updated;
	}

	const becomes = verb === 'done' || existing.status === 'done' ? 'done' : 'planned';
	const input = validateActivityInput(raw, {
		status: becomes,
		today,
		keepDate: existing.activityDate,
	});

	if (becomes === 'planned') {
		const [updated] = await db
			.update(homeActivities)
			.set({
				...input,
				suggestionId: keptSuggestion(existing, input),
				updatedAt: new Date(),
				updatedBy: clerkUserId,
			})
			.where(and(eq(homeActivities.id, activityId), eq(homeActivities.status, 'planned')))
			.returning({id: homeActivities.id});
		if (!updated) throw new ActivityConflictError(ALREADY_CHANGED);
		return updated;
	}

	return writeDone(clerkUserId, existing, input, raw.tookPart);
}

/**
 * Saves a done activity and who went in ONE SQL statement (a data-modifying
 * CTE), because `db.batch` cannot make the second write depend on whether the
 * guarded first one matched.
 */
async function writeDone(
	clerkUserId: string,
	existing: ActivityRow,
	input: ActivityInput,
	rawTookPart: unknown
): Promise<{id: string}> {
	const people = await peopleFor(
		existing.location,
		input.activityDate,
		rawTookPart,
		existing.id
	);
	// Answering a plan stamps who answered it. A later correction does not:
	// the 14 days staff have to correct an entry run from when it was recorded.
	const answered =
		existing.status === 'planned'
			? sql`, status_changed_at = now(), status_changed_by = ${clerkUserId},
				status_changed_by_name_snapshot = ${await resolveStaffName(clerkUserId)}`
			: sql``;

	const result = await db.execute(sql`
		with changed as (
			update ${homeActivities}
			set status = 'done',
				activity_date = ${input.activityDate}::date,
				type = ${input.type},
				type_other = ${input.typeOther},
				place = ${input.place},
				note = ${input.note},
				suggestion_id = ${keptSuggestion(existing, input)}::uuid,
				updated_at = now(),
				updated_by = ${clerkUserId}
				${answered}
			where id = ${existing.id}::uuid and status = ${existing.status}
			returning id
		)
		insert into ${homeActivityResidents}
			(activity_id, resident_id, resident_name_snapshot, took_part)
		select changed.id, p.resident_id, p.resident_name, p.took_part
		from changed
		cross join jsonb_to_recordset(${JSON.stringify(people)}::jsonb)
			as p(resident_id uuid, resident_name text, took_part boolean)
		on conflict (activity_id, resident_id) do update set took_part = excluded.took_part
		returning activity_id
	`);
	if (result.rows.length === 0) throw new ActivityConflictError(ALREADY_CHANGED);
	return {id: existing.id};
}

/**
 * Says why a home did nothing in a week that has gone by, or changes what was
 * said. Only a missed week takes a reason: one that was met needs none, and
 * the current one can still be met.
 */
export async function saveWeekReason(
	clerkUserId: string,
	raw: Record<string, unknown>
): Promise<{ok: true}> {
	const viewer = await loadActivityViewer(clerkUserId);
	const {location} = raw;
	if (typeof location !== 'string' || !location) {
		throw new ActivityValidationError('Choose a home');
	}
	if (!canSeeHome(viewer, location)) {
		return deny(viewer, 'home_activities_cross_location', location);
	}
	const input = validateWeekReason(raw);
	const today = await operationalToday();

	const [rows, people, countFrom] = await Promise.all([
		db
			.select()
			.from(homeActivities)
			.where(
				and(
					eq(homeActivities.location, location),
					between(homeActivities.activityDate, input.weekStart, weekEndOf(input.weekStart))
				)
			),
		getHomeResidents(location),
		loadCountFrom(today),
	]);
	const status = overviewWeekStatus(
		rows.map(activityFacts),
		input.weekStart,
		today,
		people.length ? countFrom(location) : null
	);
	if (status !== 'missed') {
		throw new ActivityConflictError('Only a missed week needs a reason');
	}
	if (!canExplainWeek(viewer, location, input.weekStart, status, today)) {
		throw new ActivityConflictError('This week is too long ago to change. Ask a supervisor.');
	}

	const said = {
		reason: input.reason,
		note: input.note,
		recordedBy: clerkUserId,
		recordedByNameSnapshot: await resolveStaffName(clerkUserId),
		recordedAt: new Date(),
	};
	await db
		.insert(homeActivityWeekNotes)
		.values({location, weekStart: input.weekStart, ...said})
		.onConflictDoUpdate({
			target: [homeActivityWeekNotes.location, homeActivityWeekNotes.weekStart],
			set: said,
		});
	// The row keeps only the latest reason, so the trail of changes lives here.
	await logAudit({
		clerkUserId,
		event: 'home_activity_week_reason',
		details: `week=${input.weekStart}, reason=${input.reason}`,
		deviceId: 'system',
		location,
	});
	return {ok: true};
}
