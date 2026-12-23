'use client';

// src/components/care/HomeActivities.tsx
//
// The parts of the weekly recreation activity, shared by the shift calendar,
// the Recreation screen and the resident's history:
//   useActivityData     – loads from /api/care/activities and stays fresh
//   HomeActivityWeek    – "this week: done / planned / not done yet"
//   TonightAnswer       – the two answers to "Back from bowling?", usable anywhere
//                         on the shift screen
//   SuggestionChoices   – ideas posted for a week: Plan this, We did this
//   HomeActivityButtons – Log and Plan, with the form they open
//   HomeActivityList    – a list of activities and what can be done to each
//
// Logging has to be quick: what, where, and today's date and everyone who
// lives at the home already filled in. Every rule about who may change what is
// decided on the server; these components show the buttons it allows.

import React, {useCallback, useEffect, useRef, useState} from 'react';
import {toast} from 'sonner';
import type {
	ActivityCalendar,
	ActivityHome,
	ActivityPerson,
	HomeActivityDto,
	SuggestionDto,
} from '@/db/queries/home-activities';
import {LATE_ENTRY_MAX_DAYS, daysBetween, shiftDate} from '@/lib/care-log-policy';
import {
	ACTIVITY_NOTE_MAX,
	ACTIVITY_OTHER_MAX,
	ACTIVITY_PLACE_MAX,
	ACTIVITY_TYPES,
	ANSWER_ACTIVITY_EVENT,
	AT_HOME_PLACE,
	TRACKING_STARTS_ON,
	HOME_ACTIVITIES_CHANGED_EVENT,
	PLAN_AHEAD_MAX_DAYS,
	livedHereOn,
	loggedWhen,
	suggestionReaches,
	suggestionsOpen,
	trackingStarted,
	weekEndOf,
	type ActivityType,
	type AnswerActivityDetail,
} from '@/lib/home-activities';

export const INPUT =
	'w-full border rounded-md px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-green-600 disabled:bg-gray-100 disabled:text-gray-500';
export const LABEL = 'block text-sm font-medium text-gray-700 mb-1';
export const PRIMARY =
	'px-4 py-2 text-sm font-medium rounded-md bg-green-700 text-white hover:bg-green-800 disabled:opacity-50';
export const SECONDARY =
	'px-4 py-2 text-sm font-medium rounded-md border bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-50';

const chip = (chosen: boolean) =>
	`relative flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm focus-within:ring-2 focus-within:ring-green-600 ${
		chosen
			? 'border-green-700 bg-green-50 font-medium text-green-900'
			: 'text-gray-700 hover:bg-gray-50'
	}`;

export function formatDay(isoDate: string, opts: Intl.DateTimeFormatOptions = {weekday: 'long'}) {
	const [y, m, d] = isoDate.split('-').map(Number);
	return new Date(y, m - 1, d).toLocaleDateString(undefined, opts);
}

export const trackingStartsText = () =>
	`Weekly tracking starts ${formatDay(TRACKING_STARTS_ON, {
		weekday: 'long',
		month: 'long',
		day: 'numeric',
	})}.`;

export async function sendJson(url: string, method: string, body: unknown) {
	const res = await fetch(url, {
		method,
		headers: {'Content-Type': 'application/json'},
		body: JSON.stringify(body),
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
}

// ---------------------------------------------------------------------------

/**
 * Loads `/api/care/activities?<query>` and reloads it when any activity
 * changes. An empty query waits. The last good answer stays up while the next
 * one loads, so check it is the one asked for if that matters.
 */
export function useActivityData<T>(query: string) {
	const [data, setData] = useState<T | null>(null);
	const [failed, setFailed] = useState(false);
	const latest = useRef(0);

	const refresh = useCallback(async () => {
		if (!query) return;
		// Months can be flicked through faster than they load; only the last
		// request asked for may fill the screen.
		const request = ++latest.current;
		try {
			const res = await fetch(`/api/care/activities?${query}`);
			if (!res.ok) throw new Error('Failed to load activities');
			const body: T = await res.json();
			if (request !== latest.current) return;
			setData(body);
			setFailed(false);
		} catch {
			if (request === latest.current) setFailed(true);
		}
	}, [query]);

	useEffect(() => {
		const first = setTimeout(refresh, 0);
		window.addEventListener(HOME_ACTIVITIES_CHANGED_EVENT, refresh);
		window.addEventListener('focus', refresh);
		return () => {
			clearTimeout(first);
			window.removeEventListener(HOME_ACTIVITIES_CHANGED_EVENT, refresh);
			window.removeEventListener('focus', refresh);
		};
	}, [refresh]);

	return {data, failed, refresh};
}

// ---------------------------------------------------------------------------

type FormState = {
	/** The activity being corrected or answered; null for a new one. */
	activity: HomeActivityDto | null;
	action: 'create' | 'edit' | 'done';
	/** What it will be once saved. */
	status: 'planned' | 'done';
	location: string;
	activityDate: string;
	type: ActivityType | '';
	typeOther: string;
	place: string;
	note: string;
	/** Everyone is ticked; this holds only the ones unticked. */
	stayed: ReadonlySet<string>;
	/** The suggestion being picked; null for the home's own idea. */
	suggestion: SuggestionDto | null;
};

const WEEK_STYLES = {
	done: 'text-green-800',
	planned: 'text-gray-900',
	not_yet: 'text-amber-800',
	missed: 'text-amber-800',
} as const;

function weekText({status, label, date}: ActivityHome['week'], today: string) {
	const when = date === today ? 'today' : date ? formatDay(date) : '';
	if (status === 'done') return `Done: ${label}, ${when}`;
	if (status === 'planned') return `Planned: ${label}, ${when}`;
	if (!trackingStarted(today)) return trackingStartsText();
	// Each home picks its own day; the only deadline is the end of the week.
	return today === weekEndOf(today)
		? 'Not done yet. Today is the last day.'
		: 'Not done yet. Any day up to Saturday.';
}

/** This week's standing for each of the caller's homes, and the two buttons. */
export function HomeActivityWeek({
	data,
	failed,
	onRetry,
	selectedDay,
}: {
	data: ActivityCalendar | null;
	failed: boolean;
	onRetry: () => void;
	/** The day picked on the calendar; the form starts on it when it fits. */
	selectedDay: string;
}) {
	if (!data) {
		return failed ? (
			<div className="bg-white rounded-lg shadow-sm border px-4 py-3 text-sm">
				<span className="text-red-700">Recreation activities could not be loaded.</span>{' '}
				<button
					type="button"
					onClick={onRetry}
					className="font-medium text-blue-700 hover:underline">
					Try again
				</button>
			</div>
		) : null;
	}
	if (data.homes.length === 0) return null;
	const allDone = data.homes.every((home) => home.week.status === 'done');
	const choices = <SuggestionChoices data={data} suggestions={data.suggestions} logDay={data.today} />;

	return (
		<section
			aria-labelledby="home-activity-title"
			className="bg-white rounded-lg shadow-sm border px-4 py-3">
			<h3 id="home-activity-title" className="font-semibold text-gray-900">
				This week&apos;s recreation activity
			</h3>
			<ul className="mt-1 space-y-0.5">
				{data.homes.map((home) => (
					<li key={home.location} className="text-sm">
						{data.homes.length > 1 && (
							<span className="text-gray-600">{home.location}: </span>
						)}
						<span
							className={
								home.week.status === 'not_yet' && !trackingStarted(data.today)
									? 'text-gray-600'
									: `font-medium ${WEEK_STYLES[home.week.status]}`
							}>
							{weekText(home.week, data.today)}
						</span>
					</li>
				))}
			</ul>
			{data.suggestions.length > 0 &&
				(allDone ? (
					<details className="mt-3 border-t pt-2 text-sm">
						<summary className="cursor-pointer py-1 text-gray-700">
							Suggested this week ({data.suggestions.length})
						</summary>
						{choices}
					</details>
				) : (
					<div className="mt-3 border-t pt-3">
						<h4 className="text-sm font-semibold text-gray-900">Suggested this week</h4>
						<p className="text-xs text-gray-600">
							Pick one or do something else. You choose the day.
						</p>
						{choices}
					</div>
				))}
			<div className={`mt-3 ${data.suggestions.length > 0 ? 'border-t pt-3' : ''}`}>
				<HomeActivityButtons data={data} day={selectedDay} />
			</div>
			<AnswerOnRequest data={data} />
		</section>
	);
}

/** An existing activity, ready to be corrected or confirmed. */
const formFor = (activity: HomeActivityDto, action: 'edit' | 'done'): FormState => ({
	activity,
	action,
	status: action === 'done' || activity.status === 'done' ? 'done' : 'planned',
	location: activity.location,
	activityDate: activity.activityDate,
	type: activity.type as ActivityType,
	typeOther: activity.typeOther ?? '',
	place: activity.place,
	note: activity.note ?? '',
	stayed: new Set(activity.stayedBehind.map((p) => p.id)),
	suggestion: null,
});

/**
 * "Log who went" and "It didn't happen" for one of today's plans. The forms
 * need the home's residents, which only the calendar's data has, so this asks
 * the card above the calendar to open them (AnswerOnRequest).
 */
export function TonightAnswer({id}: {id: string}) {
	const ask = (action: AnswerActivityDetail['action']) => {
		// The listener cancels the event to say it has it. Nobody listening
		// means the calendar has not loaded, which a silent button would hide.
		const unheard = window.dispatchEvent(
			new CustomEvent<AnswerActivityDetail>(ANSWER_ACTIVITY_EVENT, {
				detail: {id, action},
				cancelable: true,
			})
		);
		if (unheard) toast.error('The calendar has not loaded yet. Try again in a moment.');
	};
	return (
		<span className="mt-1.5 flex flex-wrap gap-2">
			<button type="button" onClick={() => ask('done')} className={SMALL}>
				Log who went
			</button>
			<button
				type="button"
				onClick={() => ask('not_done')}
				className="min-h-[36px] px-3 py-1.5 text-sm font-medium rounded-md border bg-white text-gray-700 hover:bg-gray-50">
				It didn&apos;t happen
			</button>
		</span>
	);
}

/** Opens the form TonightAnswer asked for, wherever on the screen it was. */
function AnswerOnRequest({data}: {data: ActivityCalendar}) {
	const [answering, setAnswering] = useState<{
		activity: HomeActivityDto;
		action: AnswerActivityDetail['action'];
	} | null>(null);

	useEffect(() => {
		const answer = (event: Event) => {
			event.preventDefault();
			const {id, action} = (event as CustomEvent<AnswerActivityDetail>).detail;
			const activity = data.activities.find((a) => a.id === id);
			// Answered on another device since this screen last loaded.
			if (!activity || (action === 'done' ? !activity.canMarkDone : !activity.canMarkNotDone)) {
				toast.info('Someone has already updated this activity');
				window.dispatchEvent(new Event(HOME_ACTIVITIES_CHANGED_EVENT));
				return;
			}
			setAnswering({activity, action});
		};
		window.addEventListener(ANSWER_ACTIVITY_EVENT, answer);
		return () => window.removeEventListener(ANSWER_ACTIVITY_EVENT, answer);
	}, [data]);

	if (!answering) return null;
	const close = () => setAnswering(null);
	return answering.action === 'done' ? (
		<ActivityDialog initial={formFor(answering.activity, 'done')} data={data} onClose={close} />
	) : (
		<CloseDialog activity={answering.activity} action="not_done" onClose={close} />
	);
}

/** Log and Plan, and the form they open. */
export function HomeActivityButtons({
	data,
	day,
	location,
	logOnly,
}: {
	data: ActivityCalendar;
	/** The form starts on this day when it fits, otherwise on today. */
	day: string;
	/** The home to start on; otherwise asked when there is more than one. */
	location?: string;
	logOnly?: boolean;
}) {
	const [form, setForm] = useState<FormState | null>(null);

	const open = (status: 'planned' | 'done') => {
		const daysBack = daysBetween(day, data.today);
		const fits =
			status === 'done' ? daysBack >= 0 && daysBack <= LATE_ENTRY_MAX_DAYS : daysBack <= 0;
		setForm({
			activity: null,
			action: 'create',
			status,
			location: location ?? (data.homes.length === 1 ? data.homes[0].location : ''),
			activityDate: fits ? day : data.today,
			type: '',
			typeOther: '',
			place: '',
			note: '',
			stayed: new Set(),
			suggestion: null,
		});
	};

	return (
		<>
			<div className="flex flex-wrap gap-2">
				<button type="button" onClick={() => open('done')} className={PRIMARY}>
					Log activity
				</button>
				{!logOnly && (
					<button type="button" onClick={() => open('planned')} className={SECONDARY}>
						Plan ahead
					</button>
				)}
			</div>
			{form && <ActivityDialog initial={form} data={data} onClose={() => setForm(null)} />}
		</>
	);
}

// ---------------------------------------------------------------------------

/** "planned for Thursday", "done on Tuesday": where a picked activity stands. */
export function activityStanding(a: HomeActivityDto) {
	const day = formatDay(a.activityDate);
	if (a.status === 'done') return `done on ${day}`;
	return a.needsAnswer ? `was planned for ${day}` : `planned for ${day}`;
}

/**
 * Ideas for a week, each with what this person's homes did about it and the
 * two ways to take it up. A home that has picked one is no longer offered it.
 */
export function SuggestionChoices({
	data,
	suggestions,
	logDay,
	nameHomes = data.homes.length > 1,
	actions,
}: {
	data: ActivityCalendar;
	suggestions: SuggestionDto[];
	/** The day "We did this" starts on; null when the week cannot be logged. */
	logDay: string | null;
	/** Say which home it is about, where more than one is in view. */
	nameHomes?: boolean;
	/** More to offer on each, for whoever posts them. */
	actions?: (suggestion: SuggestionDto) => React.ReactNode;
}) {
	const [form, setForm] = useState<FormState | null>(null);

	const open = (suggestion: SuggestionDto, status: 'planned' | 'done', homes: ActivityHome[]) => {
		const days = daysLeft(suggestion.weekStart, data.today);
		setForm({
			activity: null,
			action: 'create',
			status,
			location: homes.length === 1 ? homes[0].location : '',
			// Never guess the day of a plan: it is the one thing being asked.
			activityDate:
				status === 'done' ? (logDay ?? data.today) : days.length === 1 ? days[0] : '',
			type: suggestion.type as ActivityType,
			typeOther: suggestion.typeOther ?? '',
			place: suggestion.place ?? '',
			// Cost and opening hours help a plan; they are not a record of the day.
			note: status === 'planned' ? (suggestion.note ?? '') : '',
			stayed: new Set(),
			suggestion,
		});
	};

	return (
		<>
			<ul className="mt-2 space-y-3" aria-label="Suggested activities">
				{suggestions.map((s) => {
					const homes = data.homes.filter((home) => suggestionReaches(s, home.location));
					const picks = data.activities.filter(
						(a) =>
							a.suggestionId === s.id &&
							(a.status === 'planned' || a.status === 'done') &&
							homes.some((home) => home.location === a.location)
					);
					const waiting = homesToPick(data, s);
					const canPlan = waiting.length > 0 && suggestionsOpen(s.weekStart, data.today);
					const canLog = waiting.length > 0 && logDay !== null;
					return (
						<li key={s.id} className="flex gap-2">
							<span aria-hidden="true">{s.icon}</span>
							<div className="min-w-0 flex-1">
								<p className="text-sm font-medium text-gray-900 break-words">
									{s.label}
									{s.place && ` · ${s.place}`}
								</p>
								{s.note && <p className="text-xs text-gray-600 break-words">{s.note}</p>}
								{picks.map((a) => (
									<p key={a.id} className="text-xs font-medium text-green-800">
										{nameHomes ? `${a.location}: ` : 'Picked, '}
										{activityStanding(a)}
									</p>
								))}
								{(canPlan || canLog) && (
									<div className="mt-1.5 flex flex-wrap items-center gap-2">
										{nameHomes && waiting.length === 1 && (
											<span className="text-xs text-gray-700">{waiting[0].location}:</span>
										)}
										{canPlan && (
											<button
												type="button"
												aria-label={`Plan this: ${s.label}`}
												onClick={() => open(s, 'planned', waiting)}
												className={SMALL}>
												Plan this
											</button>
										)}
										{canLog && (
											<button
												type="button"
												aria-label={`We did this: ${s.label}`}
												onClick={() => open(s, 'done', waiting)}
												className={SMALL}>
												We did this
											</button>
										)}
									</div>
								)}
								{actions?.(s)}
							</div>
						</li>
					);
				})}
			</ul>
			{form && <ActivityDialog initial={form} data={data} onClose={() => setForm(null)} />}
		</>
	);
}

const SMALL =
	'min-h-[36px] px-3 py-1.5 text-sm font-medium rounded-md border border-green-700 bg-white text-green-800 hover:bg-green-50';

/** The caller's homes it is meant for that have not picked it yet. */
const homesToPick = (data: ActivityCalendar, suggestion: SuggestionDto) =>
	data.homes.filter(
		({location}) =>
			suggestionReaches(suggestion, location) &&
			!data.activities.some(
				(a) =>
					a.suggestionId === suggestion.id &&
					a.location === location &&
					(a.status === 'planned' || a.status === 'done')
			)
	);

/** Every day of the week that can still be planned, through its Saturday. */
function daysLeft(weekStart: string, today: string): string[] {
	const days: string[] = [];
	for (let i = 0; i < 7; i++) {
		const day = shiftDate(weekStart, i);
		if (day >= today) days.push(day);
	}
	return days;
}

/** Activities, with whatever this person may do to each. */
export function HomeActivityList({
	data,
	activities,
	showDay,
}: {
	data: ActivityCalendar | null;
	activities: HomeActivityDto[];
	/** Say which day each was on, and how soon after it was logged. */
	showDay?: boolean;
}) {
	const [form, setForm] = useState<FormState | null>(null);
	const [closing, setClosing] = useState<{
		activity: HomeActivityDto;
		action: 'not_done' | 'void';
	} | null>(null);
	if (!data || activities.length === 0) return null;

	const open = (activity: HomeActivityDto, action: 'edit' | 'done') =>
		setForm(formFor(activity, action));

	const names = (people: ActivityPerson[]) => people.map((p) => p.name).join(', ');
	const link = 'text-xs font-medium text-blue-700 hover:underline py-1';

	return (
		<>
			<ul className="mt-2 space-y-2" aria-label="Recreation activities">
				{activities.map((a) => (
					<li key={a.id} className="flex gap-2">
						<span
							aria-hidden="true"
							className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full border-2 ${
								a.status === 'done'
									? 'border-green-700 bg-green-700'
									: a.status === 'planned'
										? 'border-green-700 bg-white'
										: 'border-gray-400 bg-white'
							}`}></span>
						<div className="min-w-0">
							<p className="text-sm font-medium text-gray-900 break-words">
								{showDay &&
									`${formatDay(a.activityDate, {weekday: 'short', month: 'short', day: 'numeric'})}: `}
								{a.label} · {a.place}
							</p>
							<p className="text-xs text-gray-600 break-words">
								{a.status === 'done'
									? `Went: ${names(a.tookPart)}`
									: a.status === 'not_done'
										? `Did not happen${a.statusReason ? `: ${a.statusReason}` : ''}`
										: a.needsAnswer
											? 'Planned. Did this happen?'
											: 'Planned'}
								{data.homes.length > 1 && ` · ${a.location}`}
							</p>
							{a.stayedBehind.length > 0 && (
								<p className="text-xs text-gray-600 break-words">
									Did not go: {names(a.stayedBehind)}
								</p>
							)}
							{a.note && <p className="text-xs text-gray-600 break-words">{a.note}</p>}
							<p className="text-xs text-gray-500">
								{a.status === 'planned' ? 'Planned' : 'Logged'} by {a.recordedByName}
								{showDay && a.loggedDaysLater !== null && `, ${loggedWhen(a.loggedDaysLater)}`}
							</p>
							<div className="flex flex-wrap gap-x-4">
								{a.canMarkDone && (
									<button type="button" className={link} onClick={() => open(a, 'done')}>
										It happened
									</button>
								)}
								{a.canMarkNotDone && (
									<button
										type="button"
										className={link}
										onClick={() => setClosing({activity: a, action: 'not_done'})}>
										Didn&apos;t happen
									</button>
								)}
								{a.canEdit && (
									<button type="button" className={link} onClick={() => open(a, 'edit')}>
										Edit
									</button>
								)}
								{a.canVoid && (
									<button
										type="button"
										className={link}
										onClick={() => setClosing({activity: a, action: 'void'})}>
										Entered by mistake
									</button>
								)}
							</div>
						</div>
					</li>
				))}
			</ul>
			{form && <ActivityDialog initial={form} data={data} onClose={() => setForm(null)} />}
			{closing && <CloseDialog {...closing} onClose={() => setClosing(null)} />}
		</>
	);
}

// ---------------------------------------------------------------------------

export function Dialog({
	titleId,
	onClose,
	onSubmit,
	children,
}: {
	titleId: string;
	onClose: () => void;
	onSubmit: (e: React.FormEvent) => void;
	children: React.ReactNode;
}) {
	return (
		<div
			className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 overflow-y-auto"
			role="dialog"
			aria-modal="true"
			aria-labelledby={titleId}
			onKeyDown={(e) => {
				if (e.key === 'Escape') onClose();
			}}>
			<form
				onSubmit={onSubmit}
				className="bg-white rounded-lg shadow-xl w-full max-w-lg my-4 sm:my-8 p-5 space-y-4">
				{children}
			</form>
		</div>
	);
}

/** Log, plan, correct, or confirm an activity: one form for all four. */
function ActivityDialog({
	initial,
	data,
	onClose,
}: {
	initial: FormState;
	data: ActivityCalendar;
	onClose: () => void;
}) {
	const [form, setForm] = useState(initial);
	const [saving, setSaving] = useState(false);
	const patch = (changes: Partial<FormState>) =>
		setForm((current) => ({...current, ...changes}));
	const {activity, action} = form;
	const done = form.status === 'done';
	const {today} = data;
	// Planning a suggestion asks only what it leaves open: the day, and the
	// place when none was suggested.
	const {suggestion} = form;
	const picking = suggestion !== null && !done;
	const homes = suggestion ? homesToPick(data, suggestion) : data.homes;

	// Who could have gone: people living at the home that day, plus anyone
	// already on the entry who has since moved out.
	const people: ActivityPerson[] = (
		data.homes.find((home) => home.location === form.location)?.residents ?? []
	).filter((r) => livedHereOn(r.placedOn, form.activityDate));
	for (const p of activity ? [...activity.tookPart, ...activity.stayedBehind] : []) {
		if (!people.some((known) => known.id === p.id)) people.push(p);
	}
	const went = people.filter((p) => !form.stayed.has(p.id));

	const sameDay = data.activities.filter(
		(a) =>
			a.id !== activity?.id &&
			a.status !== 'not_done' &&
			a.location === form.location &&
			a.activityDate === form.activityDate
	);

	// An older entry keeps its own date while its other details are corrected.
	const earliest = done ? shiftDate(today, -LATE_ENTRY_MAX_DAYS) : today;
	const minDate = activity && activity.activityDate < earliest ? activity.activityDate : earliest;

	const chooseType = (type: ActivityType) => {
		const atHome = ACTIVITY_TYPES.find((t) => t.key === type)?.atHome;
		// Fill in "At home", and clear it again if they change their mind, but
		// never touch a place somebody typed.
		let place = form.place;
		if (atHome && !place.trim()) place = AT_HOME_PLACE;
		if (!atHome && place === AT_HOME_PLACE) place = '';
		patch({type, place});
	};

	const toggle = (id: string) => {
		const stayed = new Set(form.stayed);
		if (!stayed.delete(id)) stayed.add(id);
		patch({stayed});
	};

	async function submit(e: React.FormEvent) {
		e.preventDefault();
		if (!form.type) {
			toast.error('Choose what the activity is');
			return;
		}
		if (!form.activityDate) {
			toast.error('Choose a day');
			return;
		}
		if (done && went.length === 0) {
			toast.error('Choose at least one resident who went');
			return;
		}
		setSaving(true);
		try {
			const fields = {
				activityDate: form.activityDate,
				type: form.type,
				typeOther: form.typeOther,
				place: form.place,
				note: form.note,
				...(done && {tookPart: went.map((p) => p.id)}),
			};
			if (activity) {
				await sendJson(`/api/care/activities/${activity.id}`, 'PATCH', {...fields, action});
			} else {
				await sendJson('/api/care/activities', 'POST', {
					...fields,
					status: form.status,
					location: form.location,
					suggestionId: suggestion?.id,
				});
			}
			toast.success(
				action === 'edit' ? 'Changes saved' : done ? 'Activity logged' : 'Activity planned'
			);
			window.dispatchEvent(new Event(HOME_ACTIVITIES_CHANGED_EVENT));
			onClose();
		} catch (error) {
			toast.error(error instanceof Error ? error.message : 'Could not save the activity');
			setSaving(false);
		}
	}

	const title =
		action === 'edit'
			? 'Edit activity'
			: action === 'done'
				? 'Confirm what happened'
				: done
					? 'Log an activity'
					: suggestion
						? `Plan: ${suggestion.label}`
						: 'Plan an activity';

	return (
		<Dialog titleId="activity-form-title" onClose={onClose} onSubmit={submit}>
			<h3 id="activity-form-title" className="text-lg font-semibold text-gray-900">
				{title}
			</h3>

			{/* An activity for another home is a different activity. */}
			{!activity && homes.length === 1 && data.homes.length > 1 && (
				<p className="text-sm text-gray-700">
					Home: <span className="font-medium text-gray-900">{form.location}</span>
				</p>
			)}
			{!activity && homes.length > 1 && (
				<div>
					<label htmlFor="activity-home" className={LABEL}>
						Home
					</label>
					<select
						id="activity-home"
						className={INPUT}
						value={form.location}
						required
						onChange={(e) => patch({location: e.target.value, stayed: new Set()})}>
						<option value="" disabled>
							Choose a home
						</option>
						{homes.map((home) => (
							<option key={home.location} value={home.location}>
								{home.location}
							</option>
						))}
					</select>
				</div>
			)}

			{picking && (
				<fieldset>
					<legend className={LABEL}>Which day? Any day up to Saturday.</legend>
					<div className="flex flex-wrap gap-2">
						{daysLeft(suggestion.weekStart, today).map((day) => (
							<label key={day} className={chip(form.activityDate === day)}>
								<input
									type="radio"
									name="activity-day"
									className="sr-only"
									checked={form.activityDate === day}
									onChange={() => patch({activityDate: day})}
								/>
								{day === today
									? 'Today'
									: formatDay(day, {weekday: 'short', month: 'short', day: 'numeric'})}
							</label>
						))}
					</div>
				</fieldset>
			)}

			{!picking && (
			<fieldset>
				<legend className={LABEL}>
					{done ? 'What did you do?' : 'What are you planning?'}
				</legend>
				<div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
					{ACTIVITY_TYPES.map((type) => (
						<label
							key={type.key}
							className={chip(form.type === type.key)}>
							<input
								type="radio"
								name="activity-type"
								className="sr-only"
								checked={form.type === type.key}
								onChange={() => chooseType(type.key)}
							/>
							<span aria-hidden="true">{type.icon}</span>
							{type.label}
						</label>
					))}
				</div>
			</fieldset>
			)}

			{!picking && form.type === 'other' && (
				<div>
					<label htmlFor="activity-other" className={LABEL}>
						What was it?
					</label>
					<input
						id="activity-other"
						className={INPUT}
						value={form.typeOther}
						maxLength={ACTIVITY_OTHER_MAX}
						required
						autoFocus
						onChange={(e) => patch({typeOther: e.target.value})}
					/>
				</div>
			)}

			{picking && suggestion.place ? (
				<p className="text-sm text-gray-700">
					Where: <span className="font-medium text-gray-900">{suggestion.place}</span>
				</p>
			) : (
			<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
				<div>
					<label htmlFor="activity-place" className={LABEL}>
						Where?
					</label>
					<input
						id="activity-place"
						className={INPUT}
						value={form.place}
						maxLength={ACTIVITY_PLACE_MAX}
						required
						placeholder="Name of the place"
						onChange={(e) => patch({place: e.target.value})}
					/>
				</div>
				{!picking && (
				<div>
					<label htmlFor="activity-date" className={LABEL}>
						Date
					</label>
					<input
						id="activity-date"
						type="date"
						className={INPUT}
						value={form.activityDate}
						min={minDate}
						max={done ? today : shiftDate(today, PLAN_AHEAD_MAX_DAYS)}
						required
						onChange={(e) => patch({activityDate: e.target.value})}
					/>
				</div>
				)}
			</div>
			)}

			{sameDay.length > 0 && (
				<p className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900">
					Already on this day: {sameDay.map((a) => `${a.label} at ${a.place}`).join(', ')}.
					{done &&
						sameDay.some((a) => a.status === 'planned') &&
						' If this is the one that was planned, close this and choose “It happened” on the calendar.'}
				</p>
			)}

			{done && form.location && (
				<fieldset>
					<legend className={LABEL}>Who went? Untick anyone who did not go.</legend>
					{people.length === 0 ? (
						<p className="text-sm text-gray-600">Nobody was living at this home on that day.</p>
					) : (
						<div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
							{people.map((p) => (
								<label
									key={p.id}
									className="flex min-h-[40px] cursor-pointer items-center gap-2.5 text-sm text-gray-900">
									<input
										type="checkbox"
										className="h-5 w-5 shrink-0 accent-green-700"
										checked={!form.stayed.has(p.id)}
										onChange={() => toggle(p.id)}
									/>
									{p.name}
								</label>
							))}
						</div>
					)}
				</fieldset>
			)}

			{!picking && (
			<div>
				<label htmlFor="activity-note" className={LABEL}>
					Note <span className="font-normal text-gray-500">(optional)</span>
				</label>
				<textarea
					id="activity-note"
					className={INPUT}
					rows={2}
					maxLength={ACTIVITY_NOTE_MAX}
					value={form.note}
					onChange={(e) => patch({note: e.target.value})}
				/>
			</div>
			)}

			<div className="flex justify-end gap-2">
				<button type="button" onClick={onClose} disabled={saving} className={SECONDARY}>
					Close
				</button>
				<button type="submit" disabled={saving} className={PRIMARY}>
					{saving
						? 'Saving...'
						: action === 'edit'
							? 'Save changes'
							: done
								? 'Log activity'
								: 'Save plan'}
				</button>
			</div>
		</Dialog>
	);
}

/** "It didn't happen" and "entered by mistake": an optional reason, then done. */
function CloseDialog({
	activity,
	action,
	onClose,
}: {
	activity: HomeActivityDto;
	action: 'not_done' | 'void';
	onClose: () => void;
}) {
	const [reason, setReason] = useState('');
	const [saving, setSaving] = useState(false);
	const mistake = action === 'void';

	async function submit(e: React.FormEvent) {
		e.preventDefault();
		setSaving(true);
		try {
			await sendJson(`/api/care/activities/${activity.id}`, 'PATCH', {action, reason});
			toast.success(mistake ? 'Marked as entered by mistake' : 'Marked as not done');
			window.dispatchEvent(new Event(HOME_ACTIVITIES_CHANGED_EVENT));
			onClose();
		} catch (error) {
			toast.error(error instanceof Error ? error.message : 'Could not save');
			setSaving(false);
		}
	}

	return (
		<Dialog titleId="activity-close-title" onClose={onClose} onSubmit={submit}>
			<h3 id="activity-close-title" className="text-lg font-semibold text-gray-900">
				{mistake ? 'Entered by mistake?' : 'It didn’t happen?'}
			</h3>
			<p className="text-sm text-gray-700">
				{activity.label} at {activity.place},{' '}
				{formatDay(activity.activityDate, {weekday: 'long', month: 'long', day: 'numeric'})}.
				It will come off the calendar
				{mistake ? ' and will not count for the week' : ''}. This cannot be undone here.
			</p>
			<div>
				<label htmlFor="activity-reason" className={LABEL}>
					Reason <span className="font-normal text-gray-500">(optional)</span>
				</label>
				<input
					id="activity-reason"
					className={INPUT}
					value={reason}
					maxLength={ACTIVITY_NOTE_MAX}
					autoFocus
					placeholder={mistake ? '' : 'e.g. Bad weather'}
					onChange={(e) => setReason(e.target.value)}
				/>
			</div>
			<div className="flex justify-end gap-2">
				<button type="button" onClick={onClose} disabled={saving} className={SECONDARY}>
					Close
				</button>
				<button type="submit" disabled={saving} className={PRIMARY}>
					{saving ? 'Saving...' : mistake ? 'Mark as mistake' : 'Mark as not done'}
				</button>
			</div>
		</Dialog>
	);
}
