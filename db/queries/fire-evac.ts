import {db} from '../index';
import {fireEvac} from '../schema';
import {and, eq} from 'drizzle-orm';
import {latestFinalFireEvac} from '@/lib/fire-evac-status';

/**
 * The resident's current evacuation assessment: the final row with the latest
 * "date completed" (or upload date). Drafts are ignored. See
 * lib/fire-evac-status.ts for the rules.
 */
export async function findLatestFinalFireEvac(residentId: string) {
	const rows = await db.query.fireEvac.findMany({
		where: and(eq(fireEvac.residentId, residentId), eq(fireEvac.status, 'final')),
	});
	return latestFinalFireEvac(rows);
}
