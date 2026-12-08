// Fill the ISP's "4. Health" exam dates and providers from the resident's
// recorded appointments, so a new plan or review starts current.
//
// Only visits marked "attended" count: a scheduled, missed or cancelled
// appointment says nothing about when the resident was last seen.

import type {FormData, FormValue} from './types';

export type IspVisit = {
	type: string;
	status: string;
	/** YYYY-MM-DD */
	appointmentDate: string;
	placeName: string;
};

const HEALTH_FROM_VISIT = [
	{type: 'primary_care', dateKey: 'lastPhysical', providerKey: 'primaryDoctor'},
	{type: 'dental', dateKey: 'lastDentalExam', providerKey: 'dentist'},
	{type: 'vision', dateKey: 'lastEyeExam', providerKey: 'eyeProvider'},
] as const;

export const ISP_VISIT_TYPES = HEALTH_FROM_VISIT.map((m) => m.type);

export function applyVisitsToIspHealth(data: FormData, visits: IspVisit[]): FormData {
	const copy: FormData = JSON.parse(JSON.stringify(data));
	const health: Record<string, FormValue> = {...(copy.health ?? {})};

	for (const {type, dateKey, providerKey} of HEALTH_FROM_VISIT) {
		const latest = visits
			.filter((v) => v.type === type && v.status === 'attended')
			.sort((a, b) => b.appointmentDate.localeCompare(a.appointmentDate))[0];
		if (!latest) continue;

		const current = typeof health[dateKey] === 'string' ? (health[dateKey] as string) : '';
		// ISO dates compare correctly as strings. A newer visit replaces the
		// date copied from the last plan; an older one never does.
		if (latest.appointmentDate > current) health[dateKey] = latest.appointmentDate;

		// The appointment records the clinic, while the last plan may name the
		// doctor, so the provider is only filled when it is blank.
		const provider = typeof health[providerKey] === 'string' ? (health[providerKey] as string).trim() : '';
		if (!provider && latest.placeName.trim()) health[providerKey] = latest.placeName.trim();
	}

	copy.health = health;
	return copy;
}
