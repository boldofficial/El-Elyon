// src/components/care/clockOutModel.ts
//
// What to say before someone clocks out. Both warnings are asked once and
// never block: pressing Clock Out again always goes ahead.

import type {TonightActivity} from '@/db/queries/home-activities';
import type {WaterTemperatureStatus} from '@/db/queries/water-temperature';
import {resolveClockOutDecision} from './waterTemperatureEntryModel';

export type ClockOutWarnings = {
	/** The water temperature check is outstanding. */
	water: string | null;
	/** Outings planned for today that nobody has confirmed. */
	activities: TonightActivity[];
};

/** Null means there is nothing to say, so clock-out goes straight ahead. */
export function clockOutWarnings(
	waterStatus: WaterTemperatureStatus,
	activities: TonightActivity[]
): ClockOutWarnings | null {
	const water = resolveClockOutDecision({status: waterStatus, confirmed: false}).warning;
	return water || activities.length > 0 ? {water, activities} : null;
}

/** Longest a clock-out waits to find out whether there is a question to ask. */
const ASK_TIMEOUT_MS = 3000;

/**
 * Tonight's unanswered outings at this home. Any failure or a slow answer
 * counts as nothing to ask: this must never stand between staff and clocking out.
 */
export async function loadActivitiesToConfirm(location: string): Promise<TonightActivity[]> {
	try {
		const res = await fetch(`/api/care/activities?tonight=${encodeURIComponent(location)}`, {
			signal: AbortSignal.timeout(ASK_TIMEOUT_MS),
		});
		if (!res.ok) return [];
		const body: {activities?: TonightActivity[]} = await res.json();
		return body.activities ?? [];
	} catch {
		return [];
	}
}
