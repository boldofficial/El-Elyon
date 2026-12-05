import { db } from '../index';
import { fireEvac, residents } from '../schema';
import { and, eq, desc, max, sql } from 'drizzle-orm';
import { requireCareAccess, requireSupervisorAccess, logAudit } from '@/lib/db-helpers';

// Mutation: List Fire Evac Plans for a resident
export async function listFireEvacPlans(clerkUserId: string, residentId: string) {
  const userRole = await requireCareAccess(clerkUserId);

  const resident = await db.query.residents.findFirst({
    where: eq(residents.id, residentId),
  });
  if (!resident) throw new Error('Resident not found');

  const userLocations =
    userRole.role === 'admin' ? [] : userRole.locations || [];
    
  if (
    userRole.role !== 'admin' &&
    !userLocations.includes(resident.location)
  ) {
    throw new Error('Access denied to view Fire Evac plans for this resident');
  }

  // Drafts (in-app assessments not yet finalized) are only for the people
  // preparing them. Drafts have no version, so they sort first.
  const canSeeDrafts = userRole.role === 'admin' || userRole.role === 'supervisor';
  const plans = await db.query.fireEvac.findMany({
    where: canSeeDrafts
      ? eq(fireEvac.residentId, residentId)
      : and(eq(fireEvac.residentId, residentId), eq(fireEvac.status, 'final')),
    orderBy: [sql`${fireEvac.version} desc nulls first`, desc(fireEvac.createdAt)],
  });

  return plans;
}

// Mutation: Create Fire Evac Plan
export async function createFireEvacPlan(args: {
  residentId: string;
  fileStorageId: string;
  fileName: string;
  fileSize: number;
  contentType: string;
  mobilityNeeds?: string;
  assistanceRequired?: string;
  medicalEquipment?: string;
  specialInstructions?: string;
  notes?: string;
  uploadedBy: string;
}) {
  const {
    residentId,
    fileStorageId,
    fileName,
    fileSize,
    contentType,
    mobilityNeeds,
    assistanceRequired,
    medicalEquipment,
    specialInstructions,
    notes,
    uploadedBy,
  } = args;

  await requireCareAccess(uploadedBy); // Allow care staff to upload plans

  // Get current resident's location for the plan record
  const resident = await db.query.residents.findFirst({
    where: eq(residents.id, residentId),
  });
  
  if (!resident) throw new Error('Resident not found');

  const nextVersion = await nextFireEvacVersion(residentId);

  const [newPlan] = await db.insert(fireEvac).values({
    residentId,
    location: resident.location,
    version: nextVersion,
    mobilityNeeds,
    assistanceRequired,
    medicalEquipment,
    specialInstructions,
    fileStorageId,
    fileName,
    fileSize,
    contentType,
    notes,
    createdBy: uploadedBy,
    createdAt: new Date(),
  }).returning();

  if (!newPlan) {
    throw new Error('Failed to create Fire Evac plan');
  }

  await logAudit({
    clerkUserId: uploadedBy,
    event: 'fire_evac.created',
    details: `Created Fire Evac plan ${newPlan.id} for resident ${residentId}, version ${nextVersion}`,
    deviceId: 'system',
    location: resident.location,
  });

  return newPlan;
}

/**
 * Next version number for a resident's evac assessments. Drafts have no
 * version (it is assigned when they become final), so take the max.
 */
export async function nextFireEvacVersion(residentId: string): Promise<number> {
  const [row] = await db
    .select({ top: max(fireEvac.version) })
    .from(fireEvac)
    .where(eq(fireEvac.residentId, residentId));
  return (row?.top ?? 0) + 1;
}
