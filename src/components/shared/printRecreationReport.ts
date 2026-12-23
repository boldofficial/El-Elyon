// src/components/shared/printRecreationReport.ts
//
// Pure builder + print trigger for a home's monthly RECREATION RECORD: every
// week that touches the month, whether its activity was done, what the home
// did, who went and who did not, and why a week was missed.
//
// Whole weeks are printed, including the days a week borrows from the month
// before or after: a week reads "Done" because of an activity, and leaving
// that activity off because it fell on the 1st would make the record look
// wrong. Everything is printed; nothing is truncated.

import {escapePrintHtml as esc, printDocument} from './printDocument';
import type {HomeActivityDto, OverviewWeek} from '@/db/queries/home-activities';
import {tallyWeeks, type OverviewWeekStatus} from '@/lib/home-activities';

const LOGO_URL = '/el-elyon-logo.svg';

/** The one wording for a week's status, on screen and on paper. */
export const WEEK_STATUS_LABELS: Record<OverviewWeekStatus, string> = {
	done: 'Done',
	planned: 'Planned',
	not_yet: 'Not done yet',
	missed: 'Missed',
	ahead: 'Coming up',
	not_counted: 'Not counted',
};

export interface RecreationReportInput {
	location: string;
	/** "YYYY-MM" */
	month: string;
	/** "YYYY-MM-DD" the report was printed (operational date). */
	printedOn: string;
	weeks: Array<Pick<OverviewWeek, 'start' | 'end' | 'status' | 'reason'>>;
	activities: Array<
		Pick<
			HomeActivityDto,
			| 'activityDate'
			| 'label'
			| 'place'
			| 'note'
			| 'status'
			| 'statusReason'
			| 'tookPart'
			| 'stayedBehind'
			| 'recordedByName'
		>
	>;
}

function usDate(iso: string) {
	const [y, m, d] = iso.split('-');
	return `${m}/${d}/${y}`;
}

const names = (people: Array<{name: string}>) =>
	people.length ? people.map((p) => esc(p.name)).join(', ') : 'Nobody';

type Activity = RecreationReportInput['activities'][number];

function activityCells(a: Activity): string {
	const what = `<strong>${esc(a.label)}</strong><br />${esc(a.place)}`;
	const by = `<br /><span class="by">${
		a.status === 'planned' ? 'Planned' : 'Recorded'
	} by ${esc(a.recordedByName)}</span>`;
	const note = a.note ? `<br />Note: ${esc(a.note)}` : '';
	const day = `<td class="date">${esc(usDate(a.activityDate))}</td>`;
	if (a.status === 'done') {
		return `${day}<td>${what}${note}${by}</td><td>${names(a.tookPart)}</td><td>${names(a.stayedBehind)}</td>`;
	}
	const outcome =
		a.status === 'not_done'
			? `Did not happen${a.statusReason ? `: ${esc(a.statusReason)}` : ''}`
			: 'Planned, not confirmed';
	return `${day}<td>${what}${note}${by}</td><td colspan="2">${outcome}</td>`;
}

function weekRows(week: RecreationReportInput['weeks'][number], activities: Activity[]): string {
	const inWeek = activities
		.filter((a) => a.activityDate >= week.start && a.activityDate <= week.end)
		.sort((a, b) => a.activityDate.localeCompare(b.activityDate));
	const reason = week.reason
		? `<br />${esc(week.reason.label)}${week.reason.note ? `: ${esc(week.reason.note)}` : ''}<br /><span class="by">given by ${esc(week.reason.recordedByName)}</span>`
		: week.status === 'missed'
			? '<br />No reason given'
			: '';
	const head = `<td class="week" rowspan="${Math.max(inWeek.length, 1)}">${esc(usDate(week.start))} to ${esc(
		usDate(week.end)
	)}<br /><strong>${esc(WEEK_STATUS_LABELS[week.status])}</strong>${reason}</td>`;
	// One tbody per week keeps a week's rows together across a page break.
	const rows = inWeek.length
		? inWeek.map((a, i) => `<tr>${i === 0 ? head : ''}${activityCells(a)}</tr>`).join('')
		: `<tr>${head}<td colspan="4" class="empty">No activity recorded</td></tr>`;
	return `<tbody>${rows}</tbody>`;
}

export function buildRecreationReportHtml(input: RecreationReportInput): string {
	const [year, month] = input.month.split('-').map(Number);
	const monthName = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-US', {
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC',
	});
	const tally = tallyWeeks(input.weeks.map((week) => week.status));

	return `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="utf-8" />
	<title>Recreation Record ${esc(input.location)} ${esc(monthName)}</title>
	<style>
		@page { size: Letter landscape; margin: 10mm; }
		* { box-sizing: border-box; }
		html, body { margin: 0; padding: 0; color: #111; background: #fff; font-family: Arial, Helvetica, sans-serif; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
		.brand-header { text-align: center; }
		.brand-header img { height: 16mm; width: auto; }
		h1 { margin: 1.5mm 0 0; text-align: center; font-size: 13pt; letter-spacing: 0.3pt; }
		.meta { display: flex; justify-content: space-between; gap: 6mm; margin: 3mm 0; font-size: 9pt; }
		.meta span { display: inline-block; min-width: 40mm; padding: 0 1.5mm; border-bottom: 0.3mm solid #333; }
		table { border-collapse: collapse; width: 100%; table-layout: fixed; font-size: 8.5pt; }
		th, td { border: 0.25mm solid #444; padding: 1.2mm 1.5mm; vertical-align: top; overflow-wrap: anywhere; }
		thead { display: table-header-group; }
		thead th { background: #eee; font-weight: 700; text-align: left; }
		tbody { break-inside: avoid; page-break-inside: avoid; }
		.week { width: 48mm; }
		.date { width: 23mm; }
		.by { color: #444; font-size: 7pt; }
		.empty { color: #444; }
		.footer { margin-top: 3mm; font-size: 7pt; color: #444; }
	</style>
</head>
<body>
	<div class="brand-header"><img src="${LOGO_URL}" alt="El Elyon Supported Living Homes" /></div>
	<h1>WEEKLY RECREATION RECORD</h1>
	<div class="meta">
		<div>HOME: <span>${esc(input.location)}</span></div>
		<div>MONTH: <span>${esc(monthName)}</span></div>
		<div>WEEKS DONE: <span>${tally.of ? `${tally.met} of ${tally.of}` : 'None due yet'}</span></div>
	</div>
	<table>
		<thead><tr><th class="week">Week</th><th class="date">Date</th><th>Activity and place</th><th>Who went</th><th>Did not go</th></tr></thead>
		${input.weeks.map((week) => weekRows(week, input.activities)).join('')}
	</table>
	<p class="footer">The goal is at least one recreation activity per home every week, Sunday to Saturday. Weeks at the start and end of the month are shown whole. Printed ${esc(
		usDate(input.printedOn)
	)}.</p>
</body>
</html>`;
}

export async function printRecreationReport(input: RecreationReportInput): Promise<boolean> {
	return printDocument(buildRecreationReportHtml(input));
}
