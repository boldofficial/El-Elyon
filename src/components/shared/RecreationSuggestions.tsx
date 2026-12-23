'use client';

// src/components/shared/RecreationSuggestions.tsx
//
// Suggested activities on the Recreation screen:
//   SuggestionForm   – post up to three ideas for a week, or change one
//   WeekSuggestions  – one week's ideas, and what each home did about them
//
// A suggestion belongs to a week and never names a day; each home picks its
// own. Who may post is decided on the server, which sends `suggestionHomes`
// only to people who can.

import React, {useState} from 'react';
import {toast} from 'sonner';
import type {ActivityOverview, SuggestionDto} from '@/db/queries/home-activities';
import {LATE_ENTRY_MAX_DAYS, daysBetween, shiftDate} from '@/lib/care-log-policy';
import {
	ACTIVITY_NOTE_MAX,
	ACTIVITY_OTHER_MAX,
	ACTIVITY_PLACE_MAX,
	ACTIVITY_TYPES,
	HOME_ACTIVITIES_CHANGED_EVENT,
	homeChoice,
	loggedWhen,
	suggestionsOpen,
	weekEndOf,
	weekStartOf,
} from '@/lib/home-activities';
import {
	Dialog,
	INPUT,
	LABEL,
	PRIMARY,
	SECONDARY,
	SuggestionChoices,
	activityStanding,
	formatDay,
	sendJson,
} from '../care/HomeActivities';

const SHORT: Intl.DateTimeFormatOptions = {month: 'short', day: 'numeric'};
export const weekLabel = (start: string) =>
	`${formatDay(start, SHORT)} – ${formatDay(weekEndOf(start), SHORT)}`;

const ROOM_FOR = 3;
/** How many weeks ahead the form offers; the calendar can open any later one. */
const WEEKS_OFFERED = 8;

type Draft = {
	key: number;
	type: string;
	typeOther: string;
	place: string;
	note: string;
	/** Everyone is ticked; this holds only the homes unticked. */
	leftOut: ReadonlySet<string>;
};

const blank = (key: number): Draft => ({
	key,
	type: '',
	typeOther: '',
	place: '',
	note: '',
	leftOut: new Set(),
});

export function SuggestionForm({
	weekStart,
	editing,
	homes,
	today,
	onClose,
}: {
	weekStart: string;
	/** The suggestion being changed; null to post new ones. */
	editing: SuggestionDto | null;
	/** Every home it can go to. */
	homes: string[];
	today: string;
	onClose: () => void;
}) {
	const [week, setWeek] = useState(weekStart);
	const [saving, setSaving] = useState(false);
	const [drafts, setDrafts] = useState<Draft[]>(() => [
		editing
			? {
					key: 0,
					type: editing.type,
					typeOther: editing.typeOther ?? '',
					place: editing.place ?? '',
					note: editing.note ?? '',
					leftOut: new Set(
						editing.locations ? homes.filter((h) => !editing.locations?.includes(h)) : []
					),
				}
			: blank(0),
	]);

	const thisWeek = weekStartOf(today);
	const weeks = Array.from({length: WEEKS_OFFERED + 1}, (_, i) => shiftDate(thisWeek, i * 7));
	if (!weeks.includes(week)) weeks.push(week);

	const patch = (key: number, changes: Partial<Draft>) =>
		setDrafts((current) => current.map((d) => (d.key === key ? {...d, ...changes} : d)));

	async function submit(e: React.FormEvent) {
		e.preventDefault();
		if (drafts.some((d) => homes.every((home) => d.leftOut.has(home)))) {
			toast.error('Choose at least one home');
			return;
		}
		const suggestions = drafts.map(({type, typeOther, place, note, leftOut}) => ({
			type,
			typeOther,
			place,
			note,
			locations: leftOut.size ? homes.filter((home) => !leftOut.has(home)) : null,
		}));
		setSaving(true);
		try {
			if (editing) {
				await sendJson(`/api/care/activities/suggestions/${editing.id}`, 'PATCH', {
					action: 'edit',
					...suggestions[0],
				});
			} else {
				await sendJson('/api/care/activities/suggestions', 'POST', {
					weekStart: week,
					suggestions,
				});
			}
			toast.success(
				editing
					? 'Suggestion changed'
					: suggestions.length === 1
						? 'Suggestion posted'
						: 'Suggestions posted'
			);
			window.dispatchEvent(new Event(HOME_ACTIVITIES_CHANGED_EVENT));
			onClose();
		} catch (error) {
			toast.error(error instanceof Error ? error.message : 'Could not save the suggestion');
			setSaving(false);
		}
	}

	return (
		<Dialog titleId="suggestion-form-title" onClose={onClose} onSubmit={submit}>
			<div>
				<h3 id="suggestion-form-title" className="text-lg font-semibold text-gray-900">
					{editing ? 'Change suggestion' : 'Suggest activities'}
				</h3>
				<p className="text-sm text-gray-600">
					{editing
						? `For ${weekLabel(week)}. Homes that already picked it keep their plan as it was.`
						: 'Homes can pick one or do something else, on the day that suits them.'}
				</p>
			</div>

			{!editing && (
				<div>
					<label htmlFor="suggestion-week" className={LABEL}>
						Week
					</label>
					<select
						id="suggestion-week"
						className={INPUT}
						value={week}
						onChange={(e) => setWeek(e.target.value)}>
						{weeks.map((start) => (
							<option key={start} value={start}>
								{weekLabel(start)}
								{start === thisWeek
									? ' (this week)'
									: start === shiftDate(thisWeek, 7)
										? ' (next week)'
										: ''}
							</option>
						))}
					</select>
				</div>
			)}

			{drafts.map((draft, index) => (
				<DraftFields
					key={draft.key}
					draft={draft}
					number={drafts.length > 1 ? index + 1 : null}
					homes={homes}
					onChange={(changes) => patch(draft.key, changes)}
					onRemove={() => setDrafts((all) => all.filter((d) => d.key !== draft.key))}
				/>
			))}

			{!editing && drafts.length < ROOM_FOR && (
				<button
					type="button"
					onClick={() =>
						setDrafts((all) => [...all, blank(Math.max(...all.map((d) => d.key)) + 1)])
					}
					className="py-1 text-sm font-medium text-blue-700 hover:underline">
					+ Add another
				</button>
			)}

			<div className="flex justify-end gap-2">
				<button type="button" onClick={onClose} disabled={saving} className={SECONDARY}>
					Close
				</button>
				<button type="submit" disabled={saving} className={PRIMARY}>
					{saving ? 'Saving...' : editing ? 'Save changes' : 'Post'}
				</button>
			</div>
		</Dialog>
	);
}

function DraftFields({
	draft,
	number,
	homes,
	onChange,
	onRemove,
}: {
	draft: Draft;
	/** Null when it is the only one on the form. */
	number: number | null;
	homes: string[];
	onChange: (changes: Partial<Draft>) => void;
	onRemove: () => void;
}) {
	const id = `suggestion-${draft.key}`;
	const optional = <span className="font-normal text-gray-500">(optional)</span>;
	const going = homes.length - draft.leftOut.size;

	const toggle = (home: string) => {
		const leftOut = new Set(draft.leftOut);
		if (!leftOut.delete(home)) leftOut.add(home);
		onChange({leftOut});
	};

	return (
		<fieldset className={`space-y-3 ${number ? 'border-t pt-3' : ''}`}>
			<legend className="sr-only">Suggestion {number ?? ''}</legend>
			{number && (
				<div className="flex items-center justify-between">
					<p className="text-sm font-semibold text-gray-900" aria-hidden="true">
						Suggestion {number}
					</p>
					<button
						type="button"
						onClick={onRemove}
						aria-label={`Take suggestion ${number} off this form`}
						className="py-1 text-xs font-medium text-blue-700 hover:underline">
						Take off
					</button>
				</div>
			)}
			<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
				<div>
					<label htmlFor={`${id}-type`} className={LABEL}>
						What?
					</label>
					<select
						id={`${id}-type`}
						className={INPUT}
						value={draft.type}
						required
						onChange={(e) => onChange({type: e.target.value})}>
						<option value="" disabled>
							Choose an activity
						</option>
						{ACTIVITY_TYPES.map((type) => (
							<option key={type.key} value={type.key}>
								{type.icon} {type.label}
							</option>
						))}
					</select>
				</div>
				<div>
					<label htmlFor={`${id}-place`} className={LABEL}>
						Where? {optional}
					</label>
					<input
						id={`${id}-place`}
						className={INPUT}
						value={draft.place}
						maxLength={ACTIVITY_PLACE_MAX}
						placeholder="Homes can choose their own"
						onChange={(e) => onChange({place: e.target.value})}
					/>
				</div>
			</div>
			{draft.type === 'other' && (
				<div>
					<label htmlFor={`${id}-other`} className={LABEL}>
						What is it?
					</label>
					<input
						id={`${id}-other`}
						className={INPUT}
						value={draft.typeOther}
						maxLength={ACTIVITY_OTHER_MAX}
						required
						onChange={(e) => onChange({typeOther: e.target.value})}
					/>
				</div>
			)}
			<div>
				<label htmlFor={`${id}-note`} className={LABEL}>
					Note {optional}
				</label>
				<input
					id={`${id}-note`}
					className={INPUT}
					value={draft.note}
					maxLength={ACTIVITY_NOTE_MAX}
					placeholder="Cost, opening hours, what to bring"
					onChange={(e) => onChange({note: e.target.value})}
				/>
			</div>
			<details className="text-sm" open={draft.leftOut.size > 0 || undefined}>
				<summary className="cursor-pointer py-1 text-gray-700">
					For: {going === homes.length ? 'every home' : `${going} of ${homes.length} homes`}
				</summary>
				<div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
					{homes.map((home) => (
						<label
							key={home}
							className="flex min-h-[40px] cursor-pointer items-center gap-2.5 text-gray-900">
							<input
								type="checkbox"
								className="h-5 w-5 shrink-0 accent-green-700"
								checked={!draft.leftOut.has(home)}
								onChange={() => toggle(home)}
							/>
							{home}
						</label>
					))}
				</div>
			</details>
		</fieldset>
	);
}

/** One week's suggestions, and what every home on screen did that week. */
export function WeekSuggestions({
	data,
	weekStart,
	suggestions,
	onSuggest,
	onEdit,
}: {
	data: ActivityOverview;
	weekStart: string;
	suggestions: SuggestionDto[];
	/** Missing when this person cannot post for this week. */
	onSuggest?: () => void;
	onEdit: (suggestion: SuggestionDto) => void;
}) {
	const end = weekEndOf(weekStart);
	const lastDay = end < data.today ? end : data.today;
	const canLog =
		weekStart <= data.today && daysBetween(lastDay, data.today) <= LATE_ENTRY_MAX_DAYS;
	const homes = data.suggestionHomes.length
		? data.suggestionHomes
		: data.homes.map((home) => home.location);

	async function remove(suggestion: SuggestionDto) {
		if (
			!window.confirm(
				`Remove "${suggestion.label}"? Homes that already picked it keep their plan.`
			)
		) {
			return;
		}
		try {
			await sendJson(`/api/care/activities/suggestions/${suggestion.id}`, 'PATCH', {
				action: 'remove',
			});
			toast.success('Suggestion removed');
			window.dispatchEvent(new Event(HOME_ACTIVITIES_CHANGED_EVENT));
		} catch (error) {
			toast.error(error instanceof Error ? error.message : 'Could not remove the suggestion');
		}
	}

	const link = 'py-1 text-xs font-medium text-blue-700 hover:underline';

	return (
		<section
			aria-labelledby="week-suggestions-title"
			className="rounded-lg border bg-white p-4 shadow-sm">
			<div className="flex flex-wrap items-start justify-between gap-2">
				<h3 id="week-suggestions-title" className="font-semibold text-gray-900">
					Suggested for {weekLabel(weekStart)}
				</h3>
				{onSuggest && (
					<button type="button" onClick={onSuggest} className={SECONDARY}>
						Suggest more
					</button>
				)}
			</div>
			<div className="mt-1 grid gap-x-8 gap-y-4 md:grid-cols-2">
				{suggestions.length === 0 ? (
					<p className="mt-2 text-sm text-gray-600">Nothing is suggested for this week.</p>
				) : (
					<SuggestionChoices
						data={data}
						suggestions={suggestions}
						logDay={canLog ? lastDay : null}
						nameHomes={homes.length > 1}
						actions={(s) => (
							<>
								{s.locations && (
									<p className="text-xs text-gray-600">For {s.locations.join(', ')}</p>
								)}
								{s.canChange && (
									<div className="flex gap-x-4">
										<button
											type="button"
											className={link}
											aria-label={`Edit suggestion: ${s.label}`}
											onClick={() => onEdit(s)}>
											Edit
										</button>
										<button
											type="button"
											className={link}
											aria-label={`Remove suggestion: ${s.label}`}
											onClick={() => remove(s)}>
											Remove
										</button>
									</div>
								)}
							</>
						)}
					/>
				)}
				<div>
					<h4 className="mt-2 text-sm font-semibold text-gray-900">What each home chose</h4>
					<ul className="mt-1 divide-y text-sm">
						{homes.map((home) => {
							const choice = homeChoice(
								data.activities.filter(
									(a) =>
										a.location === home &&
										a.activityDate >= weekStart &&
										a.activityDate <= end
								)
							);
							return (
								<li key={home} className="py-1.5">
									<span className="font-medium text-gray-900">{home}: </span>
									<span className="text-gray-700">
										{choice
											? `${choice.kind === 'picked' ? 'picked' : 'own idea,'} ${choice.activity.label}, ${activityStanding(choice.activity)}${
													choice.activity.loggedDaysLater === null
														? ''
														: `, logged ${loggedWhen(choice.activity.loggedDaysLater)}`
												}`
											: suggestionsOpen(weekStart, data.today)
												? 'nothing yet'
												: 'nothing recorded'}
									</span>
								</li>
							);
						})}
					</ul>
				</div>
			</div>
		</section>
	);
}
