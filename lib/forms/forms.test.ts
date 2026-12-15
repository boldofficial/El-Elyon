import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canonicalJson, signedContent} from './canonical';
import {computeContentHash, contentIntegrity} from './hash';
import {fireEvacAssessmentDef, fireEvacFinalizeProblems} from './fire-evac-assessment';
import {ispCopyForNewVersion, ispDaneAfh2014Def, ispDaneAfhDef, ispFinalizeProblems, ispParticipants, ispUpgradeData} from './isp-dane-afh';
import {getFormDef, CURRENT_FIRE_EVAC_FORM, CURRENT_ISP_FORM} from './registry';
import {decideActivation, summarizeSignatures, type SignatureRecord} from './signatures';
import {FormValidationError, diffFormData, displayValue, normalizeFormData, sectionProgress, type FormData} from './types';

// All names below are invented. Never use real resident data in tests.

test('canonicalJson sorts keys at every level and drops undefined', () => {
	assert.equal(canonicalJson({b: 1, a: {d: [2, {z: 1, y: 2}], c: undefined}}), '{"a":{"d":[2,{"y":2,"z":1}]},"b":1}');
	assert.equal(canonicalJson({a: 1, b: 2}), canonicalJson({b: 2, a: 1}));
});

test('content hash is stable across key order and changes with any answer', () => {
	const a = {header: {residentName: 'Test Person', facilityName: 'Maple House'}};
	const b = {header: {facilityName: 'Maple House', residentName: 'Test Person'}};
	const h = computeContentHash('k', '1', a);
	assert.equal(h, computeContentHash('k', '1', b));
	assert.match(h, /^[0-9a-f]{64}$/);
	assert.notEqual(h, computeContentHash('k', '1', {header: {...a.header, residentName: 'Test Persons'}}));
	assert.notEqual(h, computeContentHash('k', '2', a), 'revision is part of the signed content');
	assert.ok(signedContent('k', '1', a).includes('"formKey":"k"'));
});

test('contentIntegrity detects edits after finalize', () => {
	const formData = {header: {individual: 'Test Person'}};
	const contentHash = computeContentHash('k', '1', formData);
	assert.equal(contentIntegrity({formKey: 'k', formRevision: '1', formData, contentHash}), 'ok');
	assert.equal(
		contentIntegrity({formKey: 'k', formRevision: '1', formData: {header: {individual: 'Someone Else'}}, contentHash}),
		'altered'
	);
	assert.equal(contentIntegrity({formKey: 'k', formRevision: '1', formData, contentHash: null}), 'unsealed');
});

test('normalizeFormData trims, drops empties and rejects unknown fields', () => {
	const out = normalizeFormData(ispDaneAfhDef, {
		header: {individual: '  Test Person  ', caseManager: '   '},
		goals: {goals: ['Walk daily', '  ', 'Cook a meal ']},
		participants: {people: [{name: '', role: ''}, {name: ' Case Example ', role: 'case_manager', title: ' Case Manager '}]},
		weapons: {details: ''}
	});
	assert.deepEqual(out, {
		header: {individual: 'Test Person'},
		goals: {goals: ['Walk daily', 'Cook a meal']},
		participants: {people: [{name: 'Case Example', role: 'case_manager', title: 'Case Manager'}]}
	});

	assert.throws(() => normalizeFormData(ispDaneAfhDef, {header: {surprise: 'x'}}), FormValidationError);
	assert.throws(() => normalizeFormData(ispDaneAfhDef, {notASection: {}}), FormValidationError);
	assert.throws(() => normalizeFormData(ispDaneAfhDef, {header: {planStart: '2026-13'}}), /must be a month/);
	assert.throws(() => normalizeFormData(fireEvacAssessmentDef, {resistance: {minimal: 'maybe'}}), /Yes, No or N\/A/);
	assert.throws(
		() => normalizeFormData(ispDaneAfhDef, {health: {seizures: 'sometimes'}}),
		/invalid choice/
	);
});

test('normalized data hashes the same however it was typed', () => {
	const messy = normalizeFormData(ispDaneAfhDef, {header: {individual: ' Test Person', caseManager: ''}});
	const clean = normalizeFormData(ispDaneAfhDef, {header: {individual: 'Test Person'}});
	assert.equal(computeContentHash('k', '1', messy), computeContentHash('k', '1', clean));
});

function completeEvac(): FormData {
	const data: FormData = {
		header: {facilityName: 'Maple House', dateCompleted: '2026-11-30', residentName: 'Test Person', evaluators: 'A. Evaluator'}
	};
	for (const section of fireEvacAssessmentDef.sections) {
		for (const field of section.fields) {
			if (field.kind === 'rating') {
				data[section.id] = {...(data[section.id] ?? {}), [field.key]: 'no'};
			}
		}
	}
	return data;
}

test('evac assessment finalizes only when every item is answered', () => {
	const full = completeEvac();
	assert.deepEqual(fireEvacFinalizeProblems(full, '2026-12-01'), []);

	const missingOne = JSON.parse(JSON.stringify(full)) as FormData;
	delete missingOne.alarm.notProbable;
	assert.deepEqual(fireEvacFinalizeProblems(missingOne, '2026-12-01'), ['VI. Waking Response to Alarm: item 2']);

	// A section with no "Yes" (e.g. N/A + No) is allowed.
	const noYes = {...full, alarm: {probable: 'na', notProbable: 'no'}};
	assert.deepEqual(fireEvacFinalizeProblems(noYes, '2026-12-01'), []);

	assert.deepEqual(fireEvacFinalizeProblems({...full, header: {...full.header, dateCompleted: '2026-12-02'}}, '2026-12-01'), [
		'Facility and resident: Date Form Completed cannot be in the future'
	]);
	assert.ok(fireEvacFinalizeProblems({}, '2026-12-01').length >= 25);
});

test('evac definition covers all 22 items of F-62373', () => {
	const ratings = fireEvacAssessmentDef.sections.flatMap((s) => s.fields.filter((f) => f.kind === 'rating'));
	assert.equal(ratings.length, 22);
	const keys = new Set<string>();
	for (const s of [...fireEvacAssessmentDef.sections, ...ispDaneAfhDef.sections]) {
		for (const f of s.fields) {
			const id = `${s.id}.${f.key}`;
			assert.ok(!keys.has(id), `duplicate field ${id}`);
			keys.add(id);
		}
	}
});

test('ISP finalize checks header, plan dates and participants', () => {
	const ok: FormData = {
		header: {individual: 'Test Person', adultFamilyHome: 'Maple House', planStart: '2026-12', planEnd: '2027-05'},
		participants: {people: [{name: 'Test Person', role: 'resident'}, {name: 'Guardian Example', role: 'guardian', email: 'g@example.com'}]}
	};
	assert.deepEqual(ispFinalizeProblems(ok), []);
	const P = 'People participating in this support plan';
	assert.deepEqual(ispFinalizeProblems({...ok, participants: {}}), [`${P}: add at least 1 participant`]);
	assert.deepEqual(ispFinalizeProblems({...ok, header: {...ok.header, planEnd: '2026-06'}}), [
		'Plan details: plan end is before plan start'
	]);
	assert.deepEqual(
		ispFinalizeProblems({...ok, participants: {people: [{name: 'No Role'}, {role: 'guardian', email: 'bad'}]}}),
		[`${P}: No Role needs a role`, `${P}: row 2 needs a name`, `${P}: row 2 has an invalid email`]
	);
	// A plan made with the older layout is checked against that layout.
	assert.deepEqual(ispFinalizeProblems({...ok, participants: {}}, ispDaneAfh2014Def), ['Participants: add at least 1 participant']);
	assert.deepEqual(
		ispParticipants(ok).map((p) => [p.index, p.role]),
		[
			[0, 'resident'],
			[1, 'guardian']
		]
	);
});

test('new ISP version keeps content but clears plan dates', () => {
	const prev: FormData = {header: {individual: 'Test Person', planStart: '2026-06', planEnd: '2026-11'}, weapons: {details: 'None'}};
	const next = ispCopyForNewVersion(prev);
	assert.deepEqual(next, {header: {individual: 'Test Person'}, weapons: {details: 'None'}});
	assert.equal(prev.header.planStart, '2026-06', 'the original is not mutated');
});

test('diffFormData lists only changed fields, in form order, with readable values', () => {
	const before: FormData = {
		header: {individual: 'Test Person', planStart: '2026-06'},
		health: {seizures: 'no'},
		goals: {goals: ['Walk daily']}
	};
	const after: FormData = {
		header: {individual: 'Test Person', planStart: '2026-12'},
		health: {seizures: 'yes'},
		goals: {goals: ['Walk daily', 'Cook a meal']}
	};
	const changes = diffFormData(ispDaneAfhDef, before, after);
	assert.deepEqual(
		changes.map((c) => [c.sectionId, c.fieldKey, c.before, c.after]),
		[
			['header', 'planStart', 'June 2026', 'December 2026'],
			['health', 'seizures', 'No', 'Yes'],
			['goals', 'goals', 'Walk daily', 'Walk daily\nCook a meal']
		]
	);
	assert.deepEqual(diffFormData(ispDaneAfhDef, before, before), []);
	const evacChange = diffFormData(fireEvacAssessmentDef, {alarm: {probable: 'yes'}}, {alarm: {probable: 'na'}});
	assert.equal(evacChange[0].label, '1 RESPONSE PROBABLE');
	assert.equal(evacChange[0].after, 'N/A');
});

test('sectionProgress counts answered fields', () => {
	const progress = sectionProgress(ispDaneAfhDef, {header: {individual: 'X', planStart: '2026-12'}});
	assert.deepEqual(progress[0], {sectionId: 'header', filled: 2, total: 6});
});

test('registry resolves current forms and unknown revisions', () => {
	assert.equal(getFormDef(CURRENT_ISP_FORM.key, CURRENT_ISP_FORM.revision), ispDaneAfhDef);
	assert.equal(getFormDef(CURRENT_FIRE_EVAC_FORM.key, CURRENT_FIRE_EVAC_FORM.revision), fireEvacAssessmentDef);
	assert.equal(getFormDef(CURRENT_ISP_FORM.key, '2014-06'), ispDaneAfh2014Def, 'plans made with the first layout still render');
	assert.notEqual(CURRENT_ISP_FORM.revision, '2014-06');
	assert.equal(getFormDef(CURRENT_ISP_FORM.key, '1999-01'), null);
	assert.equal(getFormDef(null, null), null);
});

function sig(partial: Partial<SignatureRecord>): SignatureRecord {
	return {
		id: Math.random().toString(36).slice(2),
		participantIndex: 0,
		signerName: 'Signer',
		signerRole: 'guardian',
		required: true,
		method: 'remote',
		status: 'pending',
		contentHash: 'h1',
		signedAt: null,
		...partial
	};
}

test('summarizeSignatures counts required signatures on the current content only', () => {
	const s = summarizeSignatures('h1', [
		sig({participantIndex: 0, status: 'signed', signerRole: 'resident', signedAt: '2026-12-01'}),
		sig({participantIndex: 1, status: 'signed', contentHash: 'old', signerRole: 'guardian'}),
		sig({participantIndex: 2, status: 'declined', signerRole: 'iris_consultant'}),
		sig({participantIndex: 3, status: 'voided'}),
		sig({participantIndex: 4, status: 'signed', required: false, signerRole: 'other'})
	]);
	assert.equal(s.requiredCount, 3);
	assert.deepEqual(s.requiredSigned.map((r) => r.signerRole), ['resident']);
	assert.deepEqual(s.requiredPending.map((r) => r.signerRole), ['guardian'], 'a signature on stale content counts as pending');
	assert.deepEqual(s.requiredDeclined.map((r) => r.signerRole), ['iris_consultant']);
	assert.equal(s.optionalSigned.length, 1);
	assert.equal(s.executed, false);

	assert.equal(summarizeSignatures('h1', [sig({status: 'signed'})]).executed, true);
	assert.equal(summarizeSignatures('h1', []).executed, false, 'nobody asked to sign is not "executed"');
	assert.equal(summarizeSignatures(null, [sig({status: 'signed'})]).executed, false);
});

test('a participant who declined and was asked again counts by their newest answer', () => {
	const declined = sig({status: 'declined', signerName: 'Guardian Example'});
	const signedLater = summarizeSignatures('h1', [declined, sig({status: 'signed', signedAt: '2026-12-10'})]);
	assert.equal(signedLater.executed, true);
	assert.equal(signedLater.requiredCount, 1);
	assert.deepEqual(signedLater.requiredDeclined, []);
	assert.deepEqual(decideActivation(signedLater).warnings, []);

	const askedAgain = summarizeSignatures('h1', [declined, sig({status: 'pending'})]);
	assert.deepEqual(decideActivation(askedAgain).warnings, ['Signer (guardian) has not signed yet'], 'waiting again, not declined');

	const stillDeclined = summarizeSignatures('h1', [declined, sig({status: 'voided'})]);
	assert.equal(stillDeclined.requiredDeclined.length, 1, 'cancelling a new request leaves the decline standing');
});

test('displayValue formats months and dates without time zone drift', () => {
	const month = {kind: 'month', key: 'planStart', label: 'Plan start'} as const;
	const date = {kind: 'date', key: 'dateCompleted', label: 'Date'} as const;
	assert.equal(displayValue(month, '2026-12'), 'December 2026');
	assert.equal(displayValue(month, '2027-01'), 'January 2027');
	assert.equal(displayValue(date, '2026-12-03'), '12/3/2026');
	assert.equal(displayValue(date, ''), '');
});

test('decideActivation leaves signature gaps to the manager but lists every one', () => {
	const gaps = decideActivation(
		summarizeSignatures('h1', [
			sig({participantIndex: 0, status: 'signed', signerName: 'Test Resident', signerRole: 'resident', signedAt: '2026-12-01'}),
			sig({participantIndex: 1, status: 'pending', signerName: 'Test Guardian', signerRole: 'guardian'}),
			sig({participantIndex: 2, status: 'declined', signerName: 'Test Consultant', signerRole: 'iris_consultant'}),
			sig({participantIndex: 3, status: 'pending', signerName: 'Optional Person', signerRole: 'other', required: false})
		])
	);
	assert.equal(gaps.canActivate, true, 'signatures never block: the supervisor or admin decides');
	assert.deepEqual(gaps.blockers, []);
	assert.deepEqual(gaps.warnings, ['Test Consultant (IRIS consultant) declined to sign', 'Test Guardian (guardian) has not signed yet']);

	const done = decideActivation(summarizeSignatures('h1', [sig({status: 'signed', signerRole: 'resident', signedAt: '2026-12-01'})]));
	assert.deepEqual(done, {canActivate: true, blockers: [], warnings: []});
});

test('ISP follows the standard template: sections in order, household holds the four chores', () => {
	assert.deepEqual(
		ispDaneAfhDef.sections.map((s) => s.title),
		[
			'Plan details',
			'Daily routine, likes and dislikes',
			'Section 2 – Assistance with Activities of Daily Living',
			'Section 3 – Household Tasks',
			'Section 4 – Health Care Needs',
			'Section 5 – Personal Supervision and Support',
			'Section 6 – Transportation Needs',
			'Section 7 – Back-Up Plan',
			'Section 8 – Weapons',
			'Section 9 – Personal Goals',
			'People participating in this support plan'
		]
	);
	const keys = (id: string) => ispDaneAfhDef.sections.find((s) => s.id === id)!.fields.map((f) => f.key);
	assert.deepEqual(keys('household'), ['compensationWork', 'shopping', 'mealPreparation', 'laundry', 'cleaning', 'clinicalSummary']);
	assert.ok(!keys('adls').includes('shopping'));
	assert.deepEqual(keys('header'), ['individual', 'adultFamilyHome', 'caseManager', 'irisConsultant', 'planStart', 'planEnd']);
	const otherProviders = ispDaneAfhDef.sections.find((s) => s.id === 'health')!.fields.find((f) => f.key === 'otherProviders');
	assert.equal(otherProviders?.kind, 'repeat', 'anyone filling the form can add providers');
	for (const k of ['nextPhysical', 'nextDentalVisit', 'nextEyeExam']) {
		const f = ispDaneAfhDef.sections.find((s) => s.id === 'health')!.fields.find((x) => x.key === k);
		assert.ok(f && !f.requiredToFinalize, `${k} is optional`);
	}
	// The appointment prefill writes these; they must survive the realignment.
	for (const k of ['primaryDoctor', 'lastPhysical', 'dentist', 'lastDentalExam', 'eyeProvider', 'lastEyeExam']) {
		assert.ok(keys('health').includes(k), `health.${k}`);
	}
	// On screen every label is distinct, so change lists and errors are unambiguous.
	const labels = ispDaneAfhDef.sections.flatMap((s) => s.fields.map((f) => `${s.id}:${f.label}`));
	assert.equal(new Set(labels).size, labels.length);
});

test('a 2014-layout plan carries into the current layout without losing answers', () => {
	const old: FormData = {
		header: {individual: 'Test Person', adultFamilyHome: 'Maple House', irisConsultant: 'Case Example', planStart: '2026-06', planEnd: '2026-11'},
		routine: {likes: '- Music\n- Walks\n\n3. Puzzles'},
		adls: {bathing: 'Standby assist', shopping: 'Goes with staff', laundry: 'Folds own clothes'},
		household: {tasks: 'Sets the table', compensation: 'None'},
		health: {
			primaryDoctor: 'Dr. Example',
			currentConcerns: 'Watch blood pressure',
			conditionPlans: [{title: 'Diabetes', goal: 'Stable sugars', protocol: 'Check before meals'}]
		},
		supervision: {requires24h: 'no', detail: 'Alone up to 2 hours', unsupervised: 'At home only'},
		backup: {plan: 'Relief staff', respiteProviders: [{name: 'Respite One', phone: '555-0100'}]},
		goals: {goals: ['Walk daily']},
		participants: {people: [{name: 'Test Person', role: 'resident'}]}
	};
	const up = normalizeFormData(ispDaneAfhDef, ispUpgradeData(old, '2014-06')!);
	assert.equal(up.header.irisConsultant, 'Case Example', 'kept as written; the prefill compares it with the profile');
	assert.deepEqual(up.routine.likes, ['Music', 'Walks', 'Puzzles']);
	assert.deepEqual(up.adls, {bathing: 'Standby assist'});
	assert.equal(up.household.shopping, 'Goes with staff');
	assert.equal(up.household.laundry, 'Folds own clothes');
	assert.equal(up.household.compensationWork, 'Sets the table\n\nCompensation: None');
	assert.match(up.health.currentConcerns as string, /^Watch blood pressure\n\nCondition: Diabetes\nGoal: Stable sugars\nProtocol: Check before meals$/);
	assert.equal(up.supervision.unsupervised, 'Supervision details: Alone up to 2 hours\n\nAt home only');
	assert.equal(up.backup.plan, 'Relief staff\n\nRespite providers:\n- Respite One, 555-0100');
	assert.deepEqual(up.goals.goals, ['Walk daily']);
	assert.deepEqual(up.participants.people, [{name: 'Test Person', role: 'resident'}]);

	assert.equal(ispUpgradeData(up, ispDaneAfhDef.revision), up, 'current data passes through');
	assert.equal(ispUpgradeData(old, '1999-01'), null, 'unknown layouts are not guessed at');
	// Old plans themselves still validate against their own definition.
	assert.doesNotThrow(() => normalizeFormData(ispDaneAfh2014Def, old));
});

test('carrying over clips text that would overflow the current field', () => {
	const long = 'x'.repeat(7000);
	const up = normalizeFormData(
		ispDaneAfhDef,
		ispUpgradeData({household: {tasks: long, compensation: long}}, '2014-06')!
	);
	assert.equal((up.household.compensationWork as string).length, 8000);
	assert.ok((up.household.compensationWork as string).endsWith('…'));
});
