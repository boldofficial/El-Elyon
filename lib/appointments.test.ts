import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
	APPOINTMENT_TYPES,
	AppointmentValidationError,
	addDaysIso,
	appointmentAlertKind,
	monthRange,
	allowedOutcomes,
	appointmentTypeLabel,
	canEditAppointment,
	canSeeAppointment,
	needsOutcome,
	validateAppointmentInput,
	validateOutcomeInput,
	type AppointmentFacts,
	type AppointmentViewer,
} from './appointments';

const TODAY = '2026-12-07';
const HOME = 'Maple House';
const OTHER_HOME = 'Oak House';

const admin: AppointmentViewer = {clerkUserId: 'a', role: 'admin', locations: []};
const staff: AppointmentViewer = {clerkUserId: 's', role: 'staff', locations: [HOME]};
const outsider: AppointmentViewer = {clerkUserId: 'o', role: 'staff', locations: [OTHER_HOME]};

const appt = (overrides: Partial<AppointmentFacts> = {}): AppointmentFacts => ({
	location: HOME,
	status: 'scheduled',
	appointmentDate: '2026-12-10',
	...overrides,
});

const validDetails = {
	type: 'primary_care',
	appointmentDate: '2026-12-10',
	appointmentTime: '09:30',
	purpose: ' Annual physical ',
	placeName: 'Riverside Family Clinic',
	address: '12 River Rd',
};

test('type list keeps Other last and names the annual preventive visit', () => {
	assert.equal(APPOINTMENT_TYPES.at(-1)?.key, 'other');
	assert.match(appointmentTypeLabel('primary_care'), /Annual preventive/);
	assert.equal(appointmentTypeLabel('removed_type'), 'Other');
});

test('everyone at the home sees every appointment; other homes do not', () => {
	assert.equal(canSeeAppointment(staff, appt()), true);
	assert.equal(canSeeAppointment(admin, appt()), true);
	assert.equal(canSeeAppointment(outsider, appt()), false);
});

test('details are editable only while scheduled', () => {
	assert.equal(canEditAppointment(staff, appt()), true);
	assert.equal(canEditAppointment(staff, appt({status: 'attended'})), false);
	assert.equal(canEditAppointment(outsider, appt()), false);
});

test('attended / missed only once the day has come', () => {
	assert.deepEqual(allowedOutcomes(appt({appointmentDate: '2026-12-10'}), TODAY), [
		'rescheduled',
		'postponed',
		'cancelled',
	]);
	assert.ok(allowedOutcomes(appt({appointmentDate: TODAY}), TODAY).includes('attended'));
	assert.ok(allowedOutcomes(appt({appointmentDate: '2026-12-01'}), TODAY).includes('missed'));
});

test('postponed can still be rescheduled or cancelled; other outcomes are final', () => {
	assert.deepEqual(allowedOutcomes(appt({status: 'postponed'}), TODAY), [
		'rescheduled',
		'cancelled',
	]);
	for (const status of ['attended', 'rescheduled', 'cancelled', 'missed'] as const) {
		assert.deepEqual(allowedOutcomes(appt({status}), TODAY), []);
	}
});

test('outcome needed only for scheduled appointments whose day has passed', () => {
	assert.equal(needsOutcome(appt({appointmentDate: '2026-12-06'}), TODAY), true);
	assert.equal(needsOutcome(appt({appointmentDate: TODAY}), TODAY), false);
	assert.equal(needsOutcome(appt({appointmentDate: '2026-12-06', status: 'missed'}), TODAY), false);
});

test('validates and trims appointment details', () => {
	const input = validateAppointmentInput(validDetails, {today: TODAY, requireNotPast: true});
	assert.equal(input.purpose, 'Annual physical');
	assert.equal(input.escortStaffId, null);
	assert.equal(input.transport, null);
});

test('no back-filling: a new appointment cannot be in the past', () => {
	assert.throws(
		() =>
			validateAppointmentInput(
				{...validDetails, appointmentDate: '2026-12-01'},
				{today: TODAY, requireNotPast: true}
			),
		/cannot be in the past/
	);
	// An existing past date left unchanged is fine.
	assert.doesNotThrow(() =>
		validateAppointmentInput(
			{...validDetails, appointmentDate: '2026-12-01'},
			{today: TODAY, requireNotPast: false}
		)
	);
});

test('rejects missing required fields and unknown lists', () => {
	for (const [field, value] of [
		['type', 'astrology'],
		['appointmentTime', '9:30'],
		['purpose', '  '],
		['placeName', ''],
		['address', undefined],
		['appointmentDate', '2026-02-30'],
	] as const) {
		assert.throws(
			() =>
				validateAppointmentInput(
					{...validDetails, [field]: value},
					{today: TODAY, requireNotPast: true}
				),
			AppointmentValidationError,
			field
		);
	}
	assert.throws(
		() =>
			validateAppointmentInput(
				{...validDetails, transport: 'helicopter'},
				{today: TODAY, requireNotPast: true}
			),
		AppointmentValidationError
	);
});

test('attended takes an optional note only', () => {
	const result = validateOutcomeInput(
		{status: 'attended', note: ' Seen, all fine '},
		appt({appointmentDate: TODAY}),
		TODAY
	);
	assert.deepEqual(result, {status: 'attended', note: 'Seen, all fine'});
});

test('cannot mark a future appointment attended', () => {
	assert.throws(
		() => validateOutcomeInput({status: 'attended'}, appt(), TODAY),
		/has not happened yet/
	);
});

test('calling off needs a reason and who called it off', () => {
	assert.throws(
		() => validateOutcomeInput({status: 'cancelled', calledOffBy: 'provider'}, appt(), TODAY),
		/reason is required/
	);
	assert.throws(
		() => validateOutcomeInput({status: 'cancelled', reason: 'Doctor sick'}, appt(), TODAY),
		/who called it off/
	);
});

test('rescheduling needs a new date (not past) and time', () => {
	const base = {status: 'rescheduled', reason: 'Clinic closed', calledOffBy: 'provider'};
	assert.throws(() => validateOutcomeInput(base, appt(), TODAY), /new date/);
	assert.throws(
		() => validateOutcomeInput({...base, newDate: '2026-12-01', newTime: '10:00'}, appt(), TODAY),
		/cannot be in the past/
	);
	const ok = validateOutcomeInput({...base, newDate: '2027-01-14', newTime: '10:00'}, appt(), TODAY);
	assert.equal(ok.status, 'rescheduled');
	assert.equal('newDate' in ok && ok.newDate, '2027-01-14');
});

test('postponing needs a follow-up date for the "find a new date" task', () => {
	const base = {status: 'postponed', reason: 'Waiting on referral', calledOffBy: 'provider'};
	assert.throws(() => validateOutcomeInput(base, appt(), TODAY), /follow-up date/);
	const ok = validateOutcomeInput({...base, followUpDate: '2026-12-14'}, appt(), TODAY);
	assert.equal('followUpDate' in ok && ok.followUpDate, '2026-12-14');
});

test('addDaysIso crosses month and year ends', () => {
	assert.equal(addDaysIso('2026-12-31', 1), '2027-01-01');
	assert.equal(addDaysIso('2026-03-01', -1), '2026-02-28');
});

test('monthRange gives first and last day, rejects junk', () => {
	assert.deepEqual(monthRange('2026-02'), {from: '2026-02-01', to: '2026-02-28'});
	assert.deepEqual(monthRange('2028-02'), {from: '2028-02-01', to: '2028-02-29'});
	assert.equal(monthRange('2026-13'), null);
	assert.equal(monthRange("2026-01' or 1=1"), null);
});

test('feed: today and tomorrow are coming up, past scheduled needs an outcome', () => {
	assert.equal(appointmentAlertKind(appt({appointmentDate: TODAY}), TODAY), 'coming_up');
	assert.equal(appointmentAlertKind(appt({appointmentDate: '2026-12-08'}), TODAY), 'coming_up');
	assert.equal(appointmentAlertKind(appt({appointmentDate: '2026-12-09'}), TODAY), null);
	assert.equal(appointmentAlertKind(appt({appointmentDate: '2026-12-06'}), TODAY), 'outcome_needed');
	assert.equal(
		appointmentAlertKind(appt({appointmentDate: '2026-12-06', status: 'attended'}), TODAY),
		null
	);
});
