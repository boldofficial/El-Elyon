// src/components/care/printAppointmentsReport.ts
//
// Pure builder + print trigger for a resident's yearly APPOINTMENT RECORD:
// the digital equivalent of the paper appointment calendar. One row per
// appointment in the year, oldest first, with where it was, why, who took
// the resident and what happened. A summary at the top counts attended
// visits by type, so "did she have her annual preventive, dental and
// podiatry visits this year?" is answered at a glance.
//
// Everything in the year is printed. Nothing is truncated: a resident has
// at most a few dozen appointments a year, and a record with rows silently
// missing would be worse than a long one.

import {escapePrintHtml, printDocument} from '../shared/printDocument';
import {APPOINTMENT_TYPES, STATUS_LABELS} from '@/lib/appointments';
import type {AppointmentDto} from '@/db/queries/appointments';

const LOGO_URL = '/el-elyon-logo.svg';

export type ReportAppointment = Pick<
	AppointmentDto,
	| 'appointmentDate'
	| 'appointmentTime'
	| 'type'
	| 'typeLabel'
	| 'purpose'
	| 'placeName'
	| 'address'
	| 'phone'
	| 'escortName'
	| 'transportLabel'
	| 'status'
	| 'statusReason'
	| 'calledOffByLabel'
	| 'outcomeNote'
	| 'rescheduledTo'
	| 'rescheduledFrom'
	| 'statusChangedByName'
>;

export interface AppointmentsReportInput {
	residentName: string;
	location: string;
	year: string;
	/** "YYYY-MM-DD" the report was printed (operational date). */
	printedOn: string;
	appointments: ReportAppointment[];
}

function usDate(iso: string) {
	const [y, m, d] = iso.split('-');
	return `${m}/${d}/${y}`;
}

function time12(hhmm: string) {
	const [h, m] = hhmm.split(':').map(Number);
	const suffix = h >= 12 ? 'PM' : 'AM';
	return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${suffix}`;
}

function outcomeCell(a: ReportAppointment): string {
	const parts = [`<strong>${escapePrintHtml(STATUS_LABELS[a.status])}</strong>`];
	if (a.rescheduledTo) {
		parts.push(
			`Moved to ${escapePrintHtml(usDate(a.rescheduledTo.date))} ${escapePrintHtml(time12(a.rescheduledTo.time))}`
		);
	}
	if (a.rescheduledFrom) {
		parts.push(`Rescheduled from ${escapePrintHtml(usDate(a.rescheduledFrom.date))}`);
	}
	if (a.statusReason) {
		parts.push(
			`Reason: ${escapePrintHtml(a.statusReason)}${
				a.calledOffByLabel ? ` (${escapePrintHtml(a.calledOffByLabel.toLowerCase())})` : ''
			}`
		);
	}
	if (a.outcomeNote) parts.push(`Note: ${escapePrintHtml(a.outcomeNote)}`);
	if (a.statusChangedByName) parts.push(`<span class="by">by ${escapePrintHtml(a.statusChangedByName)}</span>`);
	return parts.join('<br />');
}

/** Attended visits per type, in the order of the type list. Types with none are listed too. */
export function attendedByType(appointments: ReportAppointment[]) {
	return APPOINTMENT_TYPES.map((t) => ({
		label: t.label,
		attended: appointments.filter((a) => a.type === t.key && a.status === 'attended').length,
	}));
}

export function buildAppointmentsReportHtml(input: AppointmentsReportInput): string {
	const sorted = [...input.appointments].sort((a, b) =>
		`${a.appointmentDate} ${a.appointmentTime}`.localeCompare(`${b.appointmentDate} ${b.appointmentTime}`)
	);

	const rows = sorted.length
		? sorted
				.map(
					(a) => `<tr>
			<td class="date">${escapePrintHtml(usDate(a.appointmentDate))}<br />${escapePrintHtml(time12(a.appointmentTime))}</td>
			<td>${escapePrintHtml(a.typeLabel)}</td>
			<td>${escapePrintHtml(a.purpose)}</td>
			<td><strong>${escapePrintHtml(a.placeName)}</strong><br />${escapePrintHtml(a.address)}${
				a.phone ? `<br />${escapePrintHtml(a.phone)}` : ''
			}</td>
			<td>${escapePrintHtml(a.escortName ?? 'Not set')}<br /><span class="by">${escapePrintHtml(
				a.transportLabel ?? 'Transport not set'
			)}</span></td>
			<td>${outcomeCell(a)}</td>
		</tr>`
				)
				.join('')
		: '<tr><td colspan="6" class="empty">No appointments recorded for this year.</td></tr>';

	const summary = attendedByType(sorted)
		.map((t) => `<li><span>${escapePrintHtml(t.label)}</span><b>${t.attended}</b></li>`)
		.join('');

	return `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="utf-8" />
	<title>Appointment Record ${escapePrintHtml(input.year)}</title>
	<style>
		@page { size: Letter landscape; margin: 10mm; }
		* { box-sizing: border-box; }
		html, body { margin: 0; padding: 0; color: #111; background: #fff; font-family: Arial, Helvetica, sans-serif; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
		.brand-header { text-align: center; }
		.brand-header img { height: 16mm; width: auto; }
		h1 { margin: 1.5mm 0 0; text-align: center; font-size: 13pt; letter-spacing: 0.3pt; }
		.meta { display: flex; justify-content: space-between; gap: 6mm; margin: 3mm 0 2mm; font-size: 9pt; }
		.meta span { display: inline-block; min-width: 40mm; padding: 0 1.5mm; border-bottom: 0.3mm solid #333; }
		.summary { margin: 0 0 3mm; font-size: 8pt; }
		.summary h2 { font-size: 8.5pt; margin: 0 0 1mm; }
		.summary ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.5mm 6mm; }
		.summary li { display: flex; justify-content: space-between; border-bottom: 0.2mm dotted #999; }
		table { border-collapse: collapse; width: 100%; table-layout: fixed; font-size: 8pt; }
		th, td { border: 0.25mm solid #444; padding: 1mm 1.2mm; vertical-align: top; overflow-wrap: anywhere; }
		thead { display: table-header-group; }
		thead th { background: #eee; font-weight: 700; text-align: left; }
		tbody tr { break-inside: avoid; page-break-inside: avoid; }
		th.date, td.date { width: 22mm; }
		.by { color: #444; font-size: 7pt; }
		.empty { text-align: center; padding: 6mm; color: #444; }
		.footer { margin-top: 3mm; font-size: 7pt; color: #444; }
	</style>
</head>
<body>
	<div class="brand-header"><img src="${LOGO_URL}" alt="El Elyon Supported Living Homes" /></div>
	<h1>RESIDENT APPOINTMENT RECORD</h1>
	<div class="meta">
		<div>RESIDENT: <span>${escapePrintHtml(input.residentName)}</span></div>
		<div>HOME: <span>${escapePrintHtml(input.location)}</span></div>
		<div>YEAR: <span>${escapePrintHtml(input.year)}</span></div>
	</div>
	<div class="summary">
		<h2>Attended visits this year, by type</h2>
		<ul>${summary}</ul>
	</div>
	<table>
		<thead><tr><th class="date">Date / time</th><th>Type</th><th>Purpose</th><th>Place and address</th><th>Escort / transport</th><th>Outcome</th></tr></thead>
		<tbody>${rows}</tbody>
	</table>
	<p class="footer">${sorted.length} appointment${sorted.length === 1 ? '' : 's'} recorded in ${escapePrintHtml(
		input.year
	)}, including rescheduled, postponed, cancelled and missed ones. After-visit summaries are kept on paper file. Printed ${escapePrintHtml(
		usDate(input.printedOn)
	)}.</p>
</body>
</html>`;
}

export async function printAppointmentsReport(input: AppointmentsReportInput): Promise<boolean> {
	return printDocument(buildAppointmentsReportHtml(input));
}
