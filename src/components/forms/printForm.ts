// src/components/forms/printForm.ts
//
// Pure HTML builder for forms filled in the app (ISP, Fire Evac), laid out
// like the paper originals, plus the print trigger. Signed ISPs get their
// signatures in the participants table and a Signature Certificate page.

import {escapePrintHtml, printDocument} from '../shared/printDocument';
import {
	displayValue,
	getValue,
	type FieldDef,
	type FormData,
	type FormDef,
	type RatingField,
	type SectionDef
} from '@/lib/forms/types';

const LOGO_URL = '/el-elyon-logo.svg';

export interface PrintSignature {
	/** Row in the ISP's participants list this request was made for. */
	participantIndex: number | null;
	signerName: string;
	roleLabel: string;
	required: boolean;
	method: 'in_person' | 'remote';
	status: 'pending' | 'signed' | 'declined' | 'voided';
	signedAt: string | null;
	signatureImage: string | null;
	typedSignature: string | null;
	/** e.g. "Signed in person, facilitated by A. Supervisor" / "Email code to g***@example.com verified" */
	verification: string;
	ipAddress: string | null;
	declineReason: string | null;
}

export interface FormPrintInput {
	def: FormDef;
	data: FormData;
	/** e.g. "Version 3 · Final" */
	statusLine: string;
	finalizedBy?: string | null;
	finalizedAt?: string | null;
	contentHash?: string | null;
	integrity?: 'ok' | 'altered' | 'unsealed';
	signatures?: PrintSignature[];
	/** Injectable for tests. */
	formatDateTime?: (iso: string) => string;
}

const e = escapePrintHtml;

/**
 * Screen-only styles. The same HTML is shown in a frame (signing page,
 * inspector viewer) before anyone prints it, and @page margins only apply on
 * paper, so on screen it is laid out as a white letter-size page with margins.
 * Printing is unaffected.
 */
const SCREEN_CSS = `
		@media screen {
			html { background: #eef0f3; }
			body { max-width: 216mm; margin: 6mm auto; padding: 14mm 16mm; background: #fff; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.15); }
		}
		@media screen and (max-width: 640px) {
			html { background: #fff; }
			body { margin: 0; padding: 5mm 4mm; box-shadow: none; }
		}`;

function defaultFormat(iso: string) {
	return new Date(iso).toLocaleString(undefined, {
		year: 'numeric',
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit'
	});
}

/** Plain text with paragraphs and "- " bullets, escaped. */
function richText(text: string): string {
	if (!text) return '<span class="empty">—</span>';
	return text
		.split(/\n{2,}/)
		.map((block) => {
			const lines = block.split('\n');
			if (lines.every((l) => /^\s*[-•]\s+/.test(l))) {
				return `<ul>${lines.map((l) => `<li>${e(l.replace(/^\s*[-•]\s+/, ''))}</li>`).join('')}</ul>`;
			}
			return `<p>${lines.map((l) => e(l)).join('<br/>')}</p>`;
		})
		.join('');
}

function box(checked: boolean) {
	return `<span class="box">${checked ? '&#10003;' : ''}</span>`;
}

function ratingItemHtml(field: RatingField) {
	const it = field.item;
	const parts: string[] = [`<div class="term"><b>${e(it.number)}. ${e(it.term)}</b></div>`];
	if (it.description) parts.push(`<div>${e(it.description)}</div>`);
	if (it.yesText) parts.push(`<div>${e(it.yesText)}</div>`);
	if (it.examples?.length) {
		if (it.examplesHeading) parts.push(`<div class="eh">${e(it.examplesHeading)}</div>`);
		parts.push(`<ul>${it.examples.map((x) => `<li>${e(x)}</li>`).join('')}</ul>`);
	}
	if (it.noText) parts.push(`<div>${e(it.noText)}</div>`);
	if (it.noExamples?.length) parts.push(`<ul>${it.noExamples.map((x) => `<li>${e(x)}</li>`).join('')}</ul>`);
	return parts.join('');
}

function ratingSectionHtml(section: SectionDef, data: FormData) {
	const rows = section.fields
		.filter((f): f is RatingField => f.kind === 'rating')
		.map((f) => {
			const v = getValue(data, section.id, f.key);
			return `<tr>
				<td class="ck">${box(v === 'yes')}</td>
				<td class="ck">${box(v === 'no')}</td>
				<td class="ck">${box(v === 'na')}</td>
				<td class="item">${ratingItemHtml(f)}</td>
			</tr>`;
		})
		.join('');
	return `<table class="rating">
		<thead><tr><th class="ck">Yes</th><th class="ck">No</th><th class="ck">N/A</th><th></th></tr></thead>
		<tbody>${rows}</tbody>
	</table>`;
}

function repeatTableHtml(field: Extract<FieldDef, {kind: 'repeat'}>, value: unknown, extraCols: string[] = []) {
	const rows = Array.isArray(value) ? (value as Record<string, string>[]) : [];
	const head = field.fields.map((s) => `<th>${e(s.label)}</th>`).join('') + extraCols.map((c) => `<th>${e(c)}</th>`).join('');
	const body = rows.length
		? rows
				.map(
					(row) =>
						`<tr>${field.fields.map((s) => `<td>${richText(displayValue(s, row[s.key]))}</td>`).join('')}</tr>`
				)
				.join('')
		: `<tr><td colspan="${field.fields.length + extraCols.length}" class="empty">None listed</td></tr>`;
	return `<table class="grid"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function fieldsSectionHtml(section: SectionDef, data: FormData) {
	return section.fields
		.map((field) => {
			const value = getValue(data, section.id, field.key);
			if (field.kind === 'repeat') {
				return `<div class="field"><div class="label">${e(field.label)}</div>${repeatTableHtml(field, value)}</div>`;
			}
			if (field.kind === 'list') {
				const items = Array.isArray(value) ? (value as string[]) : [];
				return `<div class="field"><div class="label">${e(field.label)}</div>${
					items.length ? `<ol>${items.map((i) => `<li>${e(i)}</li>`).join('')}</ol>` : '<span class="empty">—</span>'
				}</div>`;
			}
			return `<div class="field"><div class="label">${e(field.label)}</div><div class="value">${richText(
				displayValue(field, value)
			)}</div></div>`;
		})
		.join('');
}

function headerGridHtml(section: SectionDef, data: FormData) {
	const cells = section.fields
		.map(
			(f) =>
				`<div class="cell"><div class="cl">${e(f.label)}</div><div class="cv">${e(displayValue(f, getValue(data, section.id, f.key))) || '&nbsp;'}</div></div>`
		)
		.join('');
	return `<div class="hgrid">${cells}</div>`;
}

function participantsHtml(section: SectionDef, data: FormData, input: FormPrintInput, fmt: (iso: string) => string) {
	const people = (getValue(data, section.id, 'people') as Record<string, string>[] | undefined) ?? [];
	const sigs = input.signatures ?? [];
	const roleField = section.fields[0].kind === 'repeat' ? section.fields[0].fields.find((f) => f.key === 'role') : undefined;
	const rows = people
		.map((p, index) => {
			const sig = sigs.find((s) => s.status === 'signed' && s.participantIndex === index);
			const mark = sig
				? sig.signatureImage
					? `<img class="sig" src="${e(sig.signatureImage)}" alt="Signature of ${e(p.name)}" />`
					: `<span class="typed">${e(sig.typedSignature ?? '')}</span>`
				: '';
			return `<tr>
				<td>${e(p.name ?? '')}</td>
				<td>${e(roleField ? displayValue(roleField, p.role) : p.role ?? '')}</td>
				<td class="sigcell">${mark}${sig ? '<span class="sub">Signed electronically</span>' : ''}</td>
				<td class="nowrap">${sig?.signedAt ? e(fmt(sig.signedAt)) : ''}</td>
			</tr>`;
		})
		.join('');
	return `<p class="agree">By signing below, each participant agrees with this Individual Support Plan.</p>
	<table class="grid parts">
		<thead><tr><th>Name</th><th>Role</th><th>Signature</th><th>Date</th></tr></thead>
		<tbody>${rows || '<tr><td colspan="4" class="empty">No participants listed</td></tr>'}</tbody>
	</table>`;
}

/** A pending row has no method yet unless a link went out; in-person is only the storage default. */
function methodLabel(s: PrintSignature) {
	if (s.method === 'remote') return 'Remote link';
	return s.status === 'pending' ? '' : 'In person';
}

function certificateHtml(input: FormPrintInput, fmt: (iso: string) => string) {
	const sigs = (input.signatures ?? []).filter((s) => s.status !== 'pending');
	const pending = (input.signatures ?? []).filter((s) => s.status === 'pending');
	if (!sigs.length && !pending.length) return '';
	const row = (s: PrintSignature) => `<tr>
		<td><b>${e(s.signerName)}</b><span class="sub">${e(s.roleLabel)}${s.required ? '' : ' (optional)'}</span></td>
		<td>${e(s.status === 'signed' ? 'Signed' : s.status === 'declined' ? 'Declined' : s.status === 'voided' ? 'Voided' : 'Pending')}${
			s.declineReason ? `<span class="sub">${e(s.declineReason)}</span>` : ''
		}</td>
		<td class="nowrap">${s.signedAt ? e(fmt(s.signedAt)) : ''}</td>
		<td>${e(methodLabel(s))}<span class="sub">${e(s.verification)}</span></td>
		<td class="nowrap">${e(s.ipAddress ?? '')}</td>
	</tr>`;
	return `<section class="cert">
		<h2>Signature Certificate</h2>
		<p>Each signature below was made electronically against the exact content of this document, identified by the fingerprint shown. Signers consented to sign electronically (Wis. Stat. ch. 137) before signing.</p>
		<table class="grid">
			<thead><tr><th>Signer</th><th>Status</th><th>Date and time</th><th>Method and verification</th><th>IP address</th></tr></thead>
			<tbody>${[...sigs, ...pending].map(row).join('')}</tbody>
		</table>
		<p class="hash">Document fingerprint (SHA-256): <code>${e(input.contentHash ?? '')}</code></p>
		${
			input.integrity === 'altered'
				? '<p class="alert">WARNING: the stored content no longer matches this fingerprint. Treat this copy as unverified.</p>'
				: input.integrity === 'ok'
					? '<p class="ok">Content verified against the fingerprint when this copy was printed.</p>'
					: ''
		}
	</section>`;
}

// ---------------------------------------------------------------------------
// Document layout: prints like the county's typed template (letterhead,
// "INDIVIDUAL: …" lines, bold labels with their answers, NAME/SIGN-DATE table)
// ---------------------------------------------------------------------------

/** One row of a list as a typed line: "Podiatry – Clinic, 555-0100, last visit 5/4/2026". */
function docRowHtml(field: Extract<FieldDef, {kind: 'repeat'}>, row: Record<string, string>): string {
	const parts = field.fields
		.map((sub) => {
			const v = displayValue(sub, row[sub.key]);
			if (!v) return '';
			const l = sub.printLabel ?? sub.label;
			return l ? `${e(l)} ${e(v)}` : e(v);
		})
		.filter(Boolean);
	// The first column names the row (e.g. the type of care), so it leads in bold.
	const first = displayValue(field.fields[0], row[field.fields[0].key]);
	if (!first) return parts.join(', ');
	const rest = parts.slice(1);
	return `<b>${e(first)}</b>${rest.length ? ` – ${rest.join(', ')}` : ''}`;
}

/** "Label – answer" / "Label: answer", or the label alone above a longer answer. */
function docFieldHtml(section: SectionDef, field: FieldDef, data: FormData): string {
	const value = getValue(data, section.id, field.key);
	const lead = field.leadIn ? `<p class="b">${e(field.leadIn)}</p>` : '';
	const labelText = field.printLabel ?? field.label;
	const label = labelText ? `<b>${e(labelText)}</b>` : '';

	if (field.kind === 'list') {
		const items = Array.isArray(value) ? (value as string[]) : [];
		const tag = field.bulleted ? 'ul' : 'ol';
		return `${lead}<div class="df"><p>${label}</p>${
			items.length ? `<${tag}>${items.map((i) => `<li>${e(i)}</li>`).join('')}</${tag}>` : ''
		}</div>`;
	}
	if (field.kind === 'repeat') {
		const rows = Array.isArray(value) ? (value as Record<string, string>[]) : [];
		return `${lead}<div class="df"><p>${label}</p>${
			rows.length ? `<ul class="rows">${rows.map((r) => `<li>${docRowHtml(field, r)}</li>`).join('')}</ul>` : ''
		}</div>`;
	}

	const text = displayValue(field, value);
	if (!text && field.printOnlyIfAnswered) return '';
	if (!labelText) return text ? `${lead}<div class="df"><div class="dv">${richText(text)}</div></div>` : '';
	const endsWithMark = /[:?.]$/.test(labelText.trim());
	const sep = endsWithMark ? ' ' : section.printLabelStyle === 'dash' ? ' – ' : ': ';
	if (!text) return `${lead}<div class="df"><p>${label}</p></div>`;
	// Short single-paragraph answers sit on the label's line, as typed on the template.
	if (!text.includes('\n') && labelText.length <= 90) {
		return `${lead}<div class="df"><p>${label}${e(sep)}${e(text)}</p></div>`;
	}
	return `${lead}<div class="df"><p>${label}</p><div class="dv">${richText(text)}</div></div>`;
}

function docHeaderHtml(def: FormDef, section: SectionDef, data: FormData): string {
	const range = def.printHeaderRange;
	return section.fields
		.map((f) => {
			if (range && f.key === range.to) return '';
			if (range && f.key === range.from) {
				const toField = section.fields.find((x) => x.key === range.to);
				const from = displayValue(f, getValue(data, section.id, range.from));
				const to = toField ? displayValue(toField, getValue(data, section.id, range.to)) : '';
				return `<p class="hl">${e(range.label)}: ${e([from, to].filter(Boolean).join(' – '))}</p>`;
			}
			const v = displayValue(f, getValue(data, section.id, f.key));
			if (!v && f.printOnlyIfAnswered) return '';
			return `<p class="hl">${e(f.label)}: ${e(v)}</p>`;
		})
		.join('');
}

function docParticipantsHtml(section: SectionDef, data: FormData, input: FormPrintInput, fmt: (iso: string) => string): string {
	const people = (getValue(data, section.id, 'people') as Record<string, string>[] | undefined) ?? [];
	const sigs = input.signatures ?? [];
	const roleField = section.fields[0].kind === 'repeat' ? section.fields[0].fields.find((f) => f.key === 'role') : undefined;
	const rows = people
		.map((p, index) => {
			const title = p.title || (roleField ? displayValue(roleField, p.role) : p.role) || '';
			const sig = sigs.find((s) => s.status === 'signed' && s.participantIndex === index);
			const mark = sig
				? sig.signatureImage
					? `<img class="sig" src="${e(sig.signatureImage)}" alt="Signature of ${e(p.name)}" />`
					: `<span class="typed">${e(sig.typedSignature ?? '')}</span>`
				: '';
			return `<tr>
				<td class="who">${e([p.name, title].filter(Boolean).join(', '))}</td>
				<td class="sd"><span class="sdl">SIGN/DATE:</span>${mark}${
					sig?.signedAt ? `<span class="sub">${e(fmt(sig.signedAt))} · signed electronically</span>` : ''
				}</td>
			</tr>`;
		})
		.join('');
	return `<p class="b">${e(section.title)}:</p>
	<p class="agree">By signing below, each participant agrees with this Individual Support Plan.</p>
	<table class="people"><tbody>${rows || '<tr><td colspan="2" class="empty">No participants listed</td></tr>'}</tbody></table>`;
}

function buildDocumentHtml(input: FormPrintInput): string {
	const fmt = input.formatDateTime ?? defaultFormat;
	const {def, data} = input;

	const sections = def.sections
		.map((section, i) => {
			if (i === 0 && section.id === 'header') return `<section class="head">${docHeaderHtml(def, section, data)}</section>`;
			if (section.id === 'participants') return `<section class="sec parts">${docParticipantsHtml(section, data, input, fmt)}</section>`;
			const title = section.hidePrintTitle ? '' : `<h2>${e(section.title)}</h2>`;
			const intro = (section.intro ?? [])
				.map((p, j) => `<p class="b${j === 0 && section.intro!.length > 1 ? ' bullet' : ''}">${e(p)}</p>`)
				.join('');
			const [first = '', ...rest] = section.fields.map((f) => docFieldHtml(section, f, data));
			const foot = (section.footnote ?? []).map((p) => `<p class="intro">${e(p)}</p>`).join('');
			// The heading travels with its first question so it never sits alone at a page foot.
			return `<section class="sec"><div class="keep">${title}${intro}${first}</div>${rest.join('')}${foot}</section>`;
		})
		.join('');

	const finalized =
		input.finalizedAt && input.finalizedBy
			? `Finalized by ${e(input.finalizedBy)} on ${e(fmt(input.finalizedAt))}.`
			: 'DRAFT — not finalized.';
	const fingerprint = input.contentHash ? ` Fingerprint ${e(input.contentHash.slice(0, 16))}…` : '';
	const letterhead = def.letterhead?.length
		? `<div class="lh"><div class="lh1">${e(def.letterhead[0])}</div>${def.letterhead
				.slice(1)
				.map((l) => `<div class="lh2">${e(l)}</div>`)
				.join('')}</div>`
		: '';
	// CSS string literal for the page footer; quotes and backslashes escaped.
	const formNo = (def.formNumber ?? '').replace(/["\\]/g, '\\$&');

	return `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="utf-8" />
	<title>${e(def.title)}</title>
	<style>
		@page {
			size: Letter portrait;
			margin: 16mm 18mm 18mm;
			@bottom-left { content: "${formNo}"; font-family: "Times New Roman", serif; font-size: 8pt; }
			@bottom-center { content: "P " counter(page); font-family: "Times New Roman", serif; font-size: 9pt; }
		}
		* { box-sizing: border-box; }
		html, body { margin: 0; padding: 0; color: #000; background: #fff; font-family: Arial, Helvetica, sans-serif; font-size: 11pt; line-height: 1.3; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
		.lh { text-align: center; border-bottom: 0.3mm solid #000; padding-bottom: 1mm; margin: 0 12mm 2mm; font-family: "Times New Roman", serif; }
		.lh1 { font-size: 13pt; font-weight: 700; }
		.lh2 { font-size: 8.5pt; }
		h1 { margin: 1mm 0 1mm; text-align: center; font-size: 12pt; }
		.status { text-align: center; font-size: 8pt; color: #333; margin-bottom: 5mm; }
		.draft { color: #b00020; font-weight: 700; }
		.head { margin-bottom: 7mm; }
		.hl { font-size: 13.5pt; font-weight: 700; text-transform: uppercase; margin: 0 0 4.5mm; }
		h2 { font-size: 11pt; font-weight: 700; text-decoration: underline; margin: 6mm 0 1mm; }
		p { margin: 0 0 3mm; }
		.b { font-weight: 700; }
		.bullet::before { content: "\\25CF"; margin-right: 2mm; }
		.bullet { padding-left: 6mm; text-indent: -4.5mm; }
		.df, .keep { break-inside: avoid; page-break-inside: avoid; }
		.df p { margin-bottom: 3mm; }
		.dv { margin: -1.5mm 0 3mm; }
		.dv p { margin: 0 0 2.5mm; }
		ul, ol { margin: -1.5mm 0 3mm 8mm; padding-left: 4mm; }
		.rows { list-style: none; margin-left: 0; padding-left: 0; }
		.rows li { margin-bottom: 1mm; }
		li { margin: 0; }
		.empty { color: #777; }
		.parts { break-before: auto; margin-top: 8mm; }
		.agree { font-size: 9pt; }
		table { border-collapse: collapse; width: 100%; }
		.people td { border: 0.3mm solid #000; padding: 1.5mm 2mm; height: 13mm; vertical-align: top; font-weight: 700; font-size: 10pt; }
		.people tr { break-inside: avoid; page-break-inside: avoid; }
		.who { text-transform: uppercase; width: 62%; }
		.sdl { display: block; }
		.sig { max-height: 10mm; max-width: 55mm; display: block; }
		.typed { font-family: "Brush Script MT", "Segoe Script", cursive; font-size: 14pt; font-weight: 400; }
		.sub { display: block; font-size: 7pt; font-weight: 400; color: #444; }
		.grid th, .grid td { border: 0.25mm solid #444; padding: 1mm 1.2mm; vertical-align: top; text-align: left; }
		.cert { break-before: page; page-break-before: always; font-size: 9pt; }
		.cert h2 { text-decoration: none; text-transform: uppercase; }
		.cert .grid thead th { background: #eee; font-size: 8pt; }
		.nowrap { white-space: nowrap; }
		.hash code { font-size: 7.5pt; word-break: break-all; }
		.alert { color: #b00020; font-weight: 700; }
		.ok { color: #1b5e20; }
		.footer { margin-top: 6mm; padding-top: 1.5mm; border-top: 0.25mm solid #999; font-size: 7.5pt; color: #444; }
		${SCREEN_CSS}
		@media screen {
			.hl { font-size: 12pt; margin-bottom: 2.5mm; }
			.head { margin-bottom: 5mm; }
			.lh { margin-left: 0; margin-right: 0; }
		}
		@media screen and (max-width: 640px) {
			html, body { font-size: 10.5pt; }
			.hl { font-size: 11pt; }
			.lh2 { font-size: 7.5pt; }
			.who { width: 55%; }
		}
	</style>
</head>
<body>
	${letterhead}
	<h1>${e(def.title)}</h1>
	<div class="status">${e(input.statusLine)}${input.finalizedAt ? '' : ' · <span class="draft">DRAFT</span>'}</div>
	${sections}
	<p class="footer">Completed in the El Elyon app. ${finalized}${fingerprint}</p>
	${certificateHtml(input, fmt)}
</body>
</html>`;
}

export function buildFormPrintHtml(input: FormPrintInput): string {
	if (input.def.printLayout === 'document') return buildDocumentHtml(input);
	const fmt = input.formatDateTime ?? defaultFormat;
	const {def, data} = input;

	const sections = def.sections
		.map((section, i) => {
			let body: string;
			if (i === 0 && section.id === 'header') body = headerGridHtml(section, data);
			else if (section.fields.every((f) => f.kind === 'rating')) body = ratingSectionHtml(section, data);
			else if (section.id === 'participants') body = participantsHtml(section, data, input, fmt);
			else body = fieldsSectionHtml(section, data);
			const title = i === 0 && section.id === 'header' ? '' : `<h2>${e(section.title)}</h2>`;
			const intro = (section.intro ?? []).map((p) => `<p class="intro">${e(p)}</p>`).join('');
			const foot = (section.footnote ?? []).map((p) => `<p class="intro">${e(p)}</p>`).join('');
			return `<section class="sec">${title}${intro}${body}${foot}</section>`;
		})
		.join('');

	const preamble = (def.preamble ?? []).map((p) => `<p class="intro">${e(p)}</p>`).join('');
	const finalized =
		input.finalizedAt && input.finalizedBy
			? `Finalized by ${e(input.finalizedBy)} on ${e(fmt(input.finalizedAt))}.`
			: 'DRAFT — not finalized.';
	const fingerprint = input.contentHash ? ` Fingerprint ${e(input.contentHash.slice(0, 16))}…` : '';

	return `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="utf-8" />
	<title>${e(def.title)}</title>
	<style>
		@page { size: Letter portrait; margin: 12mm; }
		* { box-sizing: border-box; }
		html, body { margin: 0; padding: 0; color: #111; background: #fff; font-family: Arial, Helvetica, sans-serif; font-size: 9pt; line-height: 1.35; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
		.top { display: flex; justify-content: space-between; align-items: flex-start; font-size: 7.5pt; color: #333; }
		.top img { height: 12mm; width: auto; }
		h1 { margin: 2mm 0 2mm; text-align: center; font-size: 13pt; letter-spacing: 0.3pt; text-transform: uppercase; }
		h2 { font-size: 10pt; margin: 4mm 0 1.5mm; padding: 1mm 0; border-top: 0.5mm solid #111; border-bottom: 0.25mm solid #111; text-transform: uppercase; }
		p { margin: 0 0 1.5mm; }
		.intro { font-size: 8.5pt; }
		.status { text-align: center; font-size: 8pt; color: #333; margin-bottom: 2mm; }
		.draft { color: #b00020; font-weight: 700; }
		.hgrid { display: grid; grid-template-columns: 1fr 1fr; border: 0.3mm solid #111; border-bottom: 0; margin-bottom: 2mm; }
		.cell { border-bottom: 0.3mm solid #111; padding: 0.8mm 1.5mm; min-height: 9mm; }
		.cell:nth-child(odd) { border-right: 0.3mm solid #111; }
		.cl { font-size: 7pt; color: #333; }
		.cv { font-size: 9.5pt; }
		table { border-collapse: collapse; width: 100%; }
		.rating th, .rating td { border: 0.25mm solid #444; padding: 1mm 1.2mm; vertical-align: top; }
		.rating thead th { font-size: 7.5pt; background: #eee; }
		.rating tr { break-inside: avoid; page-break-inside: avoid; }
		.ck { width: 9mm; text-align: center; }
		.box { display: inline-block; width: 3.6mm; height: 3.6mm; border: 0.3mm solid #111; line-height: 3.4mm; font-size: 8pt; font-weight: 700; }
		.item ul, .value ul { margin: 0.5mm 0 0.5mm 4mm; padding: 0; }
		.eh { margin-top: 0.8mm; font-size: 8pt; text-transform: uppercase; }
		.grid th, .grid td { border: 0.25mm solid #444; padding: 1mm 1.2mm; vertical-align: top; text-align: left; overflow-wrap: anywhere; }
		.grid thead th { background: #eee; font-size: 8pt; }
		.grid tr { break-inside: avoid; page-break-inside: avoid; }
		.field { margin: 0 0 2mm; break-inside: avoid; }
		.label { font-size: 7.5pt; color: #333; font-weight: 700; text-transform: uppercase; letter-spacing: 0.2pt; }
		.value p { margin: 0 0 1mm; }
		.empty { color: #777; }
		.parts td { height: 13mm; }
		.sigcell { width: 55mm; }
		.sig { max-height: 11mm; max-width: 52mm; display: block; }
		.typed { font-family: "Brush Script MT", "Segoe Script", cursive; font-size: 14pt; }
		.sub { display: block; font-size: 6.5pt; color: #444; }
		.nowrap { white-space: nowrap; }
		.agree { font-weight: 700; }
		.cert { break-before: page; page-break-before: always; }
		.hash code { font-size: 7.5pt; word-break: break-all; }
		.alert { color: #b00020; font-weight: 700; }
		.ok { color: #1b5e20; }
		.footer { margin-top: 4mm; padding-top: 1.5mm; border-top: 0.25mm solid #999; font-size: 7pt; color: #444; }
		${SCREEN_CSS}
	</style>
</head>
<body>
	<div class="top">
		<img src="${LOGO_URL}" alt="El Elyon Supported Living Homes" />
		<div>${e(def.formNumber ?? '')}</div>
	</div>
	<h1>${e(def.title)}</h1>
	<div class="status">${e(input.statusLine)}${input.finalizedAt ? '' : ' · <span class="draft">DRAFT</span>'}</div>
	${preamble}
	${sections}
	<p class="footer">Completed in the El Elyon app. ${finalized}${fingerprint}</p>
	${certificateHtml(input, fmt)}
</body>
</html>`;
}

export async function printForm(input: FormPrintInput): Promise<boolean> {
	return printDocument(buildFormPrintHtml(input));
}
