import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyVisitsToIspHealth, type IspVisit} from './isp-health-from-visits';

// All names below are invented.
const TODAY = '2026-12-15';

const visit = (over: Partial<IspVisit>): IspVisit => ({
	type: 'primary_care',
	status: 'attended',
	appointmentDate: '2026-10-14',
	placeName: 'Westside Clinic',
	...over,
});

test('a blank plan gets dates and providers from the latest attended visits', () => {
	const out = applyVisitsToIspHealth(
		{header: {individual: 'A'}},
		[
			visit({appointmentDate: '2026-03-01', placeName: 'Old Clinic'}),
			visit({}),
			visit({type: 'dental', appointmentDate: '2026-09-02', placeName: 'Smile Dental'}),
			visit({type: 'vision', appointmentDate: '2026-06-20', placeName: 'Eye Care Center'}),
		],
		TODAY
	);
	assert.deepEqual(out.health, {
		lastPhysical: '2026-10-14',
		primaryDoctor: 'Westside Clinic',
		lastDentalExam: '2026-09-02',
		dentist: 'Smile Dental',
		lastEyeExam: '2026-06-20',
		eyeProvider: 'Eye Care Center',
	});
	assert.deepEqual(out.header, {individual: 'A'});
});

test('the soonest upcoming scheduled visit is the next visit; missed, cancelled and past ones are not', () => {
	const out = applyVisitsToIspHealth(
		{},
		[
			visit({status: 'scheduled', appointmentDate: '2027-03-01'}),
			visit({status: 'scheduled', appointmentDate: '2027-01-20'}),
			visit({status: 'scheduled', appointmentDate: '2026-12-01'}),
			visit({status: 'missed', appointmentDate: '2026-11-01'}),
			visit({status: 'cancelled', type: 'dental'}),
		],
		TODAY
	);
	assert.deepEqual(out.health, {nextPhysical: '2027-01-20', primaryDoctor: 'Westside Clinic'});
});

test('a review keeps the named doctor but takes a newer exam date', () => {
	const copied = {health: {lastPhysical: '2026-04-01', primaryDoctor: 'Dr. Example', currentConcerns: 'none'}};
	const out = applyVisitsToIspHealth(copied, [visit({})], TODAY);
	assert.equal(out.health.lastPhysical, '2026-10-14');
	assert.equal(out.health.primaryDoctor, 'Dr. Example');
	assert.equal(out.health.currentConcerns, 'none');
	// The input is not changed.
	assert.equal(copied.health.lastPhysical, '2026-04-01');
});

test('an older visit never replaces a newer date already on the plan', () => {
	const out = applyVisitsToIspHealth({health: {lastDentalExam: '2026-11-30'}}, [visit({type: 'dental', appointmentDate: '2026-05-05'})], TODAY);
	assert.equal(out.health.lastDentalExam, '2026-11-30');
});

test('a next visit copied from the last plan is cleared once it has passed, kept while upcoming', () => {
	const out = applyVisitsToIspHealth(
		{health: {nextPhysical: '2026-08-01', nextDentalVisit: '2027-02-02', otherProviders: [{service: 'Podiatry', nextVisit: '2026-09-09'}]}},
		[],
		TODAY
	);
	assert.deepEqual(out.health, {nextDentalVisit: '2027-02-02', otherProviders: [{service: 'Podiatry'}]});
});

test('podiatry, mental health, therapy and specialist visits fill the other-providers list, one row per clinic', () => {
	const out = applyVisitsToIspHealth(
		{},
		[
			visit({type: 'podiatry', placeName: 'Foot Care Example', appointmentDate: '2026-09-01'}),
			visit({type: 'podiatry', placeName: 'Foot Care Example', status: 'scheduled', appointmentDate: '2027-03-01'}),
			visit({type: 'mental_health', placeName: 'Mind Example', status: 'scheduled', appointmentDate: '2027-01-10'}),
			visit({type: 'lab_imaging', placeName: 'Lab Example'}),
			visit({type: 'other', placeName: 'Other Example'}),
		],
		TODAY
	);
	assert.deepEqual(out.health.otherProviders, [
		{service: 'Podiatry', provider: 'Foot Care Example', lastVisit: '2026-09-01', nextVisit: '2027-03-01'},
		{service: 'Mental health', provider: 'Mind Example', nextVisit: '2027-01-10'},
	]);
});

test('a row already on the plan is updated, not duplicated, and keeps what was typed', () => {
	const out = applyVisitsToIspHealth(
		{health: {otherProviders: [{service: 'Psychiatry', provider: 'mind example', lastVisit: '2026-01-05'}]}},
		[visit({type: 'mental_health', placeName: 'Mind Example', appointmentDate: '2026-11-11'})],
		TODAY
	);
	assert.deepEqual(out.health.otherProviders, [{service: 'Psychiatry', provider: 'mind example', lastVisit: '2026-11-11'}]);
});
