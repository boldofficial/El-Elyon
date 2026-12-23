// db/mutations/recreation-suggestions.ts
//
// Posting, changing and removing the ideas homes can pick from each week.
// Only admins and holders of Manage Recreation; the rules themselves live in
// lib/home-activities.ts. Nothing here touches what a home planned or did:
// picking a suggestion copied its details.

import {and, eq, isNull} from 'drizzle-orm';
import {db} from '../index';
import {recreationSuggestions} from '../schema';
import {
	ActivityValidationError,
	canManageRecreation,
	suggestionsOpen,
	validateSuggestion,
} from '@/lib/home-activities';
import {
	getHomesForSuggestions,
	loadRecreationViewer,
	operationalToday,
} from '../queries/home-activities';
import {resolveStaffName} from './appointments';
import {ActivityConflictError, deny} from './home-activities';

/** The form has room for three. More can be added by posting again. */
const POST_MAX = 3;

async function requireManager(clerkUserId: string) {
	const viewer = await loadRecreationViewer(clerkUserId);
	if (!canManageRecreation(viewer)) await deny(viewer, 'recreation_suggestions_not_allowed');
}

/** Posts one to three suggestions for a week: all of them, or none. */
export async function postSuggestions(
	clerkUserId: string,
	raw: Record<string, unknown>
): Promise<{ids: string[]}> {
	await requireManager(clerkUserId);
	const items = raw.suggestions;
	if (!Array.isArray(items) || items.length === 0 || items.length > POST_MAX) {
		throw new ActivityValidationError(`Post between 1 and ${POST_MAX} suggestions`);
	}
	const [today, homes, createdByNameSnapshot] = await Promise.all([
		operationalToday(),
		getHomesForSuggestions(),
		resolveStaffName(clerkUserId),
	]);
	const now = Date.now();
	const rows = await db
		.insert(recreationSuggestions)
		.values(
			items.map((item, index) => ({
				...validateSuggestion(
					{...(item !== null && typeof item === 'object' ? item : {}), weekStart: raw.weekStart},
					{today, homes}
				),
				createdBy: clerkUserId,
				createdByNameSnapshot,
				// A millisecond apart, so they list in the order they were written.
				createdAt: new Date(now + index),
			}))
		)
		.returning({id: recreationSuggestions.id});
	return {ids: rows.map((row) => row.id)};
}

/** Changes a suggestion ({action: 'edit', ...}) or takes it down ('remove'). */
export async function changeSuggestion(
	clerkUserId: string,
	id: string,
	raw: Record<string, unknown>
): Promise<{id: string}> {
	await requireManager(clerkUserId);
	if (raw.action !== 'edit' && raw.action !== 'remove') {
		throw new ActivityValidationError('Choose what to do with this suggestion');
	}
	const live = and(eq(recreationSuggestions.id, id), isNull(recreationSuggestions.removedAt));
	const existing = await db.query.recreationSuggestions.findFirst({where: live});
	if (!existing) throw new ActivityConflictError('This suggestion has already been removed');
	const today = await operationalToday();
	if (!suggestionsOpen(existing.weekStart, today)) {
		throw new ActivityConflictError('That week is over, so its suggestions are locked');
	}

	const [updated] = await db
		.update(recreationSuggestions)
		.set(
			raw.action === 'remove'
				? {removedAt: new Date(), removedBy: clerkUserId}
				: {
						// It stays in the week it was posted for.
						...validateSuggestion(
							{...raw, weekStart: existing.weekStart},
							{today, homes: await getHomesForSuggestions()}
						),
						updatedAt: new Date(),
						updatedBy: clerkUserId,
					}
		)
		.where(live)
		.returning({id: recreationSuggestions.id});
	if (!updated) throw new ActivityConflictError('This suggestion has already been removed');
	return updated;
}
