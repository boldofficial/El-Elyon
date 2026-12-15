import {FormData, FormDef, SimpleField, getText, getValue, missingRequiredFields} from './types';

/**
 * Dane County "Adult Family Home – Individual Support Plan" (Afh-06-2014).
 * Section structure follows the county form; long answers are plain text.
 * DHS 88 requires the plan to carry a dated statement of agreement signed by
 * everyone involved in developing it, and a review at least every 6 months.
 */
export const ISP_FORM_KEY = 'dane-afh-isp';
/** First in-app version (Dec 2026). Kept so plans made with it still render. */
export const ISP_FORM_REVISION_2014 = '2014-06';
/** Aligned field-by-field with the county's standard typed template. */
export const ISP_FORM_REVISION = '2026-12';

export const SIGNER_ROLES = [
	{value: 'resident', label: 'Individual (resident)'},
	{value: 'guardian', label: 'Guardian'},
	{value: 'provider', label: 'AFH provider / licensee'},
	{value: 'supervisor', label: 'House supervisor'},
	{value: 'iris_consultant', label: 'IRIS consultant'},
	{value: 'case_manager', label: 'Care manager / case manager'},
	{value: 'other', label: 'Other'}
] as const;

export type SignerRole = (typeof SIGNER_ROLES)[number]['value'];

export function signerRoleLabel(role: string) {
	return SIGNER_ROLES.find((r) => r.value === role)?.label ?? role;
}

const yesNo = [
	{value: 'yes', label: 'Yes'},
	{value: 'no', label: 'No'}
];

const ADL_FIELDS: [string, string][] = [
	['bathing', 'Bathing'],
	['personalAppearance', 'Personal appearance'],
	['dentalCare', 'Dental care'],
	['nailCare', 'Nail care'],
	['shaving', 'Shaving'],
	['dressing', 'Dressing'],
	['medicationAdministration', 'Medication administration'],
	['moneyManagement', 'Money management'],
	['other', 'Other'],
	['shopping', 'Shopping'],
	['mealPreparation', 'Meal preparation'],
	['laundry', 'Laundry'],
	['cleaning', 'Cleaning']
];

const participantFields: SimpleField[] = [
	{kind: 'text', key: 'name', label: 'Name', maxLength: 255},
	{
		kind: 'choice',
		key: 'role',
		label: 'Role',
		options: SIGNER_ROLES.map((r) => ({value: r.value, label: r.label}))
	},
	{kind: 'text', key: 'email', label: 'Email (for remote signing)', maxLength: 255}
];

/** The first in-app layout. Superseded by ispDaneAfhDef; never edit it. */
export const ispDaneAfh2014Def: FormDef = {
	key: ISP_FORM_KEY,
	revision: ISP_FORM_REVISION_2014,
	title: 'Adult Family Home – Individual Support Plan',
	formNumber: 'Afh-06-2014',
	sections: [
		{
			id: 'header',
			title: 'Plan details',
			fields: [
				{kind: 'text', key: 'individual', label: 'Individual', requiredToFinalize: true},
				{kind: 'text', key: 'adultFamilyHome', label: 'Adult family home', requiredToFinalize: true},
				{kind: 'text', key: 'irisConsultant', label: 'IRIS consultant'},
				{kind: 'month', key: 'planStart', label: 'Plan start (month)', requiredToFinalize: true},
				{kind: 'month', key: 'planEnd', label: 'Plan end (month)', requiredToFinalize: true}
			]
		},
		{
			id: 'routine',
			title: '1. Daily routine, likes and dislikes',
			fields: [
				{kind: 'textarea', key: 'dailyRoutine', label: 'Daily routine'},
				{kind: 'textarea', key: 'likes', label: 'Likes'},
				{kind: 'textarea', key: 'dislikes', label: 'Dislikes'}
			]
		},
		{
			id: 'adls',
			title: '2. Activities of daily living',
			intro: ['Describe the support the individual needs for each activity. Leave blank if not applicable.'],
			fields: ADL_FIELDS.map(([key, label]) => ({kind: 'textarea' as const, key, label, maxLength: 4000}))
		},
		{
			id: 'household',
			title: '3. Household tasks and compensation',
			fields: [
				{kind: 'textarea', key: 'tasks', label: 'Household tasks the individual does'},
				{kind: 'textarea', key: 'compensation', label: 'Compensation'}
			]
		},
		{
			id: 'health',
			title: '4. Health',
			fields: [
				{kind: 'text', key: 'primaryDoctor', label: 'Primary doctor'},
				{kind: 'date', key: 'lastPhysical', label: 'Date of last physical'},
				{kind: 'text', key: 'dentist', label: 'Dentist'},
				{kind: 'date', key: 'lastDentalExam', label: 'Date of last dental exam'},
				{kind: 'date', key: 'lastEyeExam', label: 'Date of last eye exam'},
				{kind: 'text', key: 'eyeProvider', label: 'Eye care provider'},
				{kind: 'textarea', key: 'otherRoutineServices', label: 'Other routine health services'},
				{kind: 'textarea', key: 'currentConcerns', label: 'Current health concerns'},
				{
					kind: 'repeat',
					key: 'conditionPlans',
					label: 'Condition care plans',
					itemLabel: 'Care plan',
					maxItems: 20,
					fields: [
						{kind: 'text', key: 'title', label: 'Condition', maxLength: 255},
						{kind: 'textarea', key: 'goal', label: 'Goal', maxLength: 4000},
						{kind: 'textarea', key: 'protocol', label: 'Protocol', maxLength: 8000}
					]
				},
				{kind: 'textarea', key: 'dietaryNeeds', label: 'Special dietary needs'},
				{kind: 'choice', key: 'seizures', label: 'Has seizures', options: yesNo},
				{kind: 'choice', key: 'seizureRecords', label: 'Accurate seizure records kept', options: yesNo},
				{
					kind: 'textarea',
					key: 'medications',
					label: 'Medications',
					hint: 'Pharmacies and current medication list.'
				}
			]
		},
		{
			id: 'supervision',
			title: '5. Supervision and behavioral support',
			fields: [
				{kind: 'choice', key: 'requires24h', label: '24-hour supervision required', options: yesNo},
				{kind: 'textarea', key: 'detail', label: 'Supervision details'},
				{kind: 'textarea', key: 'unsupervised', label: 'Circumstances when the individual may be unsupervised'},
				{kind: 'textarea', key: 'behavioralSupport', label: 'Behavioral support'}
			]
		},
		{
			id: 'transportation',
			title: '6. Transportation',
			fields: [{kind: 'textarea', key: 'details', label: 'Transportation'}]
		},
		{
			id: 'backup',
			title: '7. Back-up plan and respite',
			fields: [
				{kind: 'textarea', key: 'plan', label: 'Back-up plan'},
				{
					kind: 'repeat',
					key: 'respiteProviders',
					label: 'Respite providers',
					itemLabel: 'Respite provider',
					maxItems: 10,
					fields: [
						{kind: 'text', key: 'name', label: 'Name', maxLength: 255},
						{kind: 'text', key: 'phone', label: 'Phone', maxLength: 50}
					]
				}
			]
		},
		{
			id: 'weapons',
			title: '8. Weapons',
			fields: [{kind: 'textarea', key: 'details', label: 'Weapons in the home'}]
		},
		{
			id: 'goals',
			title: '9. Personal goals',
			fields: [{kind: 'list', key: 'goals', label: 'Personal goals', itemLabel: 'Goal', maxItems: 20, maxLength: 2000}]
		},
		{
			id: 'participants',
			title: 'Participants',
			intro: [
				'Everyone involved in developing this plan. Each participant signs to agree with the plan, in person on this device or through an emailed link.'
			],
			fields: [
				{
					kind: 'repeat',
					key: 'people',
					label: 'Participants',
					itemLabel: 'Participant',
					maxItems: 15,
					minToFinalize: 1,
					fields: participantFields
				}
			]
		}
	]
};

/** An optional "date of next visit" line: printed only when a visit is booked. */
function nextVisit(key: string, label: string): SimpleField {
	return {kind: 'date', key, label, printLabel: 'Date of Next Visit:', printOnlyIfAnswered: true};
}

const SUPPORT_LEAD_IN = 'Please describe what support is currently needed in each of the following areas:';

/**
 * The current ISP, laid out like the county's standard typed template
 * (Afh-06-2014): same sections, same wording, same order, and printed as a
 * document rather than a grid. Labels are the template's own questions.
 */
export const ispDaneAfhDef: FormDef = {
	key: ISP_FORM_KEY,
	revision: ISP_FORM_REVISION,
	title: 'Adult Family Home – Individual Support Plan',
	formNumber: 'Afh-06-2014',
	printLayout: 'document',
	letterhead: [
		'Division of Adult Community Services',
		'Dane County Department of Human Services',
		'1202 Northport Drive, Madison Wisconsin 53704 * 608-242-6200 * FAX: 608-242-6531'
	],
	printHeaderRange: {label: 'Plan date', from: 'planStart', to: 'planEnd'},
	sections: [
		{
			id: 'header',
			title: 'Plan details',
			fields: [
				{kind: 'text', key: 'individual', label: 'Individual', requiredToFinalize: true},
				{kind: 'text', key: 'adultFamilyHome', label: 'Adult family home', requiredToFinalize: true},
				{kind: 'text', key: 'caseManager', label: 'Case manager'},
				{
					kind: 'text',
					key: 'irisConsultant',
					label: 'IRIS consultant',
					hint: 'If the resident has one.',
					printOnlyIfAnswered: true
				},
				{kind: 'month', key: 'planStart', label: 'Plan start (month)', requiredToFinalize: true},
				{kind: 'month', key: 'planEnd', label: 'Plan end (month)', requiredToFinalize: true}
			]
		},
		{
			id: 'routine',
			title: 'Daily routine, likes and dislikes',
			hidePrintTitle: true,
			fields: [
				{kind: 'textarea', key: 'dailyRoutine', label: 'General Daily Routine:'},
				{kind: 'list', key: 'likes', label: 'Things the Individual Likes:', itemLabel: 'Like', maxItems: 30, maxLength: 500, bulleted: true},
				{kind: 'textarea', key: 'dislikes', label: 'Things the Individual Dislikes:'}
			]
		},
		{
			id: 'adls',
			title: 'Section 2 – Assistance with Activities of Daily Living',
			intro: ['Individuals should be given the opportunity to participate as fully as possible in all activities.', SUPPORT_LEAD_IN],
			printLabelStyle: 'dash',
			fields: (
				[
					['bathing', 'Bathing'],
					['personalAppearance', 'Personal Appearance (Hair, Grooming, etc.)'],
					['dentalCare', 'Dental Care'],
					['nailCare', 'Nail Care'],
					['shaving', 'Shaving'],
					['dressing', 'Dressing'],
					['medicationAdministration', 'Medication Administration'],
					['moneyManagement', 'Money Management'],
					['other', 'Other']
				] as [string, string][]
			).map(([key, label]) => ({kind: 'textarea' as const, key, label, maxLength: 4000}))
		},
		{
			id: 'household',
			title: 'Section 3 – Household Tasks',
			printLabelStyle: 'dash',
			fields: [
				{
					kind: 'textarea',
					key: 'compensationWork',
					label:
						'Please describe any personal housekeeping or compensation work the Resident agrees to do, and the compensation, if any, the AFH Sponsor will pay the Resident.'
				},
				{kind: 'textarea', key: 'shopping', label: 'Shopping', maxLength: 4000, leadIn: SUPPORT_LEAD_IN},
				{kind: 'textarea', key: 'mealPreparation', label: 'Meal Preparation', maxLength: 4000},
				{kind: 'textarea', key: 'laundry', label: 'Laundry', maxLength: 4000},
				{kind: 'textarea', key: 'cleaning', label: 'Cleaning', maxLength: 4000},
				{kind: 'textarea', key: 'clinicalSummary', label: 'Clinical Summary / Diagnosis:'}
			]
		},
		{
			id: 'health',
			title: 'Section 4 – Health Care Needs',
			fields: [
				{
					kind: 'textarea',
					key: 'careTeam',
					label: 'Health care team',
					hint: 'Providers and phone numbers, one per line.',
					printLabel: ''
				},
				{kind: 'text', key: 'primaryDoctor', label: 'Primary Doctor’s name:'},
				{kind: 'date', key: 'lastPhysical', label: 'Date of last physical:'},
				nextVisit('nextPhysical', 'Date of next physical (if scheduled):'),
				{kind: 'textarea', key: 'dentist', label: 'Dentist:', maxLength: 2000},
				{kind: 'date', key: 'lastDentalExam', label: 'Date of last dental visit:', printLabel: 'Date of Last Visit:'},
				nextVisit('nextDentalVisit', 'Date of next dental visit (if scheduled):'),
				{kind: 'textarea', key: 'eyeProvider', label: 'Optometrist:', maxLength: 2000},
				{kind: 'date', key: 'lastEyeExam', label: 'Date of last eye exam:', printLabel: 'Date of Last Visit:'},
				nextVisit('nextEyeExam', 'Date of next eye exam (if scheduled):'),
				{
					kind: 'repeat',
					key: 'otherProviders',
					label: 'Other types of routine health care services (e.g. – podiatry, psychiatry, ENT):',
					itemLabel: 'Provider',
					maxItems: 20,
					fields: [
						{kind: 'text', key: 'service', label: 'Type of care', hint: 'e.g. Podiatry, Psychiatry, Therapy', maxLength: 255},
						{kind: 'text', key: 'provider', label: 'Provider', printLabel: '', maxLength: 255},
						{kind: 'text', key: 'phone', label: 'Phone', printLabel: '', maxLength: 50},
						{kind: 'date', key: 'lastVisit', label: 'Date of last visit', printLabel: 'last visit'},
						{kind: 'date', key: 'nextVisit', label: 'Date of next visit (optional)', printLabel: 'next visit'}
					]
				},
				{
					kind: 'textarea',
					key: 'otherRoutineServices',
					label: 'Notes on other routine care',
					hint: 'Optional.',
					printLabel: ''
				},
				{
					kind: 'textarea',
					key: 'currentConcerns',
					label: 'Are there current health concerns? If so, please describe:',
					maxLength: 16000
				},
				{kind: 'textarea', key: 'dietaryNeeds', label: 'Special dietary needs?'},
				{kind: 'choice', key: 'seizures', label: 'Seizures?', options: yesNo},
				{kind: 'choice', key: 'seizureRecords', label: 'If so, are accurate records kept?', options: yesNo},
				{kind: 'textarea', key: 'medications', label: 'Please list all current medications and prescribed reasons:'}
			]
		},
		{
			id: 'supervision',
			title: 'Section 5 – Personal Supervision and Support',
			fields: [
				{
					kind: 'choice',
					key: 'requires24h',
					label: 'Is 24-hour supervision required both at home and in the community?',
					options: yesNo
				},
				{
					kind: 'textarea',
					key: 'unsupervised',
					label:
						'If not, please describe the circumstances for which and length of time that the team has determined is safe to be without supervision:'
				},
				{
					kind: 'textarea',
					key: 'behavioralSupport',
					label: 'If Behavioral Support Interventions are currently in place, please describe or attach a recent plan:'
				}
			]
		},
		{
			id: 'transportation',
			title: 'Section 6 – Transportation Needs',
			fields: [
				{
					kind: 'textarea',
					key: 'details',
					label:
						'Please describe transportation needs and the designated plans for getting to and from work, recreation, family visits, doctors’ appointments, etc.'
				}
			]
		},
		{
			id: 'backup',
			title: 'Section 7 – Back-Up Plan',
			fields: [
				{
					kind: 'textarea',
					key: 'plan',
					label: 'Please describe your plan to ensure that a qualified substitute provider will be available in your absence.'
				}
			]
		},
		{
			id: 'weapons',
			title: 'Section 8 – Weapons',
			fields: [
				{
					kind: 'textarea',
					key: 'details',
					label: 'What type of weapons and how are they secured? If concealed carry is allowed what is the safety plan?'
				}
			]
		},
		{
			id: 'goals',
			title: 'Section 9 – Personal Goals',
			fields: [
				{
					kind: 'list',
					key: 'goals',
					label: 'Things to try and work towards over the next year:',
					itemLabel: 'Goal',
					maxItems: 20,
					maxLength: 2000
				}
			]
		},
		{
			id: 'participants',
			title: 'People participating in this support plan',
			intro: [
				'Everyone involved in developing this plan. Each participant signs to agree with the plan, in person on this device or through an emailed link.'
			],
			fields: [
				{
					kind: 'repeat',
					key: 'people',
					label: 'Participants',
					itemLabel: 'Participant',
					maxItems: 15,
					minToFinalize: 1,
					fields: [
						participantFields[0],
						{
							kind: 'text',
							key: 'title',
							label: 'Title on the plan',
							hint: 'e.g. AFH Program Manager',
							maxLength: 255
						},
						participantFields[1],
						participantFields[2]
					]
				}
			]
		}
	]
};

export interface IspParticipant {
	index: number;
	name: string;
	role: string;
	email: string;
}

export function ispParticipants(data: FormData | null | undefined): IspParticipant[] {
	const rows = getValue(data, 'participants', 'people');
	if (!Array.isArray(rows)) return [];
	return (rows as Record<string, string>[]).map((row, index) => ({
		index,
		name: row.name ?? '',
		role: row.role ?? '',
		email: row.email ?? ''
	}));
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Reasons this ISP cannot be finalized yet (empty = ready). Pass the plan's
 *  own definition for plans made with an older revision. */
export function ispFinalizeProblems(data: FormData, def: FormDef = ispDaneAfhDef): string[] {
	const problems = missingRequiredFields(def, data);
	const start = getText(data, 'header', 'planStart');
	const end = getText(data, 'header', 'planEnd');
	if (start && end && end < start) problems.push('Plan details: plan end is before plan start');
	// Same prefix the required-field messages use: the section's own title.
	const where = def.sections.find((s) => s.id === 'participants')?.title ?? 'Participants';
	ispParticipants(data).forEach((p, i) => {
		if (!p.name) problems.push(`${where}: row ${i + 1} needs a name`);
		if (!p.role) problems.push(`${where}: ${p.name || `row ${i + 1}`} needs a role`);
		if (p.email && !EMAIL_RE.test(p.email)) problems.push(`${where}: ${p.name || `row ${i + 1}`} has an invalid email`);
	});
	return problems;
}

/** Fields cleared when a new version is started from the current one. */
export function ispCopyForNewVersion(data: FormData): FormData {
	const copy: FormData = JSON.parse(JSON.stringify(data));
	if (copy.header) {
		delete copy.header.planStart;
		delete copy.header.planEnd;
	}
	return copy;
}

// ---------------------------------------------------------------------------
// Carrying a plan made with the 2014-06 layout into the current one
// ---------------------------------------------------------------------------

type Row = Record<string, string>;

function text(data: FormData, section: string, key: string): string {
	return getText(data, section, key);
}

/** Joins the non-empty parts with a blank line, so each stays its own paragraph. */
function paragraphs(...parts: string[]): string {
	return parts.map((p) => p.trim()).filter(Boolean).join('\n\n');
}

/** Clips a carried-over answer to the current field's limit so the copy always validates. */
function fit(sectionId: string, key: string, value: string): string {
	const field = ispDaneAfhDef.sections.find((s) => s.id === sectionId)?.fields.find((f) => f.key === key);
	if (!field || (field.kind !== 'text' && field.kind !== 'textarea')) return value;
	const max = field.maxLength ?? (field.kind === 'textarea' ? 8000 : 500);
	return value.length > max ? value.slice(0, max - 1) + '…' : value;
}

/** Old likes were free text; the template lists them one per bullet. */
function linesToList(value: string): string[] {
	return value
		.split('\n')
		.map((l) => l.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, '').trim())
		.filter(Boolean);
}

/**
 * Answers from a plan made with the 2014-06 layout, rearranged for the
 * current one, so a review can start from it. Nothing is dropped: fields the
 * template no longer has are folded into the nearest field it does have.
 */
function upgradeFrom2014(old: FormData): FormData {
	const conditionPlans = (getValue(old, 'health', 'conditionPlans') as Row[] | undefined) ?? [];
	const respite = (getValue(old, 'backup', 'respiteProviders') as Row[] | undefined) ?? [];
	const people = (getValue(old, 'participants', 'people') as Row[] | undefined) ?? [];
	const goals = getValue(old, 'goals', 'goals');

	const conditionText = conditionPlans
		.map((p) =>
			[p.title && `Condition: ${p.title}`, p.goal && `Goal: ${p.goal}`, p.protocol && `Protocol: ${p.protocol}`]
				.filter(Boolean)
				.join('\n')
		)
		.filter(Boolean);
	const respiteText = respite.length
		? 'Respite providers:\n' +
			respite.map((r) => `- ${[r.name, r.phone].filter(Boolean).join(', ')}`).join('\n')
		: '';
	const tasks = text(old, 'household', 'tasks');
	const compensation = text(old, 'household', 'compensation');
	const supervisionDetail = text(old, 'supervision', 'detail');

	const out: FormData = {
		header: {
			individual: text(old, 'header', 'individual'),
			adultFamilyHome: text(old, 'header', 'adultFamilyHome'),
			// The old layout only had this one line; the app filled it with the
			// case manager. ispPrefill sorts out which it is.
			irisConsultant: text(old, 'header', 'irisConsultant'),
			planStart: text(old, 'header', 'planStart'),
			planEnd: text(old, 'header', 'planEnd')
		},
		routine: {
			dailyRoutine: text(old, 'routine', 'dailyRoutine'),
			likes: linesToList(text(old, 'routine', 'likes')).map((l) => l.slice(0, 500)),
			dislikes: text(old, 'routine', 'dislikes')
		},
		adls: Object.fromEntries(
			['bathing', 'personalAppearance', 'dentalCare', 'nailCare', 'shaving', 'dressing', 'medicationAdministration', 'moneyManagement', 'other'].map(
				(k) => [k, text(old, 'adls', k)]
			)
		),
		household: {
			compensationWork: fit(
				'household',
				'compensationWork',
				paragraphs(tasks, compensation && (tasks ? `Compensation: ${compensation}` : compensation))
			),
			// The template asks about these under Household Tasks, not ADLs.
			shopping: text(old, 'adls', 'shopping'),
			mealPreparation: text(old, 'adls', 'mealPreparation'),
			laundry: text(old, 'adls', 'laundry'),
			cleaning: text(old, 'adls', 'cleaning')
		},
		health: {
			primaryDoctor: text(old, 'health', 'primaryDoctor'),
			lastPhysical: text(old, 'health', 'lastPhysical'),
			dentist: text(old, 'health', 'dentist'),
			lastDentalExam: text(old, 'health', 'lastDentalExam'),
			eyeProvider: fit('health', 'eyeProvider', text(old, 'health', 'eyeProvider')),
			lastEyeExam: text(old, 'health', 'lastEyeExam'),
			otherRoutineServices: text(old, 'health', 'otherRoutineServices'),
			currentConcerns: fit('health', 'currentConcerns', paragraphs(text(old, 'health', 'currentConcerns'), ...conditionText)),
			dietaryNeeds: text(old, 'health', 'dietaryNeeds'),
			seizures: text(old, 'health', 'seizures'),
			seizureRecords: text(old, 'health', 'seizureRecords'),
			medications: text(old, 'health', 'medications')
		},
		supervision: {
			requires24h: text(old, 'supervision', 'requires24h'),
			unsupervised: fit(
				'supervision',
				'unsupervised',
				paragraphs(supervisionDetail && `Supervision details: ${supervisionDetail}`, text(old, 'supervision', 'unsupervised'))
			),
			behavioralSupport: text(old, 'supervision', 'behavioralSupport')
		},
		transportation: {details: text(old, 'transportation', 'details')},
		backup: {plan: fit('backup', 'plan', paragraphs(text(old, 'backup', 'plan'), respiteText))},
		weapons: {details: text(old, 'weapons', 'details')},
		goals: {goals: Array.isArray(goals) ? (goals as string[]) : []},
		participants: {
			people: people.map((p) => ({name: p.name ?? '', role: p.role ?? '', email: p.email ?? ''}))
		}
	};
	return out;
}

/**
 * A plan's answers in the current layout, or null when its revision is not
 * one this app knows how to carry forward. The result still needs
 * normalizeFormData (which drops the empty answers).
 */
export function ispUpgradeData(data: FormData, fromRevision: string | null | undefined): FormData | null {
	if (fromRevision === ISP_FORM_REVISION) return data;
	if (fromRevision === ISP_FORM_REVISION_2014) return upgradeFrom2014(data);
	return null;
}
