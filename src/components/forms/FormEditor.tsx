'use client';

import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AlertTriangle, Check, ChevronDown, Loader2, Plus, Printer, Trash2, X} from 'lucide-react';
import {
	diffFormData,
	getValue,
	sectionProgress,
	type FieldDef,
	type FormData,
	type FormDef,
	type FormValue,
	type RatingField,
	type SimpleField
} from '@/lib/forms/types';

export type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

export interface FormEditorProps {
	def: FormDef;
	initialData: FormData;
	readOnly: boolean;
	title: string;
	subtitle?: string;
	/** Badge next to the title, e.g. "Draft" / "Final · v3". */
	statusBadge?: {label: string; tone: 'draft' | 'final' | 'warn'};
	onClose: () => void;
	/** Autosave target. Omit for read-only views. */
	onSave?: (data: FormData) => Promise<void>;
	/** Client-side preview of the server's finalize rules. */
	finalizeProblems?: (data: FormData) => string[];
	onFinalize?: (data: FormData) => Promise<void>;
	finalizeLabel?: string;
	finalizeConfirm?: string;
	onPrint?: (data: FormData) => void;
	onDiscard?: () => Promise<void>;
	/** Shows "What changed since …" for new versions started from an older one. */
	compareTo?: {label: string; data: FormData} | null;
	/** Rendered above the first section (e.g. version label / effective date). */
	topSlot?: React.ReactNode;
	/** Rendered under the form (e.g. the signatures panel). */
	children?: React.ReactNode;
}

const AUTOSAVE_MS = 1200;

const inputClass =
	'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:bg-gray-50 disabled:text-gray-700';
const btn =
	'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:pointer-events-none disabled:opacity-50';
const btnPrimary = `${btn} bg-blue-600 text-white hover:bg-blue-700`;
const btnSecondary = `${btn} border border-gray-300 bg-white text-gray-800 hover:bg-gray-50`;

function setIn(data: FormData, sectionId: string, key: string, value: FormValue | undefined): FormData {
	const section = {...(data[sectionId] ?? {})};
	if (value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) delete section[key];
	else section[key] = value;
	const next = {...data, [sectionId]: section};
	if (Object.keys(section).length === 0) delete next[sectionId];
	return next;
}

function SegmentedChoice({
	value,
	options,
	onChange,
	disabled,
	label
}: {
	value: string;
	options: {value: string; label: string}[];
	onChange: (v: string) => void;
	disabled: boolean;
	label: string;
}) {
	return (
		<div role="radiogroup" aria-label={label} className="inline-flex overflow-hidden rounded-md border border-gray-300 bg-white">
			{options.map((o, i) => {
				const active = value === o.value;
				return (
					<button
						key={o.value}
						type="button"
						role="radio"
						aria-checked={active}
						disabled={disabled}
						onClick={() => onChange(active ? '' : o.value)}
						className={`min-w-14 px-3 py-1.5 text-sm font-medium transition-colors ${i > 0 ? 'border-l border-gray-300' : ''} ${
							active ? 'bg-blue-600 text-white' : 'text-gray-700 hover:bg-gray-50'
						} disabled:cursor-default`}
					>
						{o.label}
					</button>
				);
			})}
		</div>
	);
}

const RATING_OPTIONS = [
	{value: 'yes', label: 'Yes'},
	{value: 'no', label: 'No'},
	{value: 'na', label: 'N/A'}
];

function RatingRow({field, value, onChange, disabled}: {field: RatingField; value: string; onChange: (v: string) => void; disabled: boolean}) {
	const it = field.item;
	const hasMore = !!(it.examples?.length || it.noText || it.noExamples?.length);
	return (
		<div className={`rounded-lg border p-3 ${value ? 'border-gray-200 bg-white' : 'border-amber-200 bg-amber-50/40'}`}>
			<div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
				<div className="min-w-0 text-sm text-gray-800">
					<div className="font-semibold text-gray-900">
						{it.number}. {it.term}
					</div>
					{it.description && <p className="mt-1">{it.description}</p>}
					{it.yesText && <p className="mt-1">{it.yesText}</p>}
					{hasMore && (
						<details className="mt-1.5 text-gray-600">
							<summary className="cursor-pointer select-none text-xs font-medium text-blue-700">Show examples and scoring notes</summary>
							{it.examplesHeading && <p className="mt-1 text-xs uppercase tracking-wide">{it.examplesHeading}</p>}
							{it.examples && (
								<ul className="ml-4 mt-1 list-disc space-y-0.5">
									{it.examples.map((x) => (
										<li key={x}>{x}</li>
									))}
								</ul>
							)}
							{it.noText && <p className="mt-1">{it.noText}</p>}
							{it.noExamples && (
								<ul className="ml-4 mt-1 list-disc space-y-0.5">
									{it.noExamples.map((x) => (
										<li key={x}>{x}</li>
									))}
								</ul>
							)}
						</details>
					)}
				</div>
				<div className="shrink-0">
					<SegmentedChoice value={value} options={RATING_OPTIONS} onChange={onChange} disabled={disabled} label={`${it.number} ${it.term}`} />
				</div>
			</div>
		</div>
	);
}

function SimpleInput({field, value, onChange, disabled, id}: {field: SimpleField; value: string; onChange: (v: string) => void; disabled: boolean; id: string}) {
	if (field.kind === 'textarea') {
		return (
			<textarea
				id={id}
				className={`${inputClass} min-h-[84px] resize-y`}
				value={value}
				disabled={disabled}
				onChange={(ev) => onChange(ev.target.value)}
				maxLength={field.maxLength ?? 8000}
				rows={Math.min(12, Math.max(3, value.split('\n').length + 1))}
			/>
		);
	}
	if (field.kind === 'choice') {
		if (field.options.length <= 3) {
			return <SegmentedChoice value={value} options={field.options} onChange={onChange} disabled={disabled} label={field.label} />;
		}
		return (
			<select id={id} className={inputClass} value={value} disabled={disabled} onChange={(ev) => onChange(ev.target.value)}>
				<option value="">Select…</option>
				{field.options.map((o) => (
					<option key={o.value} value={o.value}>
						{o.label}
					</option>
				))}
			</select>
		);
	}
	return (
		<input
			id={id}
			type={field.kind === 'date' ? 'date' : field.kind === 'month' ? 'month' : 'text'}
			className={inputClass}
			value={value}
			disabled={disabled}
			maxLength={field.kind === 'text' ? field.maxLength ?? 500 : undefined}
			onChange={(ev) => onChange(ev.target.value)}
		/>
	);
}

function FieldBlock({
	sectionId,
	field,
	data,
	update,
	disabled
}: {
	sectionId: string;
	field: FieldDef;
	data: FormData;
	update: (sectionId: string, key: string, value: FormValue | undefined) => void;
	disabled: boolean;
}) {
	const id = `f-${sectionId}-${field.key}`;
	const value = getValue(data, sectionId, field.key);

	if (field.kind === 'rating') {
		return <RatingRow field={field} value={(value as string) ?? ''} disabled={disabled} onChange={(v) => update(sectionId, field.key, v)} />;
	}

	const label = (
		<>
			{field.leadIn && <p className="mb-3 border-t border-gray-100 pt-3 text-sm font-semibold text-gray-700">{field.leadIn}</p>}
			<label htmlFor={field.kind === 'repeat' || field.kind === 'list' ? undefined : id} className="mb-1 block text-sm font-medium text-gray-800">
				{field.label}
				{field.requiredToFinalize && <span className="ml-0.5 text-red-600" aria-hidden>*</span>}
				{field.hint && <span className="ml-2 font-normal text-gray-500">{field.hint}</span>}
			</label>
		</>
	);

	if (field.kind === 'list') {
		const items = Array.isArray(value) ? (value as string[]) : [];
		const rows = disabled ? items : [...items, ''];
		return (
			<div>
				{label}
				<ol className="space-y-2">
					{rows.map((item, i) => (
						<li key={i} className="flex items-center gap-2">
							<span className="w-6 shrink-0 text-right text-sm text-gray-500">{field.bulleted ? '•' : `${i + 1}.`}</span>
							<input
								className={inputClass}
								value={item}
								disabled={disabled}
								aria-label={`${field.itemLabel} ${i + 1}`}
								placeholder={i === items.length ? `Add ${field.itemLabel.toLowerCase()}…` : undefined}
								onChange={(ev) => {
									const next = [...items];
									next[i] = ev.target.value;
									update(sectionId, field.key, next.filter((x, j) => x !== '' || j < next.length - 1));
								}}
							/>
							{!disabled && i < items.length && (
								<button
									type="button"
									className="rounded p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
									aria-label={`Remove ${field.itemLabel.toLowerCase()} ${i + 1}`}
									onClick={() => update(sectionId, field.key, items.filter((_, j) => j !== i))}
								>
									<Trash2 className="h-4 w-4" />
								</button>
							)}
						</li>
					))}
				</ol>
			</div>
		);
	}

	if (field.kind === 'repeat') {
		const rows = Array.isArray(value) ? (value as Record<string, string>[]) : [];
		const setRow = (i: number, key: string, v: string) => {
			const next = rows.map((r) => ({...r}));
			next[i] = {...next[i], [key]: v};
			update(sectionId, field.key, next);
		};
		return (
			<div>
				{label}
				<div className="space-y-3">
					{rows.map((row, i) => (
						<div key={i} className="rounded-lg border border-gray-200 bg-gray-50/60 p-3">
							<div className="mb-2 flex items-center justify-between">
								<span className="text-xs font-semibold uppercase tracking-wide text-gray-500">
									{field.itemLabel} {i + 1}
								</span>
								{!disabled && (
									<button
										type="button"
										className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-gray-500 hover:bg-red-50 hover:text-red-600"
										onClick={() => update(sectionId, field.key, rows.filter((_, j) => j !== i))}
									>
										<Trash2 className="h-3.5 w-3.5" /> Remove
									</button>
								)}
							</div>
							<div className="grid gap-3 sm:grid-cols-2">
								{field.fields.map((sub) => (
									<div key={sub.key} className={sub.kind === 'textarea' ? 'sm:col-span-2' : ''}>
										<label htmlFor={`${id}-${i}-${sub.key}`} className="mb-1 block text-xs font-medium text-gray-700">
											{sub.label}
										</label>
										<SimpleInput
											id={`${id}-${i}-${sub.key}`}
											field={sub}
											value={row[sub.key] ?? ''}
											disabled={disabled}
											onChange={(v) => setRow(i, sub.key, v)}
										/>
									</div>
								))}
							</div>
						</div>
					))}
					{rows.length === 0 && disabled && <p className="text-sm text-gray-500">None listed.</p>}
					{!disabled && rows.length < field.maxItems && (
						<button type="button" className={btnSecondary} onClick={() => update(sectionId, field.key, [...rows, {}])}>
							<Plus className="h-4 w-4" /> Add {field.itemLabel.toLowerCase()}
						</button>
					)}
				</div>
			</div>
		);
	}

	return (
		<div>
			{label}
			<SimpleInput id={id} field={field} value={(value as string) ?? ''} disabled={disabled} onChange={(v) => update(sectionId, field.key, v)} />
		</div>
	);
}

function SaveIndicator({state, savedAt, onRetry}: {state: SaveState; savedAt: Date | null; onRetry: () => void}) {
	if (state === 'saving' || state === 'dirty')
		return (
			<span className="inline-flex items-center gap-1.5 text-xs text-gray-500" aria-live="polite">
				<Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…
			</span>
		);
	if (state === 'error')
		return (
			<button type="button" onClick={onRetry} className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 hover:underline" aria-live="assertive">
				<AlertTriangle className="h-3.5 w-3.5" /> Not saved — retry
			</button>
		);
	if (state === 'saved' && savedAt)
		return (
			<span className="inline-flex items-center gap-1.5 text-xs text-gray-500" aria-live="polite">
				<Check className="h-3.5 w-3.5 text-green-600" /> Saved {savedAt.toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'})}
			</span>
		);
	return null;
}

export default function FormEditor(props: FormEditorProps) {
	const {def, readOnly, onSave} = props;
	const [data, setData] = useState<FormData>(props.initialData);
	const [saveState, setSaveState] = useState<SaveState>('idle');
	const [savedAt, setSavedAt] = useState<Date | null>(null);
	const [finalizing, setFinalizing] = useState(false);
	const [showProblems, setShowProblems] = useState(false);
	const [activeSection, setActiveSection] = useState(def.sections[0]?.id);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const latest = useRef(data);
	const inflight = useRef<Promise<void> | null>(null);
	const scroller = useRef<HTMLDivElement>(null);

	const save = useCallback(async () => {
		if (!onSave) return;
		if (timer.current) {
			clearTimeout(timer.current);
			timer.current = null;
		}
		if (inflight.current) await inflight.current.catch(() => {});
		const snapshot = latest.current;
		setSaveState('saving');
		const p = onSave(snapshot)
			.then(() => {
				if (latest.current === snapshot) setSaveState('saved');
				else setSaveState('dirty');
				setSavedAt(new Date());
			})
			.catch((err) => {
				setSaveState('error');
				throw err;
			})
			.finally(() => {
				inflight.current = null;
			});
		inflight.current = p;
		await p;
	}, [onSave]);

	const update = useCallback(
		(sectionId: string, key: string, value: FormValue | undefined) => {
			if (readOnly) return;
			setData((prev) => {
				const next = setIn(prev, sectionId, key, value);
				latest.current = next;
				return next;
			});
			setSaveState('dirty');
			if (timer.current) clearTimeout(timer.current);
			timer.current = setTimeout(() => void save().catch(() => {}), AUTOSAVE_MS);
		},
		[readOnly, save]
	);

	// Warn before leaving with unsaved edits.
	useEffect(() => {
		const handler = (ev: BeforeUnloadEvent) => {
			if (saveState === 'dirty' || saveState === 'saving' || saveState === 'error') {
				ev.preventDefault();
			}
		};
		window.addEventListener('beforeunload', handler);
		return () => window.removeEventListener('beforeunload', handler);
	}, [saveState]);

	useEffect(() => () => {
		if (timer.current) clearTimeout(timer.current);
	}, []);

	// Highlight the section in view.
	useEffect(() => {
		const root = scroller.current;
		if (!root) return;
		const obs = new IntersectionObserver(
			(entries) => {
				const visible = entries.filter((en) => en.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
				if (visible[0]) setActiveSection(visible[0].target.id.replace(/^sec-/, ''));
			},
			{root, rootMargin: '0px 0px -70% 0px'}
		);
		def.sections.forEach((s) => {
			const el = root.querySelector(`#sec-${CSS.escape(s.id)}`);
			if (el) obs.observe(el);
		});
		return () => obs.disconnect();
	}, [def]);

	const progress = useMemo(() => sectionProgress(def, data), [def, data]);
	const problems = useMemo(() => (props.finalizeProblems ? props.finalizeProblems(data) : []), [props, data]);
	const changes = useMemo(() => (props.compareTo ? diffFormData(def, props.compareTo.data, data) : []), [def, props.compareTo, data]);

	const close = async () => {
		if (!readOnly && (saveState === 'dirty' || saveState === 'error')) {
			try {
				await save();
			} catch {
				if (!window.confirm('Your latest changes could not be saved. Close anyway?')) return;
			}
		}
		props.onClose();
	};

	const finalize = async () => {
		if (!props.onFinalize) return;
		if (problems.length) {
			setShowProblems(true);
			return;
		}
		if (props.finalizeConfirm && !window.confirm(props.finalizeConfirm)) return;
		setFinalizing(true);
		try {
			await save();
			await props.onFinalize(latest.current);
		} catch {
			// The caller reports server errors (e.g. with a toast).
		} finally {
			setFinalizing(false);
		}
	};

	const jump = (id: string) => {
		scroller.current?.querySelector(`#sec-${CSS.escape(id)}`)?.scrollIntoView({behavior: 'smooth', block: 'start'});
	};

	const badgeTone =
		props.statusBadge?.tone === 'final'
			? 'bg-green-50 text-green-700 ring-green-600/20'
			: props.statusBadge?.tone === 'warn'
				? 'bg-red-50 text-red-700 ring-red-600/20'
				: 'bg-amber-50 text-amber-800 ring-amber-600/20';

	return (
		<div className="fixed inset-0 z-50 flex flex-col bg-gray-50" role="dialog" aria-modal="true" aria-label={props.title}>
			{/* Top bar */}
			<header className="flex flex-wrap items-center gap-3 border-b border-gray-200 bg-white px-4 py-3 sm:px-6">
				<div className="min-w-0 flex-1">
					<div className="flex flex-wrap items-center gap-2">
						<h2 className="truncate text-lg font-semibold text-gray-900">{props.title}</h2>
						{props.statusBadge && (
							<span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${badgeTone}`}>
								{props.statusBadge.label}
							</span>
						)}
					</div>
					{props.subtitle && <p className="truncate text-sm text-gray-500">{props.subtitle}</p>}
				</div>
				{!readOnly && <SaveIndicator state={saveState} savedAt={savedAt} onRetry={() => void save().catch(() => {})} />}
				<div className="flex items-center gap-2">
					{props.onDiscard && !readOnly && (
						<button
							type="button"
							className={`${btn} text-red-600 hover:bg-red-50`}
							onClick={async () => {
								if (!window.confirm('Discard this draft? This cannot be undone.')) return;
								if (timer.current) clearTimeout(timer.current);
								await props.onDiscard?.();
							}}
						>
							<Trash2 className="h-4 w-4" /> Discard draft
						</button>
					)}
					{props.onPrint && (
						<button type="button" className={btnSecondary} onClick={() => props.onPrint?.(latest.current)}>
							<Printer className="h-4 w-4" /> Print / PDF
						</button>
					)}
					{props.onFinalize && !readOnly && (
						<button type="button" className={btnPrimary} onClick={() => void finalize()} disabled={finalizing}>
							{finalizing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
							{props.finalizeLabel ?? 'Finalize'}
						</button>
					)}
					<button type="button" onClick={() => void close()} className="rounded-full p-2 text-gray-500 hover:bg-gray-100" aria-label="Close">
						<X className="h-5 w-5" />
					</button>
				</div>
			</header>

			{showProblems && problems.length > 0 && (
				<div className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:px-6" role="alert">
					<div className="flex items-start justify-between gap-4">
						<div>
							<p className="font-semibold">Finish these before finalizing ({problems.length}):</p>
							<ul className="mt-1 max-h-32 list-disc overflow-y-auto pl-5">
								{problems.map((p) => (
									<li key={p}>{p}</li>
								))}
							</ul>
						</div>
						<button type="button" className="text-amber-800 hover:underline" onClick={() => setShowProblems(false)}>
							Hide
						</button>
					</div>
				</div>
			)}

			<div className="flex min-h-0 flex-1">
				{/* Section nav */}
				<nav className="hidden w-64 shrink-0 overflow-y-auto border-r border-gray-200 bg-white p-3 lg:block" aria-label="Form sections">
					<ol className="space-y-0.5">
						{def.sections.map((s, i) => {
							const p = progress[i];
							const done = p.total > 0 && p.filled === p.total;
							return (
								<li key={s.id}>
									<button
										type="button"
										onClick={() => jump(s.id)}
										className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm ${
											activeSection === s.id ? 'bg-blue-50 font-medium text-blue-800' : 'text-gray-700 hover:bg-gray-50'
										}`}
									>
										<span className="min-w-0 truncate">{s.title}</span>
										<span className={`shrink-0 text-xs tabular-nums ${done ? 'text-green-600' : 'text-gray-400'}`}>
											{done ? <Check className="h-3.5 w-3.5" /> : `${p.filled}/${p.total}`}
										</span>
									</button>
								</li>
							);
						})}
					</ol>
				</nav>

				{/* Form body */}
				<div ref={scroller} className="min-w-0 flex-1 overflow-y-auto">
					<div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
						<div className="lg:hidden">
							<label className="sr-only" htmlFor="jump-to">
								Jump to section
							</label>
							<select id="jump-to" className={inputClass} value={activeSection} onChange={(ev) => jump(ev.target.value)}>
								{def.sections.map((s) => (
									<option key={s.id} value={s.id}>
										{s.title}
									</option>
								))}
							</select>
						</div>

						{props.topSlot}

						{props.compareTo && (
							<details className="rounded-lg border border-blue-200 bg-blue-50/60 p-4 text-sm" open={changes.length > 0 && changes.length <= 8}>
								<summary className="flex cursor-pointer items-center gap-2 font-medium text-blue-900">
									<ChevronDown className="h-4 w-4" />
									{changes.length === 0
										? `No changes yet from ${props.compareTo.label}`
										: `${changes.length} change${changes.length === 1 ? '' : 's'} from ${props.compareTo.label}`}
								</summary>
								{changes.length > 0 && (
									<ul className="mt-3 space-y-2">
										{changes.map((c) => (
											<li key={`${c.sectionId}.${c.fieldKey}`} className="rounded-md bg-white p-2.5 shadow-sm">
												<button type="button" className="text-left font-medium text-gray-900 hover:underline" onClick={() => jump(c.sectionId)}>
													{c.sectionTitle} — {c.label}
												</button>
												<div className="mt-1 grid gap-2 sm:grid-cols-2">
													<div className="whitespace-pre-wrap rounded bg-red-50 px-2 py-1 text-red-900 line-through decoration-red-300">{c.before || '(blank)'}</div>
													<div className="whitespace-pre-wrap rounded bg-green-50 px-2 py-1 text-green-900">{c.after || '(blank)'}</div>
												</div>
											</li>
										))}
									</ul>
								)}
							</details>
						)}

						{def.preamble && (
							<details className="rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-700">
								<summary className="cursor-pointer font-medium text-gray-900">About this form</summary>
								{def.preamble.map((p) => (
									<p key={p} className="mt-2">
										{p}
									</p>
								))}
							</details>
						)}

						{def.sections.map((section) => (
							<section key={section.id} id={`sec-${section.id}`} className="scroll-mt-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
								<h3 className="text-base font-semibold text-gray-900">{section.title}</h3>
								{section.intro?.map((p) => (
									<p key={p} className="mt-1 text-sm text-gray-600">
										{p}
									</p>
								))}
								<div className={`mt-4 ${section.fields.every((f) => f.kind === 'rating') ? 'space-y-2' : 'grid gap-4 sm:grid-cols-2'}`}>
									{section.fields.map((field) => (
										<div
											key={field.key}
											className={
												field.kind === 'rating' || field.kind === 'textarea' || field.kind === 'repeat' || field.kind === 'list' ? 'sm:col-span-2' : ''
											}
										>
											<FieldBlock sectionId={section.id} field={field} data={data} update={update} disabled={readOnly} />
										</div>
									))}
								</div>
								{section.footnote?.map((p) => (
									<p key={p} className="mt-3 text-xs text-gray-500">
										{p}
									</p>
								))}
							</section>
						))}

						{props.children}
						<div className="h-16" />
					</div>
				</div>
			</div>
		</div>
	);
}
