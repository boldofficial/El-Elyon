'use client';

// src/components/shared/RecreationWorkspace.tsx
//
// The Recreation screen, shared by the care portal (staff, supervisors) and
// the admin portal: every home against every week of a month, so it is plain
// which homes did their weekly activity. Picking a week shows what was done
// and by whom, takes a reason for a missed week, and lets a late activity be
// logged. Each home's month prints as a record. The first row holds the ideas
// suggested for each week (RecreationSuggestions.tsx).
//
// Which homes appear and who may do what is decided on the server
// (db/queries|mutations/home-activities.ts).

import React, {useState} from 'react';
import {toast} from 'sonner';
import type {ActivityOverview, OverviewWeek, SuggestionDto} from '@/db/queries/home-activities';
import {LATE_ENTRY_MAX_DAYS, daysBetween} from '@/lib/care-log-policy';
import {
	ACTIVITY_NOTE_MAX,
	HOME_ACTIVITIES_CHANGED_EVENT,
	TRACKING_STARTS_ON,
	WEEK_REASONS,
	suggestionsOpen,
	tallyWeeks,
	weekStartOf,
	type OverviewWeekStatus,
} from '@/lib/home-activities';
import {shiftMonth} from '@/lib/task-calendar';
import {
	HomeActivityButtons,
	HomeActivityList,
	INPUT,
	LABEL,
	PRIMARY,
	SECONDARY,
	formatDay,
	sendJson,
	trackingStartsText,
	useActivityData,
} from '../care/HomeActivities';
import {SuggestionForm, WeekSuggestions, weekLabel} from './RecreationSuggestions';
import {WEEK_STATUS_LABELS, printRecreationReport} from './printRecreationReport';

const STATUS_STYLES: Record<OverviewWeekStatus, {cell: string; mark: string}> = {
	done: {cell: 'bg-green-50 border-green-300 text-green-900', mark: '✓'},
	planned: {cell: 'bg-white border-green-300 text-gray-900', mark: '○'},
	not_yet: {cell: 'bg-amber-50 border-amber-300 text-amber-900', mark: '…'},
	missed: {cell: 'bg-red-50 border-red-300 text-red-900', mark: '✕'},
	ahead: {cell: 'bg-white border-gray-200 text-gray-500', mark: ''},
	not_counted: {cell: 'bg-gray-50 border-gray-200 text-gray-500', mark: ''},
};

const localMonth = () => {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

const moveMonth = (key: string, by: number) => {
	const [year, month] = key.split('-').map(Number);
	const next = shiftMonth({year, month}, by);
	return `${next.year}-${String(next.month).padStart(2, '0')}`;
};

export default function RecreationWorkspace() {
	const [month, setMonth] = useState(localMonth);
	/** A null location is the row of suggestions. */
	const [picked, setPicked] = useState<{location: string | null; start: string} | null>(null);
	const [suggesting, setSuggesting] = useState<{
		weekStart: string;
		editing: SuggestionDto | null;
	} | null>(null);
	const {data, failed, refresh} = useActivityData<ActivityOverview>(`overview=${month}`);
	// While another month loads, the old one's grid must not sit under its name.
	const shown = data?.month === month ? data : null;

	const goTo = (next: string) => {
		setMonth(next);
		setPicked(null);
	};

	const pickedWeek =
		picked &&
		shown?.rows
			.find((row) => row.location === picked.location)
			?.weeks.find((week) => week.start === picked.start);

	const canSuggest = !!shown && shown.suggestionHomes.length > 0;
	const suggestedFor = (start: string) =>
		shown?.suggestions.filter((s) => s.weekStart === start) ?? [];
	/** The first week on screen still without ideas, or else this week. */
	const nextToFill = () =>
		shown?.rows[0]?.weeks.find(
			(week) => suggestionsOpen(week.start, shown.today) && suggestedFor(week.start).length === 0
		)?.start ?? weekStartOf(shown!.today);

	async function print(location: string) {
		if (!shown) return;
		const row = shown.rows.find((r) => r.location === location);
		if (!row) return;
		try {
			const started = await printRecreationReport({
				location,
				month,
				printedOn: shown.today,
				weeks: row.weeks,
				activities: shown.activities.filter((a) => a.location === location),
			});
			if (!started) toast.error('Another print is already in progress');
		} catch {
			toast.error('Could not prepare the printout. Please try again.');
		}
	}

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h2 className="text-2xl font-bold text-gray-900">Recreation</h2>
					<p className="text-sm text-gray-600">
						Every home does at least one activity a week. Each home picks its own day, up to
						Saturday.
					</p>
				</div>
				<div className="flex flex-wrap gap-2">
					{canSuggest && (
						<button
							type="button"
							onClick={() => setSuggesting({weekStart: nextToFill(), editing: null})}
							className={SECONDARY}>
							Suggest activities
						</button>
					)}
					{shown && shown.homes.length > 0 && (
						<HomeActivityButtons data={shown} day={shown.today} />
					)}
				</div>
			</div>

			<div className="flex items-center gap-2">
				<button
					type="button"
					aria-label="Previous month"
					onClick={() => goTo(moveMonth(month, -1))}
					className="w-9 h-9 rounded-md border bg-white text-gray-700 hover:bg-gray-50">
					‹
				</button>
				<p className="min-w-[9.5rem] text-center font-semibold text-gray-900" aria-live="polite">
					{formatDay(`${month}-01`, {month: 'long', year: 'numeric'})}
				</p>
				<button
					type="button"
					aria-label="Next month"
					onClick={() => goTo(moveMonth(month, 1))}
					className="w-9 h-9 rounded-md border bg-white text-gray-700 hover:bg-gray-50">
					›
				</button>
				{month !== localMonth() && (
					<button
						type="button"
						onClick={() => goTo(localMonth())}
						className="ml-1 px-3 py-1.5 text-sm rounded-md border bg-white text-gray-700 hover:bg-gray-50">
						This month
					</button>
				)}
			</div>

			{failed && (
				<p className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
					{shown
						? 'Could not refresh just now. Showing the last activities loaded.'
						: 'Recreation activities could not be loaded.'}{' '}
					<button type="button" onClick={refresh} className="font-medium underline">
						Try again
					</button>
				</p>
			)}

			{shown?.rows.some((row) => row.weeks[0].start < TRACKING_STARTS_ON) && (
				<p className="text-sm text-gray-600">
					{trackingStartsText()} Earlier weeks are not counted, but activities can still be
					logged.
				</p>
			)}

			{!shown ? (
				!failed && <p className="text-sm text-gray-500">Loading activities...</p>
			) : shown.rows.length === 0 ? (
				<p className="rounded-lg border bg-white p-6 text-center text-sm text-gray-600">
					No homes to show for this month.
				</p>
			) : (
				/* `relative` keeps the hidden header text inside the scroll box; without it the
				   page itself grows as wide as the table and forms open off-screen on phones. */
				<div className="relative overflow-x-auto rounded-lg border bg-white shadow-sm">
					<table className="w-full text-sm">
						<thead>
							<tr className="border-b bg-gray-50 text-left text-xs text-gray-600">
								<th scope="col" className="sticky left-0 z-10 bg-gray-50 px-3 py-2 font-medium">
									Home
								</th>
								{shown.rows[0].weeks.map((week) => (
									<th
										key={week.start}
										scope="col"
										className="px-1.5 py-2 font-medium whitespace-nowrap">
										{weekLabel(week.start)}
									</th>
								))}
								<th scope="col" className="px-3 py-2 font-medium whitespace-nowrap">
									Weeks done
								</th>
								<th scope="col" className="px-3 py-2">
									<span className="sr-only">Print</span>
								</th>
							</tr>
						</thead>
						<tbody className="divide-y">
							{(canSuggest || shown.suggestions.length > 0) && (
								<tr>
									<th
										scope="row"
										className="sticky left-0 z-10 bg-white px-3 py-2 text-left font-medium text-gray-700 min-w-[7rem]">
										Suggested
									</th>
									{shown.rows[0].weeks.map((week) => (
										<td key={week.start} className="px-1.5 py-2">
											<SuggestedCell
												week={week}
												suggestions={suggestedFor(week.start)}
												selected={picked?.location === null && picked.start === week.start}
												onPick={() => setPicked({location: null, start: week.start})}
												onSuggest={
													canSuggest && suggestionsOpen(week.start, shown.today)
														? () => setSuggesting({weekStart: week.start, editing: null})
														: undefined
												}
											/>
										</td>
									))}
									<td colSpan={2} />
								</tr>
							)}
							{shown.rows.map((row) => {
								const tally = tallyWeeks(row.weeks.map((week) => week.status));
								return (
									<tr key={row.location}>
										<th
											scope="row"
											className="sticky left-0 z-10 bg-white px-3 py-2 text-left font-medium text-gray-900 min-w-[7rem]">
											{row.location}
										</th>
										{row.weeks.map((week) => (
											<td key={week.start} className="px-1.5 py-2">
												<WeekCell
													week={week}
													what={shown.activities
														.filter(
															(a) =>
																a.location === row.location &&
																a.status === week.status &&
																a.activityDate >= week.start &&
																a.activityDate <= week.end
														)
														.map((a) => a.label)
														.join(', ')}
													home={row.location}
													selected={
														picked?.location === row.location &&
														picked.start === week.start
													}
													onPick={() =>
														setPicked({location: row.location, start: week.start})
													}
												/>
											</td>
										))}
										<td className="px-3 py-2 whitespace-nowrap text-gray-700">
											{tally.of ? `${tally.met} of ${tally.of}` : '–'}
										</td>
										<td className="px-3 py-2 text-right">
											<button
												type="button"
												onClick={() => print(row.location)}
												aria-label={`Print ${row.location}'s month`}
												className="px-3 py-1.5 rounded-md border text-gray-700 hover:bg-gray-50">
												Print
											</button>
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			)}

			{shown && picked?.location === null ? (
				<WeekSuggestions
					data={shown}
					weekStart={picked.start}
					suggestions={suggestedFor(picked.start)}
					onSuggest={
						canSuggest && suggestionsOpen(picked.start, shown.today)
							? () => setSuggesting({weekStart: picked.start, editing: null})
							: undefined
					}
					onEdit={(editing) => setSuggesting({weekStart: editing.weekStart, editing})}
				/>
			) : shown && picked?.location && pickedWeek ? (
				<WeekDetail
					// A different week is a different form.
					key={`${picked.location}-${picked.start}`}
					data={shown}
					location={picked.location}
					week={pickedWeek}
				/>
			) : (
				shown &&
				shown.rows.length > 0 && (
					<p className="text-sm text-gray-600">Pick a week to see what was done.</p>
				)
			)}

			{/* The wrapper takes the page's row spacing, which would otherwise
			    push the form's backdrop down from the top of the screen. */}
			{shown && suggesting && (
				<div>
					<SuggestionForm
						{...suggesting}
						homes={shown.suggestionHomes}
						today={shown.today}
						onClose={() => setSuggesting(null)}
					/>
				</div>
			)}
		</div>
	);
}

/** One week of the "Suggested" row: what was suggested, or a way to suggest. */
function SuggestedCell({
	week,
	suggestions,
	selected,
	onPick,
	onSuggest,
}: {
	week: OverviewWeek;
	suggestions: SuggestionDto[];
	selected: boolean;
	onPick: () => void;
	/** Missing when this person cannot post for this week. */
	onSuggest?: () => void;
}) {
	const box = 'w-full min-w-[7.5rem] min-h-[3.25rem] rounded-md border px-2 py-1.5 text-left';
	if (suggestions.length === 0) {
		return onSuggest ? (
			<button
				type="button"
				onClick={onSuggest}
				aria-label={`Suggest activities for ${weekLabel(week.start)}`}
				className={`${box} border-dashed border-gray-300 text-gray-600 hover:bg-gray-50`}>
				+ Suggest
			</button>
		) : (
			<span className="block px-2 text-gray-500">None</span>
		);
	}
	const labels = suggestions.map((s) => s.label).join(', ');
	return (
		<button
			type="button"
			onClick={onPick}
			aria-pressed={selected}
			aria-label={`Suggested for ${weekLabel(week.start)}: ${labels}`}
			className={`${box} bg-white text-gray-900 hover:bg-gray-50 ${
				selected ? 'ring-2 ring-gray-900' : ''
			}`}>
			<span className="line-clamp-2 max-w-[10rem] text-xs">{labels}</span>
		</button>
	);
}

function WeekCell({
	week,
	what,
	home,
	selected,
	onPick,
}: {
	week: OverviewWeek;
	/** The activities that gave the week its status. */
	what: string;
	home: string;
	selected: boolean;
	onPick: () => void;
}) {
	const style = STATUS_STYLES[week.status];
	const label = WEEK_STATUS_LABELS[week.status];
	const detail = what || week.reason?.label;
	return (
		<button
			type="button"
			onClick={onPick}
			aria-pressed={selected}
			aria-label={`${home}, ${weekLabel(week.start)}: ${label}${detail ? `, ${detail}` : ''}`}
			className={`w-full min-w-[7.5rem] min-h-[3.25rem] rounded-md border px-2 py-1.5 text-left hover:brightness-95 ${
				style.cell
			} ${selected ? 'ring-2 ring-gray-900' : ''}`}>
			<span className="block font-medium">
				{style.mark && <span aria-hidden="true">{style.mark} </span>}
				{label}
			</span>
			{detail && <span className="block max-w-[10rem] truncate text-xs">{detail}</span>}
		</button>
	);
}

function WeekDetail({
	data,
	location,
	week,
}: {
	data: ActivityOverview;
	location: string;
	week: OverviewWeek;
}) {
	const activities = data.activities.filter(
		(a) =>
			a.location === location && a.activityDate >= week.start && a.activityDate <= week.end
	);
	// The latest day of the week that can still be logged today, if any.
	const lateDay = week.end < data.today ? week.end : data.today;
	const canLog =
		week.start <= data.today &&
		daysBetween(lateDay, data.today) <= LATE_ENTRY_MAX_DAYS &&
		data.homes.some((home) => home.location === location);

	return (
		<section
			aria-labelledby="recreation-week-title"
			className="rounded-lg border bg-white p-4 shadow-sm space-y-3">
			<div className="flex flex-wrap items-start justify-between gap-2">
				<div>
					<h3 id="recreation-week-title" className="font-semibold text-gray-900">
						{location} · {weekLabel(week.start)}
					</h3>
					<p className="text-sm text-gray-600">{WEEK_STATUS_LABELS[week.status]}</p>
				</div>
				{canLog && <HomeActivityButtons data={data} location={location} day={lateDay} logOnly />}
			</div>

			{activities.length === 0 ? (
				<p className="text-sm text-gray-600">No activities recorded for this week.</p>
			) : (
				<HomeActivityList data={data} activities={activities} showDay />
			)}

			{week.status === 'missed' && <WeekReason location={location} week={week} />}
		</section>
	);
}

/** Why nothing happened that week: shown when known, asked when allowed. */
function WeekReason({location, week}: {location: string; week: OverviewWeek}) {
	const [editing, setEditing] = useState(false);
	const [reason, setReason] = useState(week.reason?.key ?? '');
	const [note, setNote] = useState(week.reason?.note ?? '');
	const [saving, setSaving] = useState(false);

	async function submit(e: React.FormEvent) {
		e.preventDefault();
		setSaving(true);
		try {
			await sendJson('/api/care/activities/week', 'PUT', {
				location,
				weekStart: week.start,
				reason,
				note,
			});
			toast.success('Reason saved');
			window.dispatchEvent(new Event(HOME_ACTIVITIES_CHANGED_EVENT));
			setEditing(false);
		} catch (error) {
			toast.error(error instanceof Error ? error.message : 'Could not save the reason');
		} finally {
			setSaving(false);
		}
	}

	if (week.reason && !editing) {
		return (
			<div className="border-t pt-3 text-sm">
				<p className="text-gray-900">
					<span className="font-medium">Reason: {week.reason.label}</span>
					{week.reason.note && ` · ${week.reason.note}`}
				</p>
				<p className="text-xs text-gray-500">Given by {week.reason.recordedByName}</p>
				{week.canExplain && (
					<button
						type="button"
						onClick={() => setEditing(true)}
						className="mt-1 py-1 text-xs font-medium text-blue-700 hover:underline">
						Change reason
					</button>
				)}
			</div>
		);
	}
	if (!week.canExplain) {
		return (
			<p className="border-t pt-3 text-sm text-gray-600">
				No reason was given. A supervisor can still add one.
			</p>
		);
	}

	const isOther = reason === 'other';
	return (
		<form onSubmit={submit} className="border-t pt-3 grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
			<div>
				<label htmlFor="week-reason" className={LABEL}>
					Why was it missed?
				</label>
				<select
					id="week-reason"
					className={INPUT}
					value={reason}
					required
					onChange={(e) => setReason(e.target.value)}>
					<option value="" disabled>
						Choose a reason
					</option>
					{WEEK_REASONS.map((item) => (
						<option key={item.key} value={item.key}>
							{item.label}
						</option>
					))}
				</select>
			</div>
			<div>
				<label htmlFor="week-note" className={LABEL}>
					{isOther ? 'What was the reason?' : 'Note'}
					{!isOther && <span className="font-normal text-gray-500"> (optional)</span>}
				</label>
				<input
					id="week-note"
					className={INPUT}
					value={note}
					maxLength={ACTIVITY_NOTE_MAX}
					required={isOther}
					onChange={(e) => setNote(e.target.value)}
				/>
			</div>
			<button type="submit" disabled={saving} className={PRIMARY}>
				{saving ? 'Saving...' : 'Save reason'}
			</button>
		</form>
	);
}
