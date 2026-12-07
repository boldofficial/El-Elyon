import {db} from '../index';
import {residents} from '../schema';
import {eq} from 'drizzle-orm';
import {AccessDeniedError, requireAdminOrSupervisorAccess, residentInScope} from '@/lib/db-helpers';
import {getClerkUser} from '@/lib/clerk';

/**
 * Admins, and supervisors at the resident's house, may prepare, finalize and
 * collect signatures on a resident's ISP and evac assessment. Throws
 * AccessDeniedError otherwise (denials are audited by residentInScope).
 */
export async function requireResidentFormManager(clerkUserId: string, residentId: string, auditDetail: string) {
	const userRole = await requireAdminOrSupervisorAccess(clerkUserId);
	const allowed = await residentInScope({clerkUserId, userRole, residentId, auditDetail});
	if (!allowed) throw new AccessDeniedError('Resident not in scope');
	const resident = await db.query.residents.findFirst({where: eq(residents.id, residentId)});
	if (!resident) throw new AccessDeniedError('Resident not in scope');
	return {userRole, resident};
}

/** Display name recorded alongside the Clerk id (finalized by, facilitated by). */
export async function actorName(clerkUserId: string): Promise<string> {
	const user = await getClerkUser(clerkUserId);
	return user?.name || 'Unknown user';
}
