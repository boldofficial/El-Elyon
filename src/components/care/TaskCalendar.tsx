'use client';

// src/components/care/TaskCalendar.tsx
//
// Month calendar of open tasks and scheduled resident appointments, shown
// beside the clock card on the shift screen. Today is a solid blue disc, days
// with open tasks are amber, days with an overdue task are red; each marked
// day also carries its task count, so the meaning never rests on colour
// alone. Days with appointments carry an indigo count badge in the top-left
// corner; days with a recreation activity carry a green dot in the top-right
// (hollow while it is only planned). Picking a day lists its appointments,
// activities, then tasks. This week's recreation activity sits above the
// calendar, with the buttons to log or plan one.
//
// Tasks are completed and edited on the Tasks screen, appointments on the
// resident's Appointments tab; only activities are changed here. It shows exactly what the server lets
// this person see, and refreshes when either changes anywhere in the portal.

import React, {useCallback, useEffect, useMemo, useState} from 'react';
import type {TaskDto} from '@/db/queries/tasks';
import type {AppointmentSummary} from '@/db/queries/appointments';
import {APPOINTMENTS_CHANGED_EVENT} from '@/lib/appointments';
import {
	buildMonthWeeks,
	monthOf,
	sameMonth,
	shiftMonth,
	summarizeTaskDays,
	type CalendarMonth,
} from '@/lib/task-calendar';
import {TASKS_CHANGED_EVENT} from '../shared/OverdueTasksBanner';
import type {ActivityCalendar} from '@/db/queries/home-activities';
import {HomeActivityList, HomeActivityWeek, useActivityData} from './HomeActivities';

interface Props {
	/** Opens the Tasks screen. Omit where the viewer cannot navigate there yet. */
	onOpenTasks?: () => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function monthLabel({year, month}: CalendarMonth) {
	return new Date(year, month - 1, 1).toLocaleDateString(undefined, {
		month: 'long',
		year: 'numeric',
	});
}

function dayLabel(isoDate: string) {
	const [y, m, d] = isoDate.split('-').map(Number);
	return new Date(y, m - 1, d).toLocaleDateString(undefined, {
		weekday: 'long',
		month: 'long',
		day: 'numeric',
	});
}

function formatTime(hhmm: string) {
	const [h, m] = hhmm.split(':').map(Number);
	return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, {
		hour: 'numeric',
		minute: '2-digit',
	});
}

export default function TaskCalendar({onOpenTasks}: Props) {
	const [tasks, setTasks] = useState<TaskDto[]>([]);
	const [today, setToday] = useState('');
	const [month, setMonth] = useState<CalendarMonth | null>(null);
	const [selected, setSelected] = useState('');
	const [failed, setFailed] = useState(false);
	const [appointments, setAppointments] = useState<AppointmentSummary[]>([]);
	const monthKey = month ? `${month.year}-${String(month.month).padStart(2, '0')}` : '';

	const activities = useActivityData<ActivityCalendar>(monthKey && `calendar=${monthKey}`);

	// Appointments are fetched a month at a time, as the calendar moves.
	const refreshAppointments = useCallback(async () => {
		if (!monthKey) return;
		try {
			const res = await fetch(`/api/care/appointments?calendar=${monthKey}`);
			if (!res.ok) throw new Error('Failed to load appointments');
			const data: {appointments: AppointmentSummary[]} = await res.json();
			setAppointments(data.appointments || []);
		} catch {
			// Tasks still show; the day list says appointments could not load.
			setAppointments([]);
		}
	}, [monthKey]);

	useEffect(() => {
		const first = setTimeout(refreshAppointments, 0);
		window.addEventListener(APPOINTMENTS_CHANGED_EVENT, refreshAppointments);
		window.addEventListener('focus', refreshAppointments);
		return () => {
			clearTimeout(first);
			window.removeEventListener(APPOINTMENTS_CHANGED_EVENT, refreshAppointments);
			window.removeEventListener('focus', refreshAppointments);
		};
	}, [refreshAppointments]);

	const refresh = useCallback(async () => {
		try {
			const res = await fetch('/api/care/tasks?view=open');
			if (!res.ok) throw new Error('Failed to load tasks');
			const data: {today: string; tasks: TaskDto[]} = await res.json();
			setTasks(data.tasks || []);
			setToday(data.today);
			// First load only: open on the current month with today selected.
			setMonth((current) => current ?? monthOf(data.today));
			setSelected((current) => current || data.today);
			setFailed(false);
		} catch {
			setFailed(true);
		}
	}, []);

	useEffect(() => {
		const first = setTimeout(refresh, 0);
		window.addEventListener(TASKS_CHANGED_EVENT, refresh);
		window.addEventListener('focus', refresh);
		return () => {
			clearTimeout(first);
			window.removeEventListener(TASKS_CHANGED_EVENT, refresh);
			window.removeEventListener('focus', refresh);
		};
	}, [refresh]);

	const days = useMemo(() => summarizeTaskDays(tasks, today), [tasks, today]);
	const weeks = useMemo(() => (month ? buildMonthWeeks(month) : []), [month]);
	const selectedTasks = useMemo(
		() => tasks.filter((task) => task.dueDate === selected),
		[tasks, selected]
	);
	const apptCounts = useMemo(() => {
		const counts = new Map<string, number>();
		for (const a of appointments) {
			counts.set(a.appointmentDate, (counts.get(a.appointmentDate) ?? 0) + 1);
		}
		return counts;
	}, [appointments]);
	const selectedAppointments = useMemo(
		() => appointments.filter((a) => a.appointmentDate === selected),
		[appointments, selected]
	);

	/** 'done' wins when a day holds both a done and a planned activity. */
	const activityMarks = useMemo(() => {
		const marks = new Map<string, 'done' | 'planned'>();
		for (const a of activities.data?.activities ?? []) {
			if (a.status === 'done') marks.set(a.activityDate, 'done');
			else if (!marks.has(a.activityDate)) marks.set(a.activityDate, 'planned');
		}
		return marks;
	}, [activities.data]);

	if (!month) {
		return (
			<div className="bg-white rounded-lg shadow-sm border p-6 text-center text-sm text-gray-500">
				{failed ? (
					<>
						<p className="text-red-700">The task calendar could not be loaded.</p>
						<button
							type="button"
							onClick={refresh}
							className="mt-3 px-4 py-2 rounded-md border bg-white text-gray-700 hover:bg-gray-50">
							Try again
						</button>
					</>
				) : (
					'Loading calendar...'
				)}
			</div>
		);
	}

	const onCurrentMonth = sameMonth(month, monthOf(today));

	return (
		<div className="space-y-4">
		<HomeActivityWeek
			data={activities.data}
			failed={activities.failed}
			onRetry={activities.refresh}
			selectedDay={selected}
		/>
		<section
			aria-labelledby="task-calendar-title"
			className="bg-white rounded-lg shadow-sm border">
			<div className="px-4 py-3 border-b flex items-center gap-2">
				<h3 id="task-calendar-title" className="font-semibold text-gray-900 flex-1">
					{monthLabel(month)}
				</h3>
				{!onCurrentMonth && (
					<button
						type="button"
						onClick={() => {
							setMonth(monthOf(today));
							setSelected(today);
						}}
						className="px-2.5 py-1 text-xs font-medium rounded-md border text-gray-700 hover:bg-gray-50">
						Today
					</button>
				)}
				<button
					type="button"
					aria-label="Previous month"
					onClick={() => setMonth(shiftMonth(month, -1))}
					className="w-8 h-8 rounded-md border text-gray-700 hover:bg-gray-50">
					‹
				</button>
				<button
					type="button"
					aria-label="Next month"
					onClick={() => setMonth(shiftMonth(month, 1))}
					className="w-8 h-8 rounded-md border text-gray-700 hover:bg-gray-50">
					›
				</button>
			</div>

			<div className="p-3">
				<div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-gray-500 mb-1">
					{WEEKDAYS.map((name) => (
						<div key={name}>{name}</div>
					))}
				</div>
				<div className="grid grid-cols-7 gap-1">
					{weeks.flat().map((day) => {
						const summary = days.get(day.date);
						const isToday = day.date === today;
						const isSelected = day.date === selected;
						const tone =
							summary?.mark === 'overdue'
								? 'bg-red-100 text-red-900 border-red-300'
								: summary?.mark === 'due'
									? 'bg-amber-100 text-amber-900 border-amber-300'
									: 'bg-white text-gray-700 border-transparent hover:bg-gray-50';
						const apptCount = apptCounts.get(day.date) ?? 0;
						const activityMark = activityMarks.get(day.date);
						const describe =
							(summary
								? `, ${summary.count} task${summary.count === 1 ? '' : 's'}${
										summary.mark === 'overdue' ? ' overdue' : ' due'
									}`
								: '') +
							(apptCount
								? `, ${apptCount} appointment${apptCount === 1 ? '' : 's'}`
								: '') +
							(activityMark ? `, recreation activity ${activityMark}` : '');
						return (
							<button
								key={day.date}
								type="button"
								onClick={() => setSelected(day.date)}
								aria-pressed={isSelected}
								aria-current={isToday ? 'date' : undefined}
								aria-label={`${dayLabel(day.date)}${isToday ? ', today' : ''}${describe}`}
								className={`relative h-11 rounded-md border text-sm transition-colors ${tone} ${
									day.inMonth ? '' : 'opacity-40'
								} ${isSelected ? 'ring-2 ring-gray-900' : ''}`}>
								{/* Today is a solid blue disc, so it stays obvious whatever
								    the day's colour and whether or not it is selected. */}
								<span
									className={
										isToday
											? 'inline-flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 font-bold text-white'
											: ''
									}>
									{day.dayOfMonth}
								</span>
								{summary && (
									<span className="absolute bottom-0.5 right-1 text-[11px] font-semibold leading-none">
										{summary.count}
									</span>
								)}
								{apptCount > 0 && (
									<span
										aria-hidden="true"
										className="absolute top-0.5 left-0.5 min-w-[1rem] rounded-full bg-indigo-600 px-1 text-[10px] font-semibold leading-4 text-white">
										{apptCount}
									</span>
								)}
								{activityMark && (
									<span
										aria-hidden="true"
										className={`absolute top-1 right-1 h-2.5 w-2.5 rounded-full border-2 border-green-700 ${
											activityMark === 'done' ? 'bg-green-700' : 'bg-white'
										}`}></span>
								)}
							</button>
						);
					})}
				</div>

				<div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
					<span className="inline-flex items-center gap-1.5">
						<span className="w-3 h-3 rounded-full bg-blue-600" aria-hidden="true"></span>
						Today
					</span>
					<span className="inline-flex items-center gap-1.5">
						<span
							className="w-3 h-3 rounded-sm bg-amber-100 border border-amber-300"
							aria-hidden="true"></span>
						Tasks due
					</span>
					<span className="inline-flex items-center gap-1.5">
						<span
							className="w-3 h-3 rounded-sm bg-red-100 border border-red-300"
							aria-hidden="true"></span>
						Overdue
					</span>
					<span className="inline-flex items-center gap-1.5">
						<span className="w-3 h-3 rounded-full bg-indigo-600" aria-hidden="true"></span>
						Appointments
					</span>
					<span className="inline-flex items-center gap-1.5">
						<span className="w-3 h-3 rounded-full bg-green-700" aria-hidden="true"></span>
						Activity done
					</span>
					<span className="inline-flex items-center gap-1.5">
						<span
							className="w-3 h-3 rounded-full border-2 border-green-700 bg-white"
							aria-hidden="true"></span>
						Activity planned
					</span>
				</div>
			</div>

			<div className="border-t px-4 py-3">
				<p className="text-sm font-semibold text-gray-900">
					{selected === today ? 'Today' : dayLabel(selected)}
				</p>
				{selectedAppointments.length > 0 && (
					<ul className="mt-2 space-y-2" aria-label="Appointments">
						{selectedAppointments.map((a) => (
							<li key={a.id} className="flex gap-2">
								<span
									aria-hidden="true"
									className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-indigo-600"></span>
								<div className="min-w-0">
									<p className="text-sm font-medium text-gray-900 break-words">
										{formatTime(a.appointmentTime)} · {a.residentName}: {a.purpose}
									</p>
									<p className="text-xs text-gray-600">
										{a.typeLabel} · {a.placeName}
										{' · '}
										<span className={a.escortName ? '' : 'text-amber-700 font-medium'}>
											{a.escortName ? `escort ${a.escortName}` : 'escort not set'}
										</span>
										{' · '}
										<span className={a.transportLabel ? '' : 'text-amber-700 font-medium'}>
											{a.transportLabel ?? 'transport not set'}
										</span>
										{a.needsOutcome && (
											<span className="text-orange-700 font-medium"> · outcome needed</span>
										)}
									</p>
								</div>
							</li>
						))}
					</ul>
				)}
				<HomeActivityList
					data={activities.data}
					activities={
						activities.data?.activities.filter((a) => a.activityDate === selected) ?? []
					}
				/>
				{selectedTasks.length === 0 ? (
					selectedAppointments.length === 0 && !activityMarks.has(selected) && (
						<p className="mt-1 text-sm text-gray-500">Nothing on this day.</p>
					)
				) : (
					<ul className="mt-2 space-y-2">
						{selectedTasks.map((task) => (
							<li key={task.id} className="flex gap-2">
								{/* Same swatch as the calendar legend, so the dot ties the
								    task back to its day's colour. */}
								<span
									aria-hidden="true"
									className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-sm border ${
										task.timing === 'overdue'
											? 'bg-red-100 border-red-300'
											: 'bg-amber-100 border-amber-300'
									}`}></span>
								<div className="min-w-0">
								<p className="text-sm font-medium text-gray-900 break-words">{task.title}</p>
								<p className="text-xs text-gray-600">
									{task.kindLabel}
									{task.dueTime ? ` · ${formatTime(task.dueTime)}` : ''}
									{task.residentName ? ` · ${task.residentName}` : ''}
									{task.assignedName ? ` · for ${task.assignedName}` : ' · anyone on shift'}
									{task.timing === 'overdue' && (
										<span className="text-red-700 font-medium">
											{' '}
											· overdue {task.daysOverdue} day{task.daysOverdue === 1 ? '' : 's'}
										</span>
									)}
								</p>
								</div>
							</li>
						))}
					</ul>
				)}
				{onOpenTasks && (
					<button
						type="button"
						onClick={onOpenTasks}
						className="mt-3 text-sm font-medium text-blue-700 hover:underline">
						Open tasks
					</button>
				)}
				{failed && (
					<p className="mt-2 text-xs text-red-700">
						Could not refresh just now. Showing the last tasks loaded.
					</p>
				)}
			</div>
		</section>
		</div>
	);
}
