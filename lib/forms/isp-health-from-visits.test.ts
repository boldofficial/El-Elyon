import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyVisitsToIspHealth, type IspVisit} from './isp-health-from-visits';

const visit = (over: Partial<IspVisit>): IspVisit => ({
	type: 'primary_care',
	status: 'attended',
	appointmentDate: '2026-10-14',
	placeName: 'Westside Clinic',
	...over,
});

test('a blank plan gets dates and providers from the latest attended visits', () => {
	const out = applyVisitsToIspHealth({header: {individual: 'A'}}, [
		visit({appointmentDate: '2026-03-01', placeName: 'Old Clinic'}),
		visit({}),
		visit({type: 'dental', appointmentDate: '2026-09-02', placeName: 'Smile Dental'}),
		visit({type: 'vision', appointmentDate: '2026-06-20', placeName: 'Eye Care Center'}),
	]);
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

test('only attended visits count', () => {
	const out = applyVisitsToIspHealth({}, [
		visit({status: 'scheduled', appointmentDate: '2026-12-20'}),
		visit({status: 'missed', appointmentDate: '2026-11-01'}),
		visit({status: 'cancelled', type: 'dental'}),
	]);
	assert.deepEqual(out.health, {});
});

test('a review keeps the named doctor but takes a newer exam date', () => {
	const copied = {health: {lastPhysical: '2026-04-01', primaryDoctor: 'Dr. Patel', currentConcerns: 'none'}};
	const out = applyVisitsToIspHealth(copied, [visit({})]);
	assert.equal(out.health.lastPhysical, '2026-10-14');
	assert.equal(out.health.primaryDoctor, 'Dr. Patel');
	assert.equal(out.health.currentConcerns, 'none');
	// The input is not changed.
	assert.equal(copied.health.lastPhysical, '2026-04-01');
});

test('an older visit never replaces a newer date already on the plan', () => {
	const out = applyVisitsToIspHealth({health: {lastDentalExam: '2026-11-30'}}, [
		visit({type: 'dental', appointmentDate: '2026-05-05'}),
	]);
	assert.equal(out.health.lastDentalExam, '2026-11-30');
});

test('other appointment types are ignored', () => {
	const out = applyVisitsToIspHealth({}, [visit({type: 'podiatry'}), visit({type: 'specialist'})]);
	assert.deepEqual(out.health, {});
});
