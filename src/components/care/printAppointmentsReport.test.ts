import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
	attendedByType,
	buildAppointmentsReportHtml,
	type ReportAppointment,
} from './printAppointmentsReport';

const base: ReportAppointment = {
	appointmentDate: '2026-03-04',
	appointmentTime: '14:30',
	type: 'primary_care',
	typeLabel: 'Primary care / Annual preventive health visit',
	purpose: 'Annual physical',
	placeName: 'Riverside Clinic',
	address: '12 River Rd',
	phone: null,
	escortName: 'Ada Staff',
	transportLabel: 'Home vehicle',
	status: 'attended',
	statusReason: null,
	calledOffByLabel: null,
	outcomeNote: 'All fine',
	rescheduledTo: null,
	rescheduledFrom: null,
	statusChangedByName: 'Ada Staff',
};

test('lists every appointment oldest first with US dates and 12-hour times', () => {
	const html = buildAppointmentsReportHtml({
		residentName: 'Jane Doe',
		location: 'Maple House',
		year: '2026',
		printedOn: '2026-12-07',
		appointments: [
			{...base, appointmentDate: '2026-09-01', purpose: 'Second'},
			{...base, purpose: 'First'},
		],
	});
	assert.ok(html.indexOf('First') < html.indexOf('Second'));
	assert.match(html, /03\/04\/2026<br \/>2:30 PM/);
	assert.match(html, /2 appointments recorded in 2026/);
});

test('shows why an appointment did not happen and where it moved', () => {
	const html = buildAppointmentsReportHtml({
		residentName: 'Jane Doe',
		location: 'Maple House',
		year: '2026',
		printedOn: '2026-12-07',
		appointments: [
			{
				...base,
				status: 'rescheduled',
				outcomeNote: null,
				statusReason: 'Doctor out sick',
				calledOffByLabel: 'Provider / clinic',
				rescheduledTo: {id: 'x', date: '2026-03-18', time: '09:00'},
			},
		],
	});
	assert.match(html, /Rescheduled/);
	assert.match(html, /Moved to 03\/18\/2026 9:00 AM/);
	assert.match(html, /Doctor out sick \(provider \/ clinic\)/);
});

test('escapes everything typed by staff', () => {
	const html = buildAppointmentsReportHtml({
		residentName: '<b>Jane</b>',
		location: 'Maple',
		year: '2026',
		printedOn: '2026-12-07',
		appointments: [{...base, purpose: '<script>alert(1)</script>'}],
	});
	assert.ok(!html.includes('<script>alert'));
	assert.ok(!html.includes('<b>Jane</b>'));
});

test('empty year says so instead of printing a blank table', () => {
	const html = buildAppointmentsReportHtml({
		residentName: 'Jane',
		location: 'Maple',
		year: '2025',
		printedOn: '2026-12-07',
		appointments: [],
	});
	assert.match(html, /No appointments recorded for this year/);
});

test('summary counts only attended visits per type, listing every type', () => {
	const counts = attendedByType([
		base,
		{...base, status: 'cancelled'},
		{...base, type: 'dental', typeLabel: 'Dental'},
	]);
	assert.equal(counts.find((c) => c.label.startsWith('Primary'))?.attended, 1);
	assert.equal(counts.find((c) => c.label === 'Dental')?.attended, 1);
	assert.equal(counts.find((c) => c.label.startsWith('Podiatry'))?.attended, 0);
});
