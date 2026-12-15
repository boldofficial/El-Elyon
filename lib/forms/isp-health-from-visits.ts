// Fill the ISP's Health section from the resident's recorded appointments,
// so a new plan or review starts current:
//   - an attended visit is the "date of last visit";
//   - an upcoming scheduled one is the "date of next visit".
// A missed, cancelled or postponed appointment says nothing either way.
//
// Primary care, dental and vision have their own lines on the template. Other
// regular care (podiatry, mental health, therapy, specialists) goes in the
// "other providers" list, one row per clinic.

import type {FormData, FormValue} from './types';

export type IspVisit = {
	type: string;
	status: string;
	/** YYYY-MM-DD */
	appointmentDate: string;
	placeName: string;
};

/** Health fields that hold one provider each. */
const HEALTH_FROM_VISIT = [
	{type: 'primary_care', dateKey: 'lastPhysical', nextKey: 'nextPhysical', providerKey: 'primaryDoctor'},
	{type: 'dental', dateKey: 'lastDentalExam', nextKey: 'nextDentalVisit', providerKey: 'dentist'},
	{type: 'vision', dateKey: 'lastEyeExam', nextKey: 'nextEyeExam', providerKey: 'eyeProvider'}
] as const;

/** Appointment types that become rows of the "other providers" list, with the row's type of care. */
/** Matches the form's limit on the list, so a prefill always validates. */
const MAX_OTHER_PROVIDERS = 20;

const OTHER_PROVIDER_TYPES: Record<string, string> = {
	podiatry: 'Podiatry',
	mental_health: 'Mental health',
	therapy: 'Therapy',
	specialist: 'Specialist'
};

export const ISP_VISIT_TYPES = [...HEALTH_FROM_VISIT.map((m) => m.type), ...Object.keys(OTHER_PROVIDER_TYPES)];
export const ISP_VISIT_STATUSES = ['attended', 'scheduled'];

type Row = Record<string, string>;

function latestAttended(visits: IspVisit[]) {
	return visits.filter((v) => v.status === 'attended').sort((a, b) => b.appointmentDate.localeCompare(a.appointmentDate))[0];
}

function nextScheduled(visits: IspVisit[], today: string) {
	return visits
		.filter((v) => v.status === 'scheduled' && v.appointmentDate >= today)
		.sort((a, b) => a.appointmentDate.localeCompare(b.appointmentDate))[0];
}

function str(v: FormValue | undefined) {
	return typeof v === 'string' ? v : '';
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * @param data answers in the current ISP layout.
 * @param today the operational date (YYYY-MM-DD). Next-visit dates already in
 *   the past are stale copies from the last plan, so they are cleared.
 */
export function applyVisitsToIspHealth(data: FormData, visits: IspVisit[], today: string): FormData {
	const copy: FormData = JSON.parse(JSON.stringify(data));
	const health: Record<string, FormValue> = {...(copy.health ?? {})};

	for (const {type, dateKey, nextKey, providerKey} of HEALTH_FROM_VISIT) {
		const ofType = visits.filter((v) => v.type === type);
		const latest = latestAttended(ofType);
		// ISO dates compare correctly as strings. A newer visit replaces the
		// date copied from the last plan; an older one never does.
		if (latest && latest.appointmentDate > str(health[dateKey])) health[dateKey] = latest.appointmentDate;

		const next = nextScheduled(ofType, today);
		if (next) health[nextKey] = next.appointmentDate;
		else if (str(health[nextKey]) && str(health[nextKey]) < today) delete health[nextKey];

		// The appointment records the clinic, while the last plan may name the
		// doctor, so the provider is only filled when it is blank.
		const place = (latest ?? next)?.placeName.trim() ?? '';
		if (!str(health[providerKey]).trim() && place) health[providerKey] = place;
	}

	{
		const rows: Row[] = Array.isArray(health.otherProviders) ? (health.otherProviders as Row[]).map((r) => ({...r})) : [];
		for (const row of rows) {
			if (row.nextVisit && row.nextVisit < today) delete row.nextVisit;
		}

		// One row per clinic: the place name is what an appointment knows.
		const byPlace = new Map<string, IspVisit[]>();
		for (const v of visits) {
			if (!(v.type in OTHER_PROVIDER_TYPES) || !v.placeName.trim()) continue;
			const key = `${v.type}|${v.placeName.trim().toLowerCase()}`;
			byPlace.set(key, [...(byPlace.get(key) ?? []), v]);
		}
		for (const group of byPlace.values()) {
			const latest = latestAttended(group);
			const next = nextScheduled(group, today);
			if (!latest && !next) continue;
			const place = group[0].placeName.trim();
			let row = rows.find((r) => sameName(r.provider ?? '', place));
			if (!row) {
				if (rows.length >= MAX_OTHER_PROVIDERS) continue;
				row = {service: OTHER_PROVIDER_TYPES[group[0].type], provider: place};
				rows.push(row);
			}
			if (latest && latest.appointmentDate > (row.lastVisit ?? '')) row.lastVisit = latest.appointmentDate;
			if (next) row.nextVisit = next.appointmentDate;
		}
		if (rows.length) health.otherProviders = rows;
	}

	copy.health = health;
	return copy;
}
