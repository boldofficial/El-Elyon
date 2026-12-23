import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
	ACTIVITY_TYPES,
	ActivityValidationError,
	TRACKING_STARTS_ON,
	activityLabel,
	activityPermissions,
	canExplainWeek,
	canManageRecreation,
	canSeeHome,
	homeChoice,
	livedHereOn,
	loggedWhen,
	matchesSuggestion,
	needsAnswer,
	overviewWeekStatus,
	shouldAskTonight,
	shouldRemindForWeek,
	suggestionReaches,
	suggestionsOpen,
	tallyWeeks,
	tonightQuestion,
	trackingStarted,
	validateActivityInput,
	validateSuggestion,
	validateTookPart,
	validateWeekReason,
	weekEndOf,
	weekStartOf,
	weekStatus,
	weeksOfMonth,
	type ActivityFacts,
	type ActivityStatus,
	type ActivityViewer,
} from './home-activities';

const HOME = 'Maple House';
const admin: ActivityViewer = {clerkUserId: 'a', role: 'admin', locations: []};
const supervisor: ActivityViewer = {clerkUserId: 'v', role: 'supervisor', locations: [HOME]};
const staff: ActivityViewer = {clerkUserId: 's', role: 'staff', locations: [HOME]};
const outsider: ActivityViewer = {clerkUserId: 'o', role: 'supervisor', locations: ['Oak House']};

// December 2026: Sun 20, Mon 21, Wed 23, Thu 24, Sat 26, Sun 27.
// January 2027: Sun 3, Mon 4, Wed 6, Thu 7, Sat 9.
const at = (activityDate: string, status: ActivityStatus = 'done') => ({activityDate, status});

test('weeks run Sunday to Saturday', () => {
	assert.equal(weekStartOf('2026-12-20'), '2026-12-20', 'Sunday starts its own week');
	assert.equal(weekStartOf('2026-12-26'), '2026-12-20', 'Saturday closes it');
	assert.equal(weekEndOf('2026-12-20'), '2026-12-26');
	assert.equal(weekStartOf('2026-12-27'), '2026-12-27', 'next Sunday is a new week');
});

test('a week can span the new year and the clock change', () => {
	assert.equal(weekStartOf('2027-01-02'), '2026-12-27');
	assert.equal(weekEndOf('2026-12-31'), '2027-01-02');
	assert.equal(weekStatus([at('2026-12-28')], '2027-01-01', '2027-01-01'), 'done');
	assert.equal(weekStartOf('2026-11-07'), '2026-11-01'); // US clocks change on Nov 1
	assert.equal(weekEndOf('2026-11-01'), '2026-11-07');
});

test('one done activity meets the week, and only its own week', () => {
	assert.equal(weekStatus([at('2026-12-20')], '2026-12-24', '2026-12-24'), 'done');
	assert.equal(weekStatus([at('2026-12-19')], '2026-12-24', '2026-12-24'), 'not_yet');
	assert.equal(weekStatus([at('2026-12-27')], '2026-12-24', '2026-12-28'), 'missed');
});

test('a plan does not meet the week, and expires when its day passes', () => {
	const plan = [at('2026-12-25', 'planned')];
	assert.equal(weekStatus(plan, '2026-12-24', '2026-12-24'), 'planned');
	assert.equal(weekStatus(plan, '2026-12-24', '2026-12-25'), 'planned', 'still on, today');
	assert.equal(weekStatus(plan, '2026-12-24', '2026-12-26'), 'not_yet');
	assert.equal(weekStatus(plan, '2026-12-24', '2026-12-27'), 'missed');
});

test('the current week is never missed, and a late entry turns missed into done', () => {
	assert.equal(weekStatus([], '2026-12-26', '2026-12-26'), 'not_yet');
	assert.equal(weekStatus([], '2026-12-26', '2026-12-27'), 'missed');
	assert.equal(weekStatus([at('2026-12-23')], '2026-12-26', '2026-12-30'), 'done');
});

test('not-done and mistaken entries count for nothing', () => {
	const entries = [at('2026-12-21', 'not_done'), at('2026-12-22', 'void')];
	assert.equal(weekStatus(entries, '2026-12-24', '2026-12-24'), 'not_yet');
});

test('the weekly reminder starts on Thursday and stops once something is done or planned', () => {
	assert.equal(shouldRemindForWeek([], '2027-01-03'), false, 'Sunday');
	assert.equal(shouldRemindForWeek([], '2027-01-06'), false, 'Wednesday');
	assert.equal(shouldRemindForWeek([], '2027-01-07'), true, 'Thursday');
	assert.equal(shouldRemindForWeek([], '2027-01-09'), true, 'Saturday');
	assert.equal(shouldRemindForWeek([at('2027-01-04')], '2027-01-07'), false, 'done');
	assert.equal(shouldRemindForWeek([at('2027-01-08', 'planned')], '2027-01-07'), false, 'planned');
	assert.equal(
		shouldRemindForWeek([at('2027-01-05', 'planned')], '2027-01-07'),
		false,
		'the unanswered plan is already asking'
	);
	assert.equal(shouldRemindForWeek([at('2027-01-05', 'not_done')], '2027-01-07'), true);
	assert.equal(shouldRemindForWeek([at('2027-01-01', 'planned')], '2027-01-07'), true, 'last week');
});

test('a plan asks for an answer from the day after until it can no longer be logged', () => {
	const plan = at('2026-12-10', 'planned');
	assert.equal(needsAnswer(plan, '2026-12-10'), false);
	assert.equal(needsAnswer(plan, '2026-12-11'), true);
	assert.equal(needsAnswer(plan, '2026-12-24'), true, 'day 14');
	assert.equal(needsAnswer(plan, '2026-12-25'), false, 'day 15');
	assert.equal(needsAnswer(at('2026-12-10'), '2026-12-11'), false, 'done already');
});

const NOW = new Date('2026-12-24T18:00:00Z');
const facts = (overrides: Partial<ActivityFacts> = {}): ActivityFacts => ({
	location: HOME,
	status: 'done',
	activityDate: '2026-12-22',
	recordedAt: new Date('2026-12-22T18:00:00Z'),
	...overrides,
});
const can = (viewer: ActivityViewer, activity: ActivityFacts) =>
	activityPermissions(viewer, activity, '2026-12-24', NOW);

test('only people who work at the home see or change its activities', () => {
	assert.equal(canSeeHome(staff, HOME), true);
	assert.equal(canSeeHome(admin, HOME), true);
	assert.equal(canSeeHome(outsider, HOME), false);
	assert.deepEqual(can(outsider, facts()), {
		canEdit: false,
		canMarkDone: false,
		canMarkNotDone: false,
		canVoid: false,
	});
});

test('staff correct a done activity for 14 days; supervisors and admins after that', () => {
	assert.equal(can(staff, facts()).canEdit, true);
	const old = facts({recordedAt: new Date('2026-12-09T18:00:00Z')});
	assert.equal(can(staff, old).canEdit, false);
	assert.equal(can(supervisor, old).canEdit, true);
	assert.equal(can(admin, old).canEdit, true);
});

test('only supervisors and admins can mark an entry as a mistake', () => {
	assert.equal(can(staff, facts()).canVoid, false);
	assert.equal(can(supervisor, facts()).canVoid, true);
	assert.equal(can(supervisor, facts({status: 'void'})).canVoid, false, 'already void');
});

test('a plan can be marked done only once its day has come', () => {
	const plan = (activityDate: string) => can(staff, facts({status: 'planned', activityDate}));
	assert.equal(plan('2026-12-25').canMarkDone, false, 'tomorrow');
	assert.equal(plan('2026-12-25').canMarkNotDone, true, 'called off early');
	assert.equal(plan('2026-12-24').canMarkDone, true, 'today');
	assert.equal(plan('2026-12-10').canMarkDone, true, 'day 14');
	assert.equal(plan('2026-12-09').canMarkDone, false, 'day 15');
});

const input = {type: 'movies', place: ' Marcus Cinema ', activityDate: '2026-12-24'};
const done = {status: 'done', today: '2026-12-24'} as const;
const planned = {status: 'planned', today: '2026-12-24'} as const;

test('what, where and the date are enough', () => {
	assert.deepEqual(validateActivityInput(input, done), {
		activityDate: '2026-12-24',
		type: 'movies',
		typeOther: null,
		place: 'Marcus Cinema',
		note: null,
	});
	assert.throws(() => validateActivityInput({...input, type: 'skydiving'}, done), /what you did/);
	assert.throws(() => validateActivityInput({...input, place: '  '}, done), /where/);
	assert.throws(() => validateActivityInput({...input, activityDate: '2026-02-30'}, done), /valid date/);
});

test('an at-home activity fills in where; Other must say what', () => {
	const home = validateActivityInput({...input, type: 'home_activity', place: ''}, done);
	assert.equal(home.place, 'At home');
	assert.throws(() => validateActivityInput({...input, type: 'other'}, done), /what the activity was/);
	const other = validateActivityInput({...input, type: 'other', typeOther: 'Fishing'}, done);
	assert.equal(activityLabel(other.type, other.typeOther), 'Fishing');
	// Text left over from choosing Other first is dropped.
	assert.equal(validateActivityInput({...input, typeOther: 'Fishing'}, done).typeOther, null);
});

test('done is today or up to 14 days back; a plan is today or later', () => {
	const on = (activityDate: string) => ({...input, activityDate});
	assert.ok(validateActivityInput(on('2026-12-10'), done), 'day 14');
	assert.throws(() => validateActivityInput(on('2026-12-09'), done), /14 days/);
	assert.throws(() => validateActivityInput(on('2026-12-25'), done), /Plan it/);
	assert.ok(validateActivityInput(on('2026-12-24'), planned));
	assert.throws(() => validateActivityInput(on('2026-12-23'), planned), /today or later/);
	assert.throws(() => validateActivityInput(on('2028-12-24'), planned), /too far/);
	assert.ok(
		validateActivityInput(on('2026-11-01'), {...done, keepDate: '2026-11-01'}),
		'an old entry keeps its date while something else is corrected'
	);
});

test('who went: at least one, and only from the home', () => {
	const home = new Set(['r1', 'r2']);
	assert.deepEqual([...validateTookPart(['r1', 'r1'], home)], ['r1']);
	assert.throws(() => validateTookPart([], home), /at least one/);
	assert.throws(() => validateTookPart(['r1', 'r9'], home), ActivityValidationError);
	assert.throws(() => validateTookPart('r1', home), /who went/);
});

test('a resident who moved in later is not counted as staying behind', () => {
	assert.equal(livedHereOn('2026-12-20T00:00:00.000Z', '2026-12-19'), false);
	assert.equal(livedHereOn('2026-12-20T00:00:00.000Z', '2026-12-20'), true);
	assert.equal(livedHereOn(null, '2020-01-01'), true, 'no date on file');
});

test('Other is last, and an unknown type still has a label', () => {
	assert.equal(ACTIVITY_TYPES.at(-1)?.key, 'other');
	assert.equal(activityLabel('retired_type', null), 'Other');
});

test('a month is every week that touches it', () => {
	assert.deepEqual(weeksOfMonth('2026-12'), [
		'2026-11-29',
		'2026-12-06',
		'2026-12-13',
		'2026-12-20',
		'2026-12-27',
	]);
	assert.deepEqual(weeksOfMonth('2026-02'), [
		'2026-02-01',
		'2026-02-08',
		'2026-02-15',
		'2026-02-22',
	]);
	assert.equal(weeksOfMonth('2027-01')[0], '2026-12-27', 'over the new year');
});

test('weeks before a home was expected to record are not missed', () => {
	const on = (week: string, from: string | null, list = [] as ReturnType<typeof at>[]) =>
		overviewWeekStatus(list, week, '2026-12-24', from);
	assert.equal(on('2026-12-13', '2026-12-16'), 'missed', 'the week it started counts');
	assert.equal(on('2026-12-06', '2026-12-16'), 'not_counted');
	assert.equal(on('2026-12-06', '2026-12-16', [at('2026-12-08')]), 'done', 'still credited');
	assert.equal(on('2026-12-20', '2026-12-16'), 'not_yet');
	assert.equal(on('2026-12-27', '2026-12-16'), 'ahead');
	assert.equal(on('2026-12-27', '2026-12-16', [at('2026-12-29', 'planned')]), 'planned');
	assert.equal(on('2026-12-20', null), 'not_counted', 'nobody lives there');
});

test('the tally leaves out weeks that are not decided', () => {
	assert.deepEqual(tallyWeeks(['not_counted', 'done', 'missed', 'not_yet', 'ahead']), {
		met: 1,
		of: 2,
	});
});

test('staff explain a missed week for 14 days; supervisors and admins after that', () => {
	const can = (viewer: ActivityViewer, today: string, status: 'missed' | 'not_yet' = 'missed') =>
		canExplainWeek(viewer, HOME, '2026-12-06', status, today); // ended Sat 12/12
	assert.equal(can(staff, '2026-12-26'), true, 'day 14');
	assert.equal(can(staff, '2026-12-27'), false, 'day 15');
	assert.equal(can(supervisor, '2026-12-27'), true);
	assert.equal(can(outsider, '2026-12-14'), false);
	assert.equal(can(admin, '2026-12-14', 'not_yet'), false, 'only a missed week');
});

test('a reason is picked from the list, for a real week; Other needs a note', () => {
	const raw = {weekStart: '2026-12-13', reason: 'weather'};
	assert.deepEqual(validateWeekReason(raw), {...raw, note: null});
	assert.throws(() => validateWeekReason({...raw, weekStart: '2026-12-14'}), /week/);
	assert.throws(() => validateWeekReason({...raw, reason: 'lazy'}), /Choose a reason/);
	assert.throws(() => validateWeekReason({...raw, reason: 'other', note: ' '}), /what the reason/);
	assert.equal(validateWeekReason({...raw, reason: 'other', note: 'Van broke'}).note, 'Van broke');
});

// ---------------------------------------------------------------------------
// Suggestions
// ---------------------------------------------------------------------------

const OAK = 'Oak House';
const suggest = (raw: Record<string, unknown> = {}) =>
	validateSuggestion(
		{weekStart: '2026-12-27', type: 'bowling', ...raw},
		{today: '2026-12-23', homes: [HOME, OAK]}
	);

test('the recreation privilege posts for every home but does not open other homes', () => {
	const manager: ActivityViewer = {...outsider, managesRecreation: true};
	assert.equal(canManageRecreation(manager), true);
	assert.equal(canManageRecreation(admin), true);
	assert.equal(canManageRecreation(supervisor), false, 'not every supervisor');
	assert.equal(canSeeHome(manager, HOME), false);
	const plan: ActivityFacts = {
		location: HOME,
		...at('2026-12-23', 'planned'),
		recordedAt: new Date('2026-12-23T12:00:00Z'),
	};
	assert.deepEqual(
		activityPermissions(manager, plan, '2026-12-23', new Date('2026-12-23T12:00:00Z')),
		{canEdit: false, canMarkDone: false, canMarkNotDone: false, canVoid: false}
	);
	assert.equal(canExplainWeek(manager, HOME, '2026-12-13', 'missed', '2026-12-23'), false);
});

test('only the activity and the week are needed; everything else is optional', () => {
	assert.deepEqual(suggest(), {
		weekStart: '2026-12-27',
		locations: null,
		type: 'bowling',
		typeOther: null,
		place: null,
		note: null,
	});
	assert.equal(suggest({type: 'home_activity'}).place, 'At home');
	assert.throws(() => suggest({type: 'other'}), /what the activity/);
	assert.throws(() => suggest({type: undefined}), /what to suggest/);
});

test('a suggestion is for a week, and never carries a day', () => {
	assert.equal('activityDate' in suggest({activityDate: '2026-12-30'}), false);
	assert.throws(() => suggest({weekStart: '2026-12-28'}), /Choose a week/, 'not a Sunday');
	assert.equal(suggest({weekStart: '2026-12-20'}).weekStart, '2026-12-20', 'this week');
	assert.throws(() => suggest({weekStart: '2026-12-13'}), /already over/);
	assert.throws(() => suggest({weekStart: '2028-01-02'}), /too far/);
	assert.equal(suggestionsOpen('2026-12-20', '2026-12-26'), true, 'open through Saturday');
	assert.equal(suggestionsOpen('2026-12-20', '2026-12-27'), false);
});

test('every home by default, and homes can be left out', () => {
	assert.equal(suggest({locations: [OAK, HOME]}).locations, null, 'all ticked is every home');
	const oakOnly = suggest({locations: [OAK]});
	assert.deepEqual(oakOnly.locations, [OAK]);
	assert.equal(suggestionReaches(oakOnly, OAK), true);
	assert.equal(suggestionReaches(oakOnly, HOME), false);
	assert.equal(suggestionReaches(suggest(), 'Opened later'), true);
	assert.throws(() => suggest({locations: []}), /at least one/);
	assert.throws(() => suggest({locations: ['Nowhere']}), /from the list/);
	assert.throws(() => suggest({locations: 'Oak House'}), /from the list/);
});

test('any day of the week matches the suggestion; another week, home or activity does not', () => {
	const suggestion = suggest({locations: [HOME]});
	const did = {location: HOME, activityDate: '2026-12-27', type: 'bowling', typeOther: null};
	for (const day of ['2026-12-27', '2026-12-30', '2027-01-02']) {
		assert.equal(matchesSuggestion({...did, activityDate: day}, suggestion), true, day);
	}
	assert.equal(matchesSuggestion({...did, activityDate: '2027-01-03'}, suggestion), false);
	assert.equal(matchesSuggestion({...did, location: OAK}, suggestion), false);
	assert.equal(matchesSuggestion({...did, type: 'movies'}, suggestion), false);
});

test('what a home did outranks what it planned, and a pick outranks its own idea', () => {
	const own = (status: ActivityStatus) => ({status, suggestionId: null});
	const pick = (status: ActivityStatus) => ({status, suggestionId: 's1'});
	assert.equal(homeChoice([]), null);
	assert.equal(homeChoice([own('not_done')]), null);
	assert.deepEqual(homeChoice([pick('planned'), own('done')]), {
		kind: 'own',
		activity: own('done'),
	});
	assert.equal(homeChoice([own('done'), pick('done')])?.kind, 'picked');
	assert.equal(homeChoice([pick('planned')])?.kind, 'picked');
});

// ---------------------------------------------------------------------------
// The same evening
// ---------------------------------------------------------------------------

test('tonight asks from 5 PM about a plan for today, and hands over at midnight', () => {
	const plan = at('2026-12-23', 'planned');
	assert.equal(shouldAskTonight(plan, '2026-12-23', 16 * 60 + 59), false, '4:59 PM');
	assert.equal(shouldAskTonight(plan, '2026-12-23', 17 * 60), true, '5:00 PM');
	assert.equal(shouldAskTonight(plan, '2026-12-23', 23 * 60 + 59), true);
	assert.equal(shouldAskTonight(at('2026-12-24', 'planned'), '2026-12-23', 1200), false, 'tomorrow');
	for (const status of ['done', 'not_done', 'void'] as const) {
		assert.equal(shouldAskTonight(at('2026-12-23', status), '2026-12-23', 1200), false, status);
	}
	// Never both questions at once, and never neither.
	for (const [today, minute] of [['2026-12-23', 1200], ['2026-12-24', 0], ['2026-12-24', 1200]] as const) {
		assert.notEqual(shouldAskTonight(plan, today, minute), needsAnswer(plan, today), today);
	}
});

test('tonight reads naturally for every activity on the list', () => {
	assert.equal(tonightQuestion('bowling', null), 'Back from bowling?');
	assert.equal(tonightQuestion('movies', null), 'Back from the movies?');
	assert.equal(tonightQuestion('home_activity', null), 'Did this happen today? Games or crafts at home');
	assert.equal(tonightQuestion('other', 'Pottery class'), 'Did this happen today? Pottery class');
});

test('when it was logged', () => {
	assert.deepEqual([-1, 0, 1, 3].map(loggedWhen), ['same day', 'same day', '1 day later', '3 days later']);
});

test('nothing is expected before the first full week of January 2027', () => {
	assert.equal(weekStartOf(TRACKING_STARTS_ON), TRACKING_STARTS_ON, 'a Sunday');
	for (const day of ['2026-12-24', '2026-12-31', '2027-01-02']) {
		assert.equal(trackingStarted(day), false, day);
		assert.equal(shouldRemindForWeek([], day), false, day);
	}
	assert.equal(trackingStarted('2027-01-03'), true);
	assert.equal(shouldRemindForWeek([], '2027-01-07'), true, 'the first Thursday');
	const on = (week: string, today: string) =>
		overviewWeekStatus([], week, today, TRACKING_STARTS_ON);
	assert.equal(on('2026-12-20', '2026-12-23'), 'not_counted', 'the week in progress');
	assert.equal(on('2026-12-27', '2027-01-10'), 'not_counted', 'the week of New Year');
	assert.equal(on('2027-01-03', '2026-12-23'), 'ahead');
	assert.equal(on('2027-01-03', '2027-01-06'), 'not_yet');
	assert.equal(on('2027-01-03', '2027-01-10'), 'missed');
});
