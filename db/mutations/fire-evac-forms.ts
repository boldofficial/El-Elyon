import {db} from '../index';
import {complianceAlerts, fireEvac, locations, residents} from '../schema';
import {and, eq, ilike, sql} from 'drizzle-orm';
import {logAudit, requireCareAccess, residentInScope} from '@/lib/db-helpers';
import {fireEvacAssessmentDef, fireEvacFinalizeProblems} from '@/lib/forms/fire-evac-assessment';
import {CURRENT_FIRE_EVAC_FORM, getFormDef} from '@/lib/forms/registry';
import {computeContentHash, contentIntegrity} from '@/lib/forms/hash';
import {FormValidationError, normalizeFormData, type FormData} from '@/lib/forms/types';
import {FormNotFoundError, FormStateError} from '@/lib/forms/errors';
import {findLatestFinalFireEvac} from '../queries/fire-evac';
import {actorName, requireResidentFormManager} from './form-access';

/**
 * Resident Evacuation Assessments (F-62373) filled in the app.
 *
 * Lifecycle: draft (editable, invisible to staff/inspectors/compliance) →
 * final (frozen, versioned, content-hashed, starts the 12-month clock).
 * Corrections are made by starting a new assessment, never by editing a
 * final one.
 */

async function loadForManager(clerkUserId: string, id: string, auditDetail: string) {
	const row = await db.query.fireEvac.findFirst({where: eq(fireEvac.id, id)});
	if (!row) throw new FormNotFoundError();
	const {resident} = await requireResidentFormManager(clerkUserId, row.residentId, auditDetail);
	return {row, resident};
}

async function houseFor(locationName: string) {
	return db.query.locations.findFirst({where: ilike(locations.name, locationName)});
}

/** Header values for a new assessment, from the resident and their house. */
export async function fireEvacPrefill(clerkUserId: string, residentId: string) {
	const {resident} = await requireResidentFormManager(clerkUserId, residentId, 'fire_evac_prefill_cross_location');
	const house = await houseFor(resident.location);
	const latest = await findLatestFinalFireEvac(residentId);
	const header: Record<string, string> = {
		facilityName: house?.name ?? resident.location,
		residentName: resident.name
	};
	if (house?.address) header.facilityAddress = house.address;
	return {
		blank: normalizeFormData(fireEvacAssessmentDef, {header}),
		// Offered as "start from the last assessment": ratings carried over for
		// re-evaluation; date and evaluators cleared because they must be new.
		fromLatest:
			latest?.formData && latest.formKey === CURRENT_FIRE_EVAC_FORM.key
				? (() => {
						const copy = JSON.parse(JSON.stringify(latest.formData)) as FormData;
						copy.header = {...(copy.header ?? {}), ...header};
						delete copy.header.dateCompleted;
						delete copy.header.evaluators;
						return {sourceId: latest.id, sourceVersion: latest.version, data: copy};
					})()
				: null
	};
}

export async function createFireEvacDraft(clerkUserId: string, residentId: string, rawFormData: unknown) {
	const {resident} = await requireResidentFormManager(clerkUserId, residentId, 'fire_evac_form_create_cross_location');
	const formData = normalizeFormData(fireEvacAssessmentDef, rawFormData);
	const [row] = await db
		.insert(fireEvac)
		.values({
			residentId,
			location: resident.location,
			version: null,
			status: 'draft',
			formKey: CURRENT_FIRE_EVAC_FORM.key,
			formRevision: CURRENT_FIRE_EVAC_FORM.revision,
			formData,
			createdBy: clerkUserId,
			createdAt: new Date(),
			updatedAt: new Date()
		})
		.returning();
	await logAudit({
		clerkUserId,
		event: 'fire_evac.form_draft_created',
		details: `Started evacuation assessment ${row.id} for resident ${residentId}`,
		deviceId: 'system',
		location: resident.location
	});
	return row;
}

/**
 * Read one form-built assessment. Care staff at the resident's house may read
 * final assessments (they act on them in a fire); drafts are for managers.
 */
export async function getFireEvacForm(clerkUserId: string, id: string) {
	const row = await db.query.fireEvac.findFirst({where: eq(fireEvac.id, id)});
	if (!row || !row.formData) throw new FormNotFoundError();
	const userRole = await requireCareAccess(clerkUserId);
	const inScope = await residentInScope({
		clerkUserId,
		userRole,
		residentId: row.residentId,
		auditDetail: 'fire_evac_form_read_cross_location'
	});
	if (!inScope) throw new FormNotFoundError();
	if (row.status === 'draft') {
		await requireResidentFormManager(clerkUserId, row.residentId, 'fire_evac_form_read_draft');
	}
	const resident = await db.query.residents.findFirst({where: eq(residents.id, row.residentId)});
	if (!resident) throw new FormNotFoundError();
	return {
		...row,
		residentName: resident.name,
		integrity: contentIntegrity(row)
	};
}

export async function updateFireEvacDraft(clerkUserId: string, id: string, rawFormData: unknown) {
	const {row} = await loadForManager(clerkUserId, id, 'fire_evac_form_update_cross_location');
	const def = getFormDef(row.formKey, row.formRevision);
	if (!def) throw new FormStateError('Unknown form revision');
	const formData = normalizeFormData(def, rawFormData);
	const [updated] = await db
		.update(fireEvac)
		.set({formData, updatedAt: new Date()})
		.where(and(eq(fireEvac.id, id), eq(fireEvac.status, 'draft')))
		.returning();
	if (!updated) throw new FormStateError('This assessment is final and can no longer be edited');
	return updated;
}

export async function finalizeFireEvacDraft(clerkUserId: string, id: string, todayIso: string) {
	const {row, resident} = await loadForManager(clerkUserId, id, 'fire_evac_form_finalize_cross_location');
	if (row.status !== 'draft') throw new FormStateError('This assessment is already final');
	const def = getFormDef(row.formKey, row.formRevision);
	if (!def) throw new FormStateError('Unknown form revision');

	const formData = normalizeFormData(def, row.formData);
	const problems = fireEvacFinalizeProblems(formData, todayIso);
	if (problems.length) throw new FormValidationError('Finish the assessment before finalizing', problems);

	const completedAt = new Date(`${formData.header.dateCompleted as string}T12:00:00`);
	const contentHash = computeContentHash(def.key, def.revision, formData);
	const finalizedBy = await actorName(clerkUserId);

	// One statement: the status guard stops a double finalize, and the version
	// is computed from the resident's other final rows at the same moment.
	const [finalRow] = await db
		.update(fireEvac)
		.set({
			status: 'final',
			formData,
			contentHash,
			completedAt,
			finalizedAt: new Date(),
			finalizedBy,
			updatedAt: new Date(),
			version: sql`(select coalesce(max(f2.version), 0) + 1 from fire_evac f2 where f2.resident_id = ${row.residentId})`
		})
		.where(and(eq(fireEvac.id, id), eq(fireEvac.status, 'draft')))
		.returning();
	if (!finalRow) throw new FormStateError('This assessment is already final');

	// A completed assessment satisfies the reminder (admission or annual).
	await db
		.update(complianceAlerts)
		.set({active: false, status: 'resolved'})
		.where(
			and(
				eq(complianceAlerts.type, 'fire_evac'),
				eq(complianceAlerts.active, true),
				sql`${complianceAlerts.metadata}->>'residentId' = ${row.residentId}`
			)
		);

	await logAudit({
		clerkUserId,
		event: 'fire_evac.form_finalized',
		details: `Finalized evacuation assessment ${id} (v${finalRow.version}) for resident ${row.residentId}, hash ${contentHash}`,
		deviceId: 'system',
		location: resident.location
	});
	return finalRow;
}

export async function discardFireEvacDraft(clerkUserId: string, id: string) {
	const {row, resident} = await loadForManager(clerkUserId, id, 'fire_evac_form_discard_cross_location');
	const deleted = await db
		.delete(fireEvac)
		.where(and(eq(fireEvac.id, id), eq(fireEvac.status, 'draft')))
		.returning({id: fireEvac.id});
	if (!deleted.length) throw new FormStateError('Only drafts can be discarded');
	await logAudit({
		clerkUserId,
		event: 'fire_evac.form_draft_discarded',
		details: `Discarded evacuation assessment draft ${id} for resident ${row.residentId}`,
		deviceId: 'system',
		location: resident.location
	});
}
