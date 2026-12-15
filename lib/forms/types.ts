import {z} from 'zod';

/**
 * Form definitions for paper forms filled in the app (ISP, Fire Evac).
 *
 * One definition drives the editor, server-side validation, the print view and
 * the "changed since last version" diff, so the four can never disagree about
 * which fields exist. Form data is stored as
 * `{ [sectionId]: { [fieldKey]: value } }` in the row's `form_data` column.
 */

export type RatingValue = 'yes' | 'no' | 'na';
export const RATING_VALUES: readonly RatingValue[] = ['yes', 'no', 'na'];

/** Printed text of one Yes/No/N/A item, copied from the paper form. */
export interface RatingItemText {
	number: string;
	term: string;
	description?: string;
	examplesHeading?: string;
	examples?: string[];
	yesText?: string;
	noText?: string;
	noExamples?: string[];
}

interface FieldBase {
	key: string;
	label: string;
	hint?: string;
	/** An instruction printed above this field, as on the paper form
	 *  (e.g. a mid-section "Please describe what support is needed…"). */
	leadIn?: string;
	/** Document layout: the paper form's wording when it differs from the
	 *  on-screen label (e.g. two "Date of Last Visit:" lines the screen must
	 *  tell apart). An empty string prints the answer with no label. */
	printLabel?: string;
	/** Document layout: leave the line off the paper when it has no answer
	 *  (optional extras the template itself does not print). */
	printOnlyIfAnswered?: boolean;
	/** Must be filled before the form can be finalized. */
	requiredToFinalize?: boolean;
}

export interface TextField extends FieldBase {
	kind: 'text' | 'textarea';
	maxLength?: number;
}
export interface DateField extends FieldBase {
	kind: 'date';
}
export interface MonthField extends FieldBase {
	kind: 'month';
}
export interface ChoiceField extends FieldBase {
	kind: 'choice';
	options: {value: string; label: string}[];
}
export interface RatingField extends FieldBase {
	kind: 'rating';
	item: RatingItemText;
}
export interface ListField extends FieldBase {
	kind: 'list';
	itemLabel: string;
	maxItems: number;
	maxLength?: number;
	/** Printed as bullets instead of a numbered list. */
	bulleted?: boolean;
}
export type SimpleField = TextField | DateField | MonthField | ChoiceField;
export interface RepeatField extends FieldBase {
	kind: 'repeat';
	itemLabel: string;
	maxItems: number;
	fields: SimpleField[];
	/** At least this many rows are needed to finalize. */
	minToFinalize?: number;
}

export type FieldDef =
	| TextField
	| DateField
	| MonthField
	| ChoiceField
	| RatingField
	| ListField
	| RepeatField;

export interface SectionDef {
	id: string;
	title: string;
	intro?: string[];
	fields: FieldDef[];
	/** Rendered beneath the fields (e.g. scoring notes on the paper form). */
	footnote?: string[];
	/** Document layout: "Label – answer" instead of "Label: answer". */
	printLabelStyle?: 'dash';
	/** Document layout: print the fields without the section heading. */
	hidePrintTitle?: boolean;
}

export interface FormDef {
	key: string;
	revision: string;
	title: string;
	/** e.g. "F-62373 (Rev. 04/09)" — printed in the page header. */
	formNumber?: string;
	preamble?: string[];
	sections: SectionDef[];
	/**
	 * 'document' prints like a typed county form (letterhead, "LABEL: value"
	 * header lines, bold labels with answers, a name/sign-date table) instead
	 * of the default boxed grid.
	 */
	printLayout?: 'document';
	/** Document layout: lines printed at the top, centred. */
	letterhead?: string[];
	/** Document layout: two month fields of the header printed as one line. */
	printHeaderRange?: {label: string; from: string; to: string};
}

export type FormValue = string | string[] | Record<string, string>[];
export type FormData = Record<string, Record<string, FormValue>>;

const DEFAULT_TEXT_MAX = 500;
const DEFAULT_TEXTAREA_MAX = 8000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export class FormValidationError extends Error {
	constructor(
		message: string,
		public readonly issues: string[] = [message]
	) {
		super(message);
		this.name = 'FormValidationError';
	}
}

function textMax(field: TextField | ListField) {
	if (field.maxLength) return field.maxLength;
	return field.kind === 'textarea' ? DEFAULT_TEXTAREA_MAX : DEFAULT_TEXT_MAX;
}

function simpleFieldSchema(field: SimpleField | RatingField): z.ZodType<string> {
	switch (field.kind) {
		case 'text':
		case 'textarea':
			return z.string().max(textMax(field), `${field.label} is too long`);
		case 'date':
			return z
				.string()
				.refine((v) => v === '' || DATE_RE.test(v), `${field.label} must be a date`);
		case 'month':
			return z
				.string()
				.refine((v) => v === '' || MONTH_RE.test(v), `${field.label} must be a month`);
		case 'choice': {
			const allowed = new Set(['', ...field.options.map((o) => o.value)]);
			return z.string().refine((v) => allowed.has(v), `${field.label} has an invalid choice`);
		}
		case 'rating':
			return z
				.string()
				.refine((v) => v === '' || (RATING_VALUES as readonly string[]).includes(v), {
					message: `Item ${field.item.number} must be Yes, No or N/A`
				});
	}
}

function fieldSchema(field: FieldDef): z.ZodType<FormValue> {
	if (field.kind === 'list') {
		return z
			.array(z.string().max(textMax(field), `${field.label} entry is too long`))
			.max(field.maxItems, `${field.label} has too many entries`);
	}
	if (field.kind === 'repeat') {
		const shape: Record<string, z.ZodType<string>> = {};
		for (const sub of field.fields) shape[sub.key] = simpleFieldSchema(sub).optional() as z.ZodType<string>;
		return z
			.array(z.object(shape).strict())
			.max(field.maxItems, `${field.label} has too many rows`) as z.ZodType<Record<string, string>[]>;
	}
	return simpleFieldSchema(field);
}

/** Zod schema for a draft: every field optional, unknown keys rejected. */
export function buildDraftSchema(def: FormDef) {
	const sections: Record<string, z.ZodType> = {};
	for (const section of def.sections) {
		const fields: Record<string, z.ZodType> = {};
		for (const field of section.fields) fields[field.key] = fieldSchema(field).optional();
		sections[section.id] = z.object(fields).strict().optional();
	}
	return z.object(sections).strict();
}

function trimSimple(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}

/**
 * Validates raw input against the definition and returns a canonical copy:
 * strings trimmed, empty strings, empty list entries, empty repeat rows and
 * empty sections dropped. The same answers therefore always produce the same
 * object, which is what makes the content hash stable.
 */
export function normalizeFormData(def: FormDef, raw: unknown): FormData {
	const parsed = buildDraftSchema(def).safeParse(raw ?? {});
	if (!parsed.success) {
		const issues = parsed.error.issues.map((i) =>
			i.code === 'unrecognized_keys' ? `Unknown field: ${i.keys.join(', ')}` : i.message
		);
		throw new FormValidationError(issues[0] ?? 'Invalid form data', issues);
	}
	const input = parsed.data as Record<string, Record<string, unknown> | undefined>;
	const out: FormData = {};

	for (const section of def.sections) {
		const values = input[section.id];
		if (!values) continue;
		const cleaned: Record<string, FormValue> = {};
		for (const field of section.fields) {
			const value = values[field.key];
			if (value === undefined) continue;
			if (field.kind === 'list') {
				const items = (value as string[]).map(trimSimple).filter(Boolean);
				if (items.length) cleaned[field.key] = items;
			} else if (field.kind === 'repeat') {
				const rows = (value as Record<string, string>[])
					.map((row) => {
						const r: Record<string, string> = {};
						for (const sub of field.fields) {
							const v = trimSimple(row[sub.key]);
							if (v) r[sub.key] = v;
						}
						return r;
					})
					.filter((r) => Object.keys(r).length > 0);
				if (rows.length) cleaned[field.key] = rows;
			} else {
				const v = trimSimple(value);
				if (v) cleaned[field.key] = v;
			}
		}
		if (Object.keys(cleaned).length) out[section.id] = cleaned;
	}
	return out;
}

export function getValue(data: FormData | null | undefined, sectionId: string, key: string) {
	return data?.[sectionId]?.[key];
}

export function getText(data: FormData | null | undefined, sectionId: string, key: string): string {
	const v = getValue(data, sectionId, key);
	return typeof v === 'string' ? v : '';
}

/**
 * Generic finalize checks: every `requiredToFinalize` field filled and every
 * repeat at its `minToFinalize`. Forms add their own rules on top.
 */
export function missingRequiredFields(def: FormDef, data: FormData): string[] {
	const missing: string[] = [];
	for (const section of def.sections) {
		for (const field of section.fields) {
			const value = getValue(data, section.id, field.key);
			if (field.kind === 'repeat') {
				const rows = Array.isArray(value) ? value.length : 0;
				const min = field.minToFinalize ?? (field.requiredToFinalize ? 1 : 0);
				if (rows < min) missing.push(`${section.title}: add at least ${min} ${field.itemLabel.toLowerCase()}`);
				continue;
			}
			if (!field.requiredToFinalize) continue;
			const empty = Array.isArray(value) ? value.length === 0 : !value;
			if (empty) {
				const label = field.kind === 'rating' ? `item ${field.item.number}` : field.label;
				missing.push(`${section.title}: ${label}`);
			}
		}
	}
	return missing;
}

export interface FieldChange {
	sectionId: string;
	sectionTitle: string;
	fieldKey: string;
	label: string;
	before: string;
	after: string;
}

/** Human-readable text for a stored value (used by the diff and print views). */
const MONTH_NAMES = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December'
];

export function displayValue(field: FieldDef, value: FormValue | undefined): string {
	if (value === undefined || value === '') return '';
	if (field.kind === 'choice') {
		return field.options.find((o) => o.value === value)?.label ?? String(value);
	}
	if (field.kind === 'rating') {
		return value === 'yes' ? 'Yes' : value === 'no' ? 'No' : value === 'na' ? 'N/A' : String(value);
	}
	// Stored as ISO strings; shown the way the paper forms are filled in. Parsed by
	// hand rather than through Date so the output never shifts with time zone.
	if (field.kind === 'month' && typeof value === 'string' && /^\d{4}-\d{2}$/.test(value)) {
		const [year, month] = value.split('-').map(Number);
		return `${MONTH_NAMES[month - 1] ?? value} ${year}`;
	}
	if (field.kind === 'date' && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
		const [year, month, day] = value.split('-').map(Number);
		return `${month}/${day}/${year}`;
	}
	if (field.kind === 'list') return (value as string[]).join('\n');
	if (field.kind === 'repeat') {
		return (value as Record<string, string>[])
			.map((row) =>
				field.fields
					.map((sub) => (row[sub.key] ? `${sub.label}: ${displayValue(sub, row[sub.key])}` : ''))
					.filter(Boolean)
					.join(' · ')
			)
			.join('\n');
	}
	return String(value);
}

/**
 * Field-by-field changes between two versions of the same form, in form order.
 * Six-month ISP reviews are mostly unchanged, so this lets staff (and the
 * supervisor before finalizing) read only what moved.
 */
export function diffFormData(
	def: FormDef,
	before: FormData | null | undefined,
	after: FormData | null | undefined
): FieldChange[] {
	const changes: FieldChange[] = [];
	for (const section of def.sections) {
		for (const field of section.fields) {
			const b = displayValue(field, getValue(before, section.id, field.key));
			const a = displayValue(field, getValue(after, section.id, field.key));
			if (a !== b) {
				changes.push({
					sectionId: section.id,
					sectionTitle: section.title,
					fieldKey: field.key,
					label: field.kind === 'rating' ? `${field.item.number} ${field.item.term}` : field.label,
					before: b,
					after: a
				});
			}
		}
	}
	return changes;
}

/** Share of fields with any answer, per section — drives the editor's nav badges. */
export function sectionProgress(def: FormDef, data: FormData | null | undefined) {
	return def.sections.map((section) => {
		const total = section.fields.length;
		const filled = section.fields.filter((f) => {
			const v = getValue(data, section.id, f.key);
			return Array.isArray(v) ? v.length > 0 : !!v;
		}).length;
		return {sectionId: section.id, filled, total};
	});
}
