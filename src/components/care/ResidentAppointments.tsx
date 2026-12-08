'use client';

// src/components/care/ResidentAppointments.tsx
//
// The Appointments tab on a resident's case: the digital replacement for the
// paper appointment calendar. Upcoming appointments at the top (anything
// still waiting for an outcome leads), then the year's history by month with
// each appointment's outcome.
//
// Every button shown is one the server said this person may use
// (`canEdit`, `allowedOutcomes`), so the UI never re-derives the rules in
// lib/appointments.ts.

import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {toast} from 'sonner';
import type {AppointmentDto, ResidentAppointments as Data} from '@/db/queries/appointments';
import {
	APPOINTMENTS_CHANGED_EVENT,
	APPOINTMENT_TYPES,
	CALLED_OFF_BY,
	STATUS_LABELS,
	TRANSPORT_OPTIONS,
	type AppointmentStatus,
} from '@/lib/appointments';
import {TASKS_CHANGED_EVENT} from '../shared/OverdueTasksBanner';
import {printAppointmentsReport} from './printAppointmentsReport';

const INPUT =
	'w-full border rounded-md px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:text-gray-500';
const LABEL = 'block text-sm font-medium text-gray-700 mb-1';

const STATUS_STYLES: Record<AppointmentStatus, string> = {
	scheduled: 'bg-blue-100 text-blue-800',
	attended: 'bg-green-100 text-green-800',
	rescheduled: 'bg-purple-100 text-purple-800',
	postponed: 'bg-amber-100 text-amber-800',
	cancelled: 'bg-gray-200 text-gray-700',
	missed: 'bg-red-100 text-red-800',
};

/** What each outcome is called on its button, from the staff's point of view. */
const OUTCOME_ACTIONS: Record<AppointmentStatus, string> = {
	scheduled: '',
	attended: 'Attended',
	missed: 'Missed (did not go)',
	rescheduled: 'Rescheduled (new date known)',
	postponed: 'Postponed (no new date yet)',
	cancelled: 'Cancelled',
};

type Escort = {clerkUserId: string; name: string};

function parseDate(iso: string) {
	const [y, m, d] = iso.split('-').map(Number);
	return new Date(y, m - 1, d);
}

function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = {}) {
	return parseDate(iso).toLocaleDateString(undefined, {
		weekday: 'short',
		month: 'short',
		day: 'numeric',
		year: 'numeric',
		...opts,
	});
}

function formatTime(hhmm: string) {
	const [h, m] = hhmm.split(':').map(Number);
	return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, {
		hour: 'numeric',
		minute: '2-digit',
	});
}

function addDays(iso: string, days: number) {
	const d = parseDate(iso);
	d.setDate(d.getDate() + days);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function sendJson(url: string, method: string, body: unknown) {
	const res = await fetch(url, {
		method,
		headers: {'Content-Type': 'application/json'},
		body: JSON.stringify(body),
	});
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(data.error || 'Something went wrong');
	return data;
}

// ---------------------------------------------------------------------------

type DetailsForm = {
	id?: string;
	appointmentDate: string;
	appointmentTime: string;
	type: string;
	purpose: string;
	placeName: string;
	address: string;
	phone: string;
	escortStaffId: string;
	transport: string;
	notes: string;
};

const blankForm = (today: string): DetailsForm => ({
	appointmentDate: today,
	appointmentTime: '',
	type: '',
	purpose: '',
	placeName: '',
	address: '',
	phone: '',
	escortStaffId: '',
	transport: '',
	notes: '',
});

const formFrom = (a: AppointmentDto): DetailsForm => ({
	id: a.id,
	appointmentDate: a.appointmentDate,
	appointmentTime: a.appointmentTime,
	type: a.type,
	purpose: a.purpose,
	placeName: a.placeName,
	address: a.address,
	phone: a.phone ?? '',
	escortStaffId: a.escortStaffId ?? '',
	transport: a.transport ?? '',
	notes: a.notes ?? '',
});

type OutcomeForm = {
	appointment: AppointmentDto;
	status: AppointmentStatus | '';
	note: string;
	reason: string;
	calledOffBy: string;
	newDate: string;
	newTime: string;
	followUpDate: string;
};

// ---------------------------------------------------------------------------

export default function ResidentAppointments({residentId}: {residentId: string}) {
	const [data, setData] = useState<Data | null>(null);
	const [error, setError] = useState('');
	const [escorts, setEscorts] = useState<Escort[]>([]);
	const [form, setForm] = useState<DetailsForm | null>(null);
	const [outcome, setOutcome] = useState<OutcomeForm | null>(null);
	const [saving, setSaving] = useState(false);
	const [year, setYear] = useState<string>('');
	const [typeFilter, setTypeFilter] = useState('');
	const [statusFilter, setStatusFilter] = useState('');

	const load = useCallback(async () => {
		try {
			const res = await fetch(`/api/care/appointments?residentId=${residentId}`);
			const body = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(body.error || 'Failed to load appointments');
			setData(body);
			setYear((current) => current || body.today.slice(0, 4));
			setError('');
		} catch (e) {
			setError(e instanceof Error ? e.message : 'Failed to load appointments');
		}
	}, [residentId]);

	useEffect(() => {
		load();
	}, [load]);

	const loadEscorts = useCallback(async () => {
		if (escorts.length) return;
		try {
			const res = await fetch(`/api/care/appointments?optionsFor=${residentId}`);
			if (res.ok) setEscorts((await res.json()).escorts ?? []);
		} catch {
			// The escort can be added later; the form still works without the list.
		}
	}, [escorts.length, residentId]);

	const years = useMemo(() => {
		if (!data) return [];
		const set = new Set([data.today.slice(0, 4)]);
		for (const a of [...data.upcoming, ...data.past]) set.add(a.appointmentDate.slice(0, 4));
		return [...set].sort().reverse();
	}, [data]);

	/** The chosen year's finished appointments, grouped by month, newest first. */
	const pastByMonth = useMemo(() => {
		const groups = new Map<string, AppointmentDto[]>();
		for (const a of data?.past ?? []) {
			if (!a.appointmentDate.startsWith(year)) continue;
			if (typeFilter && a.type !== typeFilter) continue;
			if (statusFilter && a.status !== statusFilter) continue;
			const key = a.appointmentDate.slice(0, 7);
			groups.set(key, [...(groups.get(key) ?? []), a]);
		}
		return [...groups.entries()];
	}, [data, year, typeFilter, statusFilter]);

	if (error) return <div className="text-red-600 p-4">{error}</div>;
	if (!data) return <div className="p-4 text-gray-500">Loading appointments…</div>;

	const openNew = () => {
		setForm(blankForm(data.today));
		loadEscorts();
	};
	const openEdit = (a: AppointmentDto) => {
		setForm(formFrom(a));
		loadEscorts();
	};
	const openOutcome = (a: AppointmentDto) =>
		setOutcome({
			appointment: a,
			status: a.allowedOutcomes.length === 1 ? a.allowedOutcomes[0] : '',
			note: '',
			reason: '',
			calledOffBy: '',
			newDate: '',
			newTime: a.appointmentTime,
			followUpDate: addDays(data.today, 7),
		});

	/** The whole year, every status, whatever the filters: the record is complete. */
	async function printYear() {
		if (!data) return;
		const appointments = [...data.upcoming, ...data.past].filter((a) =>
			a.appointmentDate.startsWith(year)
		);
		const started = await printAppointmentsReport({
			residentName: data.residentName,
			location: data.location,
			year,
			printedOn: data.today,
			appointments,
		});
		if (!started) toast.error('Another print is already in progress');
	}

	async function submitDetails(e: React.FormEvent) {
		e.preventDefault();
		if (!form) return;
		setSaving(true);
		try {
			const {id, ...fields} = form;
			if (id) {
				await sendJson(`/api/care/appointments/${id}`, 'PATCH', fields);
				toast.success('Appointment updated');
			} else {
				await sendJson('/api/care/appointments', 'POST', {...fields, residentId});
				toast.success('Appointment added');
			}
			setForm(null);
			window.dispatchEvent(new Event(APPOINTMENTS_CHANGED_EVENT));
			await load();
		} catch (err) {
			toast.error(err instanceof Error ? err.message : 'Could not save the appointment');
		} finally {
			setSaving(false);
		}
	}

	async function submitOutcome(e: React.FormEvent) {
		e.preventDefault();
		if (!outcome?.status) return;
		setSaving(true);
		try {
			const {appointment, ...fields} = outcome;
			await sendJson(`/api/care/appointments/${appointment.id}/outcome`, 'POST', fields);
			toast.success(
				fields.status === 'rescheduled'
					? `Moved to ${formatDate(fields.newDate)}`
					: fields.status === 'postponed'
						? 'Postponed. A "find a new date" task was added for the home.'
						: `Marked ${STATUS_LABELS[fields.status as AppointmentStatus].toLowerCase()}`
			);
			// Postponing adds a task and rescheduling may close one.
			window.dispatchEvent(new Event(TASKS_CHANGED_EVENT));
			window.dispatchEvent(new Event(APPOINTMENTS_CHANGED_EVENT));
			setOutcome(null);
			await load();
		} catch (err) {
			toast.error(err instanceof Error ? err.message : 'Could not record the outcome');
		} finally {
			setSaving(false);
		}
	}

	return (
		<div className="space-y-6">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<p className="text-sm text-gray-600">
					Every appointment for {data.residentName}, kept as the year&apos;s record.
				</p>
				{data.residentActive ? (
					<button
						type="button"
						onClick={openNew}
						className="bg-blue-600 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-blue-700">
						+ New appointment
					</button>
				) : (
					<span className="text-sm text-gray-500">Resident is inactive: no new appointments.</span>
				)}
			</div>

			{/* Upcoming */}
			<section>
				<h3 className="text-lg font-semibold text-gray-900 mb-2">Upcoming</h3>
				{data.upcoming.length === 0 ? (
					<p className="text-sm text-gray-500">No upcoming appointments.</p>
				) : (
					<ul className="space-y-3">
						{[...data.upcoming]
							.sort((a, b) => Number(b.needsOutcome) - Number(a.needsOutcome))
							.map((a) => (
								<AppointmentCard
									key={a.id}
									appointment={a}
									onEdit={a.canEdit ? () => openEdit(a) : undefined}
									onOutcome={a.allowedOutcomes.length ? () => openOutcome(a) : undefined}
								/>
							))}
					</ul>
				)}
			</section>

			{/* History */}
			<section>
				<div className="flex flex-wrap items-center justify-between gap-2 mb-2">
					<h3 className="text-lg font-semibold text-gray-900">History</h3>
					<div className="flex flex-wrap items-center gap-3">
						<label className="text-sm text-gray-700 flex items-center gap-2">
							Year
							<select
								className="border rounded-md px-2 py-1 text-sm"
								value={year}
								onChange={(e) => setYear(e.target.value)}>
								{years.map((y) => (
									<option key={y} value={y}>
										{y}
									</option>
								))}
							</select>
						</label>
						<label className="text-sm text-gray-700 flex items-center gap-2">
							Type
							<select
								className="border rounded-md px-2 py-1 text-sm max-w-[14rem]"
								value={typeFilter}
								onChange={(e) => setTypeFilter(e.target.value)}>
								<option value="">All types</option>
								{APPOINTMENT_TYPES.map((t) => (
									<option key={t.key} value={t.key}>
										{t.label}
									</option>
								))}
							</select>
						</label>
						<label className="text-sm text-gray-700 flex items-center gap-2">
							Outcome
							<select
								className="border rounded-md px-2 py-1 text-sm"
								value={statusFilter}
								onChange={(e) => setStatusFilter(e.target.value)}>
								<option value="">All outcomes</option>
								{(['attended', 'rescheduled', 'postponed', 'cancelled', 'missed'] as const).map(
									(st) => (
										<option key={st} value={st}>
											{STATUS_LABELS[st]}
										</option>
									)
								)}
							</select>
						</label>
						<button
							type="button"
							onClick={printYear}
							className="border px-3 py-1.5 rounded-md text-sm font-medium hover:bg-gray-50">
							Print {year} record
						</button>
					</div>
				</div>
				{pastByMonth.length === 0 ? (
					<p className="text-sm text-gray-500">
						{typeFilter || statusFilter
							? `No past appointments in ${year} match these filters.`
							: `No past appointments recorded for ${year}.`}
					</p>
				) : (
					pastByMonth.map(([month, list]) => (
						<div key={month} className="mb-4">
							<h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-2">
								{parseDate(`${month}-01`).toLocaleDateString(undefined, {
									month: 'long',
									year: 'numeric',
								})}
							</h4>
							<ul className="space-y-3">
								{list.map((a) => (
									<AppointmentCard key={a.id} appointment={a} />
								))}
							</ul>
						</div>
					))
				)}
			</section>

			{form && (
				<DetailsDialog
					form={form}
					escorts={escorts}
					today={data.today}
					saving={saving}
					onChange={(patch) => setForm({...form, ...patch})}
					onCancel={() => setForm(null)}
					onSubmit={submitDetails}
				/>
			)}

			{outcome && (
				<OutcomeDialog
					form={outcome}
					today={data.today}
					saving={saving}
					onChange={(patch) => setOutcome({...outcome, ...patch})}
					onCancel={() => setOutcome(null)}
					onSubmit={submitOutcome}
				/>
			)}
		</div>
	);
}

// ---------------------------------------------------------------------------

function AppointmentCard({
	appointment: a,
	onEdit,
	onOutcome,
}: {
	appointment: AppointmentDto;
	onEdit?: () => void;
	onOutcome?: () => void;
}) {
	return (
		<li className="border rounded-lg p-4 bg-white">
			<div className="flex flex-wrap items-start justify-between gap-2">
				<div>
					<p className="font-semibold text-gray-900">
						{formatDate(a.appointmentDate)} · {formatTime(a.appointmentTime)}
					</p>
					<p className="text-sm text-gray-600">{a.typeLabel}</p>
				</div>
				<div className="flex flex-wrap gap-2">
					{a.needsOutcome && (
						<span className="text-xs font-semibold px-2 py-1 rounded bg-orange-100 text-orange-800">
							Outcome needed
						</span>
					)}
					<span className={`text-xs font-semibold px-2 py-1 rounded ${STATUS_STYLES[a.status]}`}>
						{STATUS_LABELS[a.status]}
					</span>
				</div>
			</div>

			<dl className="mt-3 grid grid-cols-1 sm:grid-cols-[8rem_1fr] gap-x-3 gap-y-1 text-sm">
				<dt className="text-gray-500">Purpose</dt>
				<dd className="text-gray-900 whitespace-pre-wrap">{a.purpose}</dd>
				<dt className="text-gray-500">Place</dt>
				<dd className="text-gray-900">
					{a.placeName}
					{a.phone && <span className="text-gray-600"> · {a.phone}</span>}
				</dd>
				<dt className="text-gray-500">Address</dt>
				<dd className="text-gray-900 whitespace-pre-wrap">{a.address}</dd>
				<dt className="text-gray-500">Escort</dt>
				<dd className={a.escortName ? 'text-gray-900' : 'text-amber-700'}>
					{a.escortName ?? 'Escort not set'}
				</dd>
				<dt className="text-gray-500">Transport</dt>
				<dd className={a.transportLabel ? 'text-gray-900' : 'text-amber-700'}>
					{a.transportLabel ?? 'Transport not set'}
				</dd>
				{a.notes && (
					<>
						<dt className="text-gray-500">Notes</dt>
						<dd className="text-gray-900 whitespace-pre-wrap">{a.notes}</dd>
					</>
				)}
			</dl>

			{(a.rescheduledFrom || a.rescheduledTo || a.statusChangedAt) && (
				<div className="mt-3 border-t pt-3 text-sm space-y-1">
					{a.rescheduledFrom && (
						<p className="text-purple-800">
							Rescheduled from {formatDate(a.rescheduledFrom.date)}{' '}
							{formatTime(a.rescheduledFrom.time)}
						</p>
					)}
					{a.rescheduledTo && (
						<p className="text-purple-800">
							Moved to {formatDate(a.rescheduledTo.date)} {formatTime(a.rescheduledTo.time)}
						</p>
					)}
					{a.statusReason && (
						<p className="text-gray-800">
							<span className="text-gray-500">Reason:</span> {a.statusReason}
							{a.calledOffByLabel && (
								<span className="text-gray-500"> (called off by {a.calledOffByLabel.toLowerCase()})</span>
							)}
						</p>
					)}
					{a.outcomeNote && (
						<p className="text-gray-800">
							<span className="text-gray-500">Note:</span> {a.outcomeNote}
						</p>
					)}
					{a.status === 'postponed' && (
						<p className="text-amber-800">Waiting for a new date. A task was added for the home.</p>
					)}
					{a.statusChangedAt && (
						<p className="text-xs text-gray-500">
							Recorded by {a.statusChangedByName} on{' '}
							{new Date(a.statusChangedAt).toLocaleString(undefined, {
								dateStyle: 'medium',
								timeStyle: 'short',
							})}
						</p>
					)}
				</div>
			)}

			{(onEdit || onOutcome) && (
				<div className="mt-3 flex flex-wrap gap-2">
					{onOutcome && (
						<button
							type="button"
							onClick={onOutcome}
							className="bg-blue-600 text-white px-3 py-1.5 rounded-md text-sm font-medium hover:bg-blue-700">
							{a.status === 'postponed' ? 'Book new date / cancel' : 'Record what happened'}
						</button>
					)}
					{onEdit && (
						<button
							type="button"
							onClick={onEdit}
							className="border px-3 py-1.5 rounded-md text-sm font-medium hover:bg-gray-50">
							Edit details
						</button>
					)}
				</div>
			)}
		</li>
	);
}

// ---------------------------------------------------------------------------

function Dialog({
	title,
	children,
	onSubmit,
	onCancel,
	saving,
	submitLabel,
}: {
	title: string;
	children: React.ReactNode;
	onSubmit: (e: React.FormEvent) => void;
	onCancel: () => void;
	saving: boolean;
	submitLabel: string;
}) {
	return (
		<div
			className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 overflow-y-auto"
			role="dialog"
			aria-modal="true"
			aria-labelledby="appointment-dialog-title">
			<form
				onSubmit={onSubmit}
				className="bg-white rounded-lg shadow-xl w-full max-w-2xl my-8 p-6 space-y-4">
				<h3 id="appointment-dialog-title" className="text-lg font-semibold text-gray-900">
					{title}
				</h3>
				{children}
				<div className="flex justify-end gap-2 pt-2">
					<button
						type="button"
						onClick={onCancel}
						className="border px-4 py-2 rounded-md text-sm font-medium hover:bg-gray-50">
						Cancel
					</button>
					<button
						type="submit"
						disabled={saving}
						className="bg-blue-600 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
						{saving ? 'Saving…' : submitLabel}
					</button>
				</div>
			</form>
		</div>
	);
}

function DetailsDialog({
	form,
	escorts,
	today,
	saving,
	onChange,
	onCancel,
	onSubmit,
}: {
	form: DetailsForm;
	escorts: Escort[];
	today: string;
	saving: boolean;
	onChange: (patch: Partial<DetailsForm>) => void;
	onCancel: () => void;
	onSubmit: (e: React.FormEvent) => void;
}) {
	return (
		<Dialog
			title={form.id ? 'Edit appointment' : 'New appointment'}
			onSubmit={onSubmit}
			onCancel={onCancel}
			saving={saving}
			submitLabel={form.id ? 'Save changes' : 'Add appointment'}>
			<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
				<div>
					<label htmlFor="appt-date" className={LABEL}>
						Date
					</label>
					<input
						id="appt-date"
						type="date"
						className={INPUT}
						required
						min={today}
						value={form.appointmentDate}
						onChange={(e) => onChange({appointmentDate: e.target.value})}
					/>
				</div>
				<div>
					<label htmlFor="appt-time" className={LABEL}>
						Time
					</label>
					<input
						id="appt-time"
						type="time"
						className={INPUT}
						required
						value={form.appointmentTime}
						onChange={(e) => onChange({appointmentTime: e.target.value})}
					/>
				</div>
			</div>

			<div>
				<label htmlFor="appt-type" className={LABEL}>
					Type
				</label>
				<select
					id="appt-type"
					className={INPUT}
					required
					value={form.type}
					onChange={(e) => onChange({type: e.target.value})}>
					<option value="">Choose…</option>
					{APPOINTMENT_TYPES.map((t) => (
						<option key={t.key} value={t.key}>
							{t.label}
						</option>
					))}
				</select>
			</div>

			<div>
				<label htmlFor="appt-purpose" className={LABEL}>
					Purpose
				</label>
				<textarea
					id="appt-purpose"
					className={INPUT}
					required
					rows={2}
					placeholder="e.g. Annual physical, toenail trim, cleaning"
					value={form.purpose}
					onChange={(e) => onChange({purpose: e.target.value})}
				/>
			</div>

			<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
				<div>
					<label htmlFor="appt-place" className={LABEL}>
						Place
					</label>
					<input
						id="appt-place"
						className={INPUT}
						required
						placeholder="Doctor or clinic name"
						value={form.placeName}
						onChange={(e) => onChange({placeName: e.target.value})}
					/>
				</div>
				<div>
					<label htmlFor="appt-phone" className={LABEL}>
						Phone (optional)
					</label>
					<input
						id="appt-phone"
						type="tel"
						className={INPUT}
						value={form.phone}
						onChange={(e) => onChange({phone: e.target.value})}
					/>
				</div>
			</div>

			<div>
				<label htmlFor="appt-address" className={LABEL}>
					Address
				</label>
				<textarea
					id="appt-address"
					className={INPUT}
					required
					rows={2}
					value={form.address}
					onChange={(e) => onChange({address: e.target.value})}
				/>
			</div>

			<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
				<div>
					<label htmlFor="appt-escort" className={LABEL}>
						Escort (can be set later)
					</label>
					<select
						id="appt-escort"
						className={INPUT}
						value={form.escortStaffId}
						onChange={(e) => onChange({escortStaffId: e.target.value})}>
						<option value="">Not decided yet</option>
						{escorts.map((s) => (
							<option key={s.clerkUserId} value={s.clerkUserId}>
								{s.name}
							</option>
						))}
					</select>
				</div>
				<div>
					<label htmlFor="appt-transport" className={LABEL}>
						Transport (can be set later)
					</label>
					<select
						id="appt-transport"
						className={INPUT}
						value={form.transport}
						onChange={(e) => onChange({transport: e.target.value})}>
						<option value="">Not decided yet</option>
						{TRANSPORT_OPTIONS.map((t) => (
							<option key={t.key} value={t.key}>
								{t.label}
							</option>
						))}
					</select>
				</div>
			</div>

			<div>
				<label htmlFor="appt-notes" className={LABEL}>
					Notes (optional)
				</label>
				<textarea
					id="appt-notes"
					className={INPUT}
					rows={2}
					placeholder="e.g. Bring insurance card, fasting from midnight"
					value={form.notes}
					onChange={(e) => onChange({notes: e.target.value})}
				/>
			</div>
		</Dialog>
	);
}

function OutcomeDialog({
	form,
	today,
	saving,
	onChange,
	onCancel,
	onSubmit,
}: {
	form: OutcomeForm;
	today: string;
	saving: boolean;
	onChange: (patch: Partial<OutcomeForm>) => void;
	onCancel: () => void;
	onSubmit: (e: React.FormEvent) => void;
}) {
	const a = form.appointment;
	const calledOff = form.status !== '' && form.status !== 'attended';

	return (
		<Dialog
			title="What happened to this appointment?"
			onSubmit={onSubmit}
			onCancel={onCancel}
			saving={saving}
			submitLabel="Save">
			<p className="text-sm text-gray-700">
				{formatDate(a.appointmentDate)} · {formatTime(a.appointmentTime)} · {a.placeName}
				<br />
				<span className="text-gray-500">{a.purpose}</span>
			</p>

			<fieldset>
				<legend className={LABEL}>Outcome</legend>
				<div className="space-y-2">
					{a.allowedOutcomes.map((status) => (
						<label key={status} className="flex items-center gap-2 text-sm">
							<input
								type="radio"
								name="appt-outcome"
								required
								checked={form.status === status}
								onChange={() => onChange({status})}
							/>
							{OUTCOME_ACTIONS[status]}
						</label>
					))}
				</div>
				{a.status === 'scheduled' && !a.allowedOutcomes.includes('attended') && (
					<p className="text-xs text-gray-500 mt-2">
						Attended and Missed become available on the day of the appointment.
					</p>
				)}
			</fieldset>

			{form.status === 'attended' && (
				<div>
					<label htmlFor="appt-note" className={LABEL}>
						Short note (optional)
					</label>
					<textarea
						id="appt-note"
						className={INPUT}
						rows={2}
						placeholder="The after-visit summary goes on file as usual."
						value={form.note}
						onChange={(e) => onChange({note: e.target.value})}
					/>
				</div>
			)}

			{form.status === 'rescheduled' && (
				<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
					<div>
						<label htmlFor="appt-new-date" className={LABEL}>
							New date
						</label>
						<input
							id="appt-new-date"
							type="date"
							className={INPUT}
							required
							min={today}
							value={form.newDate}
							onChange={(e) => onChange({newDate: e.target.value})}
						/>
					</div>
					<div>
						<label htmlFor="appt-new-time" className={LABEL}>
							New time
						</label>
						<input
							id="appt-new-time"
							type="time"
							className={INPUT}
							required
							value={form.newTime}
							onChange={(e) => onChange({newTime: e.target.value})}
						/>
					</div>
				</div>
			)}

			{form.status === 'postponed' && (
				<div>
					<label htmlFor="appt-follow-up" className={LABEL}>
						Find a new date by
					</label>
					<input
						id="appt-follow-up"
						type="date"
						className={INPUT}
						required
						min={today}
						value={form.followUpDate}
						onChange={(e) => onChange({followUpDate: e.target.value})}
					/>
					<p className="text-xs text-gray-500 mt-1">
						A &quot;Find a new date&quot; task is added for the home, due on this day.
					</p>
				</div>
			)}

			{calledOff && (
				<>
					<div>
						<label htmlFor="appt-called-off-by" className={LABEL}>
							{form.status === 'missed' ? 'Why was it missed? Down to' : 'Called off by'}
						</label>
						<select
							id="appt-called-off-by"
							className={INPUT}
							required
							value={form.calledOffBy}
							onChange={(e) => onChange({calledOffBy: e.target.value})}>
							<option value="">Choose…</option>
							{CALLED_OFF_BY.map((c) => (
								<option key={c.key} value={c.key}>
									{c.label}
								</option>
							))}
						</select>
					</div>
					<div>
						<label htmlFor="appt-reason" className={LABEL}>
							Reason
						</label>
						<textarea
							id="appt-reason"
							className={INPUT}
							required
							rows={2}
							placeholder="e.g. Doctor out sick, clinic called to move it"
							value={form.reason}
							onChange={(e) => onChange({reason: e.target.value})}
						/>
					</div>
				</>
			)}
		</Dialog>
	);
}
