import {FormData, FormDef, SimpleField, getText, getValue, missingRequiredFields} from './types';

/**
 * Dane County "Adult Family Home – Individual Support Plan" (Afh-06-2014).
 * Section structure follows the county form; long answers are plain text.
 * DHS 88 requires the plan to carry a dated statement of agreement signed by
 * everyone involved in developing it, and a review at least every 6 months.
 */
export const ISP_FORM_KEY = 'dane-afh-isp';
export const ISP_FORM_REVISION = '2014-06';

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

export const ispDaneAfhDef: FormDef = {
	key: ISP_FORM_KEY,
	revision: ISP_FORM_REVISION,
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

/** Reasons this ISP cannot be finalized yet (empty = ready). */
export function ispFinalizeProblems(data: FormData): string[] {
	const problems = missingRequiredFields(ispDaneAfhDef, data);
	const start = getText(data, 'header', 'planStart');
	const end = getText(data, 'header', 'planEnd');
	if (start && end && end < start) problems.push('Plan details: plan end is before plan start');
	ispParticipants(data).forEach((p, i) => {
		if (!p.name) problems.push(`Participants: row ${i + 1} needs a name`);
		if (!p.role) problems.push(`Participants: ${p.name || `row ${i + 1}`} needs a role`);
		if (p.email && !EMAIL_RE.test(p.email)) problems.push(`Participants: ${p.name || `row ${i + 1}`} has an invalid email`);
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
