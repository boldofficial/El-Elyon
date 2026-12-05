import {
	FormData,
	FormDef,
	RatingField,
	RatingItemText,
	getText,
	missingRequiredFields
} from './types';

/**
 * Wisconsin DHS F-62373 (Rev. 04/09), Resident Evacuation Assessment.
 * Item text is copied from the state form so the print view matches it.
 * Required within 3 days of admission (DHS 83.35(5), 88.05(4)(d)2a and b).
 */
export const FIRE_EVAC_FORM_KEY = 'wi-dhs-f62373';
export const FIRE_EVAC_FORM_REVISION = '2009-04';

function rating(key: string, item: RatingItemText): RatingField {
	return {kind: 'rating', key, label: item.term, item, requiredToFinalize: true};
}

export const fireEvacAssessmentDef: FormDef = {
	key: FIRE_EVAC_FORM_KEY,
	revision: FIRE_EVAC_FORM_REVISION,
	title: 'Resident Evacuation Assessment',
	formNumber: 'F-62373 (Rev. 04/09)',
	preamble: [
		'Completion of this form is required per DHS 83.35(5) and 88.05(4)(d)2a and b, Wisconsin Administrative Code, within 3 days of admission and must be retained in the resident’s record. Failure to complete this form could result in Department sanctions.',
		'The ability of residents to successfully use a means of egress depends on how they will perform in an actual emergency. This sample checklist has been adapted from the Fire Safety Evaluation System, Appendix F of Chapter 51, which appears in the 1985 Life Safety Code.',
		'To successfully rate each resident, the evaluator should not speculate on a resident’s behavior during an emergency, but instead, should consult with someone who has observed the resident in a crisis situation. A spirit of cooperation must be fostered among all personnel involved, i.e., fire inspectors, building inspectors, owners, operators and staff, to correctly determine the resident risk factors. During a real fire emergency, some residents are not likely to perform as well as they do in drill situations. Therefore, ratings based on commonly observed examples of poor performance provide the best indication of actual behavior due to the unusually stressful conditions of an actual fire.'
	],
	sections: [
		{
			id: 'header',
			title: 'Facility and resident',
			fields: [
				{kind: 'text', key: 'facilityName', label: 'Name – Facility', requiredToFinalize: true},
				{kind: 'date', key: 'dateCompleted', label: 'Date Form Completed', requiredToFinalize: true},
				{kind: 'text', key: 'facilityAddress', label: 'Address'},
				{kind: 'text', key: 'residentName', label: 'Name – Resident', requiredToFinalize: true},
				{kind: 'text', key: 'roomNumber', label: 'Apartment or Room Number'},
				{kind: 'text', key: 'evaluators', label: 'Name – Evaluators', requiredToFinalize: true}
			]
		},
		{
			id: 'resistance',
			title: 'I. Risk of Resistance',
			intro: [
				'This means there is a reasonable possibility that during an emergency evacuation, the resident may resist leaving the facility. Mere complaining or arguing is not considered resistance.'
			],
			fields: [
				rating('minimal', {
					number: '1',
					term: 'MINIMAL RISK',
					description:
						'The resident can be classified as minimal risk (no specific evidence to suggest that the resident may resist evacuation).'
				}),
				rating('mild', {
					number: '2',
					term: 'MILD RESISTANCE',
					description:
						'The resident has exhibited mild resistance (the resident may mildly resist leaving the facility, such as mildly resisting instructions from the staff, or hiding from the staff during a situation similar to a fire emergency).'
				}),
				rating('strong', {
					number: '3',
					term: 'STRONG RESISTANCE',
					description:
						'The resident has exhibited strong resistance. Resident may offer resistance that requires the full attention of one or more staff members.',
					examplesHeading: 'Examples include:',
					examples: [
						'Struggling in a situation similar enough to a fire emergency to react that the behavior could recur during a fire emergency.',
						'Totally refusing to cooperate in a situation similar enough to a fire emergency.',
						'Hiding in a similar situation and once found, continuing to offer resistance.'
					]
				})
			]
		},
		{
			id: 'mobility',
			title: 'II. Impaired Mobility',
			intro: [
				'This means that the resident is physically limited in his/her ability to leave the home unassisted. The ratings should reflect and/or be based on: present physical environment in the building; the resident lying awake on his/her bed; how easily the resident can leave, given the presence of physical barriers that hinder movement (such as stairs), the resident’s ability to get out of bed or chair which he/she normally uses, the resident’s ability to use devices that aid movement (such as wheelchairs, walkers, crutches and/or leg braces — credit is given only if such devices are always available for emergency evacuation), the resident’s ability to use the most accessible route out of the facility, and the influence of any routine medication that slows his/her movement.'
			],
			fields: [
				rating('selfStarting', {
					number: '1',
					term: 'SELF STARTING',
					description:
						'Means the resident is physically able to start and complete an evacuation without physical assistance.'
				}),
				rating('slow', {
					number: '2',
					term: 'SLOW',
					description:
						'Means the resident prepares to leave and travels to the exit, for an area of refuge, at a speed significantly slower than norms. (Specifically, not within a period of 90 seconds.)'
				}),
				rating('limitedAssistance', {
					number: '3',
					term: 'NEEDS LIMITED ASSISTANCE',
					description:
						'Means that the resident may require some initial or brief intermittent assistance, but can accomplish most of the evacuation without assistance. Total time required for staff to assist the resident, and for the resident to evacuate the facility, should not exceed the required evacuation time for the facility.',
					examplesHeading: 'Examples include:',
					examples: [
						'The resident needs help to get into a wheelchair.',
						'The resident needs help to descend stairs.',
						'The resident needs help to get out of bed.',
						'The resident needs help to open a door.'
					]
				}),
				rating('fullAssistance', {
					number: '4a',
					term: 'NEEDS FULL ASSISTANCE',
					description:
						'Needs full assistance or very slow. Needs full assistance means the resident may require physical assistance from a staff member during most of the evacuation or the total time required for staff assistance and for the resident to evacuate the facility, is greater than the required evacuation time for the facility.',
					examplesHeading: 'Examples include:',
					examples: [
						'The resident may need to be carried from the building.',
						'The resident needs help to get into a wheelchair and must be wheeled out of the building.',
						'The resident needs help to get into leg braces and needs help to descend steps.'
					]
				}),
				rating('verySlow', {
					number: '4b',
					term: 'VERY SLOW',
					description:
						'Means the time necessary for the resident to prepare to leave and travel from his/her bedroom to the exit is so long that the staff cannot permit the resident to evacuate unassisted. Specifically, if the resident cannot leave and exit within 150 seconds.'
				})
			]
		},
		{
			id: 'consciousness',
			title: 'III. Impaired Consciousness',
			intro: [
				'This means the resident could experience a partial or total loss of consciousness in a fire emergency.'
			],
			fields: [
				rating('noRisk', {
					number: '1',
					term: 'NO SIGNIFICANT RISK',
					description:
						'Means the resident is not subject to loss of consciousness or has had fewer than six (6) episodes of consciousness loss (partial and/or total) during the three months preceding the ratings.'
				}),
				rating('partial', {
					number: '2',
					term: 'PARTIALLY IMPAIRED',
					description:
						'Means the resident has had at least six episodes of consciousness loss in the last three months, and the most severe of these episodes was only a partial loss of consciousness, and the resident would still be able to participate somewhat in his/her own evacuation.',
					examplesHeading: 'Examples include:',
					examples: [
						'Mild seizures (partial or petite mal)',
						'Dizzy spells',
						'Intoxication',
						'Any other partially incapacitating impairment of consciousness'
					]
				}),
				rating('total', {
					number: '3',
					term: 'TOTALLY IMPAIRED',
					description:
						'Means the resident has had at least six episodes of consciousness loss in the last three months, with the most severe being a total or severely incapacitating loss of consciousness, and requiring full assistance of at least one staff member to get out of the building.',
					examplesHeading: 'Examples include:',
					examples: [
						'Severe seizures (generalized or grand mal)',
						'Fainting spells',
						'Intoxication',
						'Any other total or severely incapacitating loss of consciousness'
					]
				})
			]
		},
		{
			id: 'extraStaff',
			title: 'IV. Need for Extra Staff',
			intro: [
				'There is specific evidence that more than one staff member may be needed to evacuate the resident. “Specific evidence” means two or more persons have been previously required to assist the resident and could be required during a real fire emergency.',
				'When rating the resident on this category, disregard the presence of staff members who appear unusually strong or weak.'
			],
			fields: [
				rating('oneStaff', {
					number: '1',
					term: 'NEEDS ONLY ONE STAFF',
					description:
						'Means there is no specific evidence that the resident needs help from two or more persons in a fire emergency.'
				}),
				rating('twoStaffLimited', {
					number: '2',
					term: 'NEEDS LIMITED ASSISTANCE FROM TWO STAFF',
					description:
						'Means the resident requires some initial or brief assistance from two persons but will otherwise need help from no more than one person.',
					examplesHeading: 'Examples include:',
					examples: [
						'Resident needs two persons to get into a wheelchair',
						'Resident needs two persons to descend stairs in the building.'
					]
				}),
				rating('twoStaffFull', {
					number: '3',
					term: 'NEEDS FULL ASSISTANCE FROM TWO STAFF',
					description:
						'Means the resident requires assistance from two persons during most of the evacuation.',
					examplesHeading: 'Examples include:',
					examples: [
						'Resident may need to be carried from the building requiring two persons',
						'Resident needs two persons to get into a wheelchair and to get the wheelchair down a flight of stairs',
						'Resident may vigorously resist an evacuation and two persons would be required to get him/her out.'
					]
				})
			]
		},
		{
			id: 'instructions',
			title: 'V. Response to Instructions (Staff Directed Evacuation)',
			intro: [
				'This means the resident’s ability to receive, comprehend, and follow-through with simple instructions. Since residents do not respond equally well to all staff members, the resident should be rated on his/her response to a staff member whose directions he/she is least likely to follow.'
			],
			fields: [
				rating('follows', {
					number: '1',
					term: 'FOLLOWS INSTRUCTIONS',
					description:
						'Means the resident can usually be depended upon to receive, comprehend, remember and follow simple instructions.'
				}),
				rating('supervision', {
					number: '2',
					term: 'REQUIRES SUPERVISION',
					description:
						'Means the resident is generally dependable and needs to be guided, reminded, reassured or otherwise accompanied during his/her evacuation, but will not require the exclusive attention of a staff member.',
					examplesHeading: 'Examples could include a resident who:',
					examples: [
						'Is deaf or hearing impaired and sometimes misinterprets communication from staff using sign language.',
						'Sometimes forgets instructions after a brief period of time',
						'Is sometimes distracted or confused and fails to follow-through with instructions',
						'Is sometimes groggy and may fail to listen carefully or follow-through with instructions',
						'Is sometimes uncooperative without apparent cause',
						'Is confused and sometimes becomes “lost” in a familiar place.'
					]
				}),
				rating('considerableAttention', {
					number: '3',
					term: 'REQUIRES CONSIDERABLE ATTENTION OR MAY NOT RESPOND',
					description:
						'Means the resident may fail to receive, understand or follow through with instructions and may require most of the attention of a staff member during the resident’s evacuation.',
					examplesHeading: 'Examples include a resident who:',
					examples: [
						'Sometimes does not understand simple instructions.',
						'May not respond to instructions from a particular staff member.',
						'Is sometimes emotionally upset and is, therefore, unable to follow instructions',
						'Is deaf or hearing impaired and the staff cannot communicate reliably with the resident',
						'Is easily forgetful, easily confused or easily distracted.'
					]
				})
			]
		},
		{
			id: 'alarm',
			title: 'VI. Waking Response to Alarm',
			intro: ['This means the fire alarm may fail to awaken the resident.'],
			fields: [
				rating('probable', {
					number: '1',
					term: 'RESPONSE PROBABLE',
					description:
						'Means the resident has demonstrated his/her ability to respond to the fire alarm during periods of sleep. This demonstration should be conducted under conditions simulating sleeping patterns, i.e., without hearing aide, after taking night-time medications. Also the resident should be alert enough to follow simple instructions. A device such as an alarm clock that makes a sound similar to, but not louder than the fire alarm, may be used.'
				}),
				rating('notProbable', {
					number: '2',
					term: 'RESPONSE NOT PROBABLE',
					description:
						'Means that the resident has not been tested for his/her ability to wake up to the fire alarm, that the resident failed to demonstrate his/her ability to respond to the alarm or that one or more of the following conditions are true:',
					examples: [
						'The building does not have an alarm system meeting the requirements of Chapter 21, or the alarm is not very loud where the resident sleeps (doors should be closed and barriers kept in place when testing the loudness of the fire alarm).',
						'Medication taken by the resident before retiring differs in type or the amount is increased from the medication taken in waking hours.',
						'The resident has a readily apparent hearing impairment or removed his/her hearing aid when sleeping.',
						'There is some specific evidence that the resident is an exceptionally sound sleeper, i.e., did not awaken during some particularly loud clamor or racket; staff members have had to vigorously shake resident to wake him/her, etc.'
					]
				})
			]
		},
		{
			id: 'drills',
			title: 'VII. Response to Fire Drills (Self-Directed Evacuation)',
			intro: [
				'This is the ability of the resident to make a decision to leave the building as demonstrated by his/her performance during fire drills. There are three basic tasks under this category that a resident must perform reliably and without instructions or supervision.'
			],
			fields: [
				rating('initiates', {
					number: '1',
					term: 'INITIATES AND COMPLETES EVACUATION PROMPTLY',
					yesText:
						'A “YES” score is given if the resident has demonstrated response to an alarm or warning of a fire by starting and completing the evacuation without delay.',
					noText: 'A “NO” score is given when:',
					noExamples: [
						'The resident does not react to the alarm until alerted by a staff member.',
						'The resident spends an excessive amount of time preparing to leave, i.e., getting dressed, seeing what everyone else is doing.',
						'The resident has a hearing impairment and must be alerted by a staff member.',
						'The resident is sometimes upset or confused and may seek out a staff member before evacuating.',
						'The resident will reliably start an evacuation but is easily distracted and requires some supervision.'
					]
				}),
				rating('backup', {
					number: '2',
					term: 'CHOOSES AND COMPLETES BACK-UP STRATEGY',
					yesText:
						'A “YES” score is given if the resident has demonstrated the ability to select an alternative means of escape or to take any other appropriate action if the primary escape route is blocked.',
					noText:
						'A “NO” score is given to those residents who are unlikely to select a good course of action if the primary escape route cannot be used. This is, if they have not been trained to find an alternative escape route, to find an area of refuge, or to perform other appropriate actions. An example is a resident who lacks the conceptual ability to understand about fire hazards and blocked escape routes and, therefore, needs supervision.'
				}),
				rating('staysSafe', {
					number: '3',
					term: 'STAYS AT DESIGNATED LOCATION IN A SAFE AREA',
					yesText:
						'A “YES” score is given if the resident has demonstrated that he/she will stay at a designated safe location during fire drills.',
					examplesHeading: 'Examples include:',
					examples: [
						'The resident has been specifically trained to remain at the designated location in a safe area and has done so without the presence of staff members in three of the last four fire drills.',
						'The facility uses a tree, telephone pole, or a detached and remote building as the designated location and the resident has demonstrated that he/she will remain there without staff presence in three of the last four fire drills.',
						'The resident is physically immobile and, therefore, cannot leave the designated location.',
						'The resident may tend to wander, but a reliable resident has been assigned to keep him/her at the designated location without using any force or coercion in three of the last four fire drills.'
					],
					noText: 'A “NO” score is given to:',
					noExamples: [
						'A resident who has not been trained to stay at a designated location without staff supervision.',
						'A resident who has been trained but has failed to demonstrate this capability in three of the last four fire drills.'
					]
				})
			],
			footnote: [
				'In all three basic tasks mentioned, the resident shall be credited only if specifically trained or instructed in the task and only if he/she has demonstrated the desired response at three of the last four fire drills. When the task has not been tested in four fire drills, then the performance can be evaluated on the last two testing opportunities.',
				'Ratings must be based on demonstrated performance. Anyone not trained must be given the higher score. A resident must be rated assuming that a fire might find him/her in a common situation where he/she is least likely to respond well to an emergency, i.e., after being awakened at night.'
			]
		},
		{
			id: 'remarks',
			title: 'Evaluator’s Remarks',
			fields: [{kind: 'textarea', key: 'remarks', label: 'Evaluator’s Remarks'}]
		}
	]
};

/**
 * Reasons this assessment cannot be finalized yet (empty = ready).
 * Decided 2026-12-01: every item must be answered Yes/No/N/A; there is no
 * "exactly one Yes per section" rule, because real assessments mark a section
 * like VI with N/A + No.
 */
export function fireEvacFinalizeProblems(data: FormData, todayIso: string): string[] {
	const problems = missingRequiredFields(fireEvacAssessmentDef, data);
	const completed = getText(data, 'header', 'dateCompleted');
	if (completed && completed > todayIso) {
		problems.push('Facility and resident: Date Form Completed cannot be in the future');
	}
	return problems;
}
