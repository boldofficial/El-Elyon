/**
 * Shared rules for resident evacuation assessments (fire_evac rows), so the
 * compliance cron, compliance dashboard, inspector view and document lists
 * agree on which assessment counts and when the next one is due.
 *
 * - Only `status = 'final'` rows count. Drafts never satisfy or reset the clock.
 * - The 12-month clock runs from the form's "Date Form Completed"
 *   (completed_at), falling back to created_at for uploaded files.
 * - A resident with no final assessment owes one within 3 days of admission
 *   (DHS 83.35(5) / 88.05(4)(d)), counted from placementDate ?? createdAt.
 */

const DAY = 24 * 60 * 60 * 1000;
export const FIRE_EVAC_PERIOD_MS = 365 * DAY;
export const FIRE_EVAC_ADMISSION_DAYS = 3;

export interface FireEvacLike {
	status: string | null;
	completedAt: Date | null;
	createdAt: Date | null;
}

export function isFinalFireEvac(row: FireEvacLike): boolean {
	return (row.status ?? 'final') === 'final';
}

/** When this assessment was done, for due-date purposes. */
export function fireEvacAnchorDate(row: FireEvacLike): Date | null {
	return row.completedAt ?? row.createdAt ?? null;
}

export function fireEvacDueDate(row: FireEvacLike): Date | null {
	const anchor = fireEvacAnchorDate(row);
	return anchor ? new Date(anchor.getTime() + FIRE_EVAC_PERIOD_MS) : null;
}

/** The final assessment with the latest anchor date, or null. */
export function latestFinalFireEvac<T extends FireEvacLike>(rows: T[]): T | null {
	let best: T | null = null;
	let bestTime = -Infinity;
	for (const row of rows) {
		if (!isFinalFireEvac(row)) continue;
		const t = fireEvacAnchorDate(row)?.getTime() ?? -Infinity;
		if (best === null || t > bestTime) {
			best = row;
			bestTime = t;
		}
	}
	return best;
}

/** Deadline for the first assessment of a newly admitted resident. */
export function admissionFireEvacDueDate(resident: {
	placementDate: Date | null;
	createdAt: Date | null;
}): Date | null {
	const anchor = resident.placementDate ?? resident.createdAt;
	return anchor ? new Date(anchor.getTime() + FIRE_EVAC_ADMISSION_DAYS * DAY) : null;
}

export type FireEvacDueState = 'ok' | 'due-soon' | 'overdue';

export function fireEvacDueState(due: Date, now: Date, leadDays = 30): FireEvacDueState {
	const days = Math.ceil((due.getTime() - now.getTime()) / DAY);
	if (days < 0) return 'overdue';
	if (days <= leadDays) return 'due-soon';
	return 'ok';
}
