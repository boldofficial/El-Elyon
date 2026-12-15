import {db} from '../index';
import {guardians, ispFiles, ispSignatures, locations, residentAppointments, residents} from '../schema';
import {and, desc, eq, ilike, inArray, isNotNull, isNull, or, sql} from 'drizzle-orm';
import {logAudit, requireCareAccess, residentInScope} from '@/lib/db-helpers';
import {ispCopyForNewVersion, ispDaneAfhDef, ispFinalizeProblems, ispParticipants, ispUpgradeData} from '@/lib/forms/isp-dane-afh';
import {applyVisitsToIspHealth, ISP_VISIT_STATUSES, ISP_VISIT_TYPES} from '@/lib/forms/isp-health-from-visits';
import {operationalToday} from '../queries/tasks';
import {CURRENT_ISP_FORM, getFormDef} from '@/lib/forms/registry';
import {computeContentHash, contentIntegrity} from '@/lib/forms/hash';
import {FormValidationError, getText, normalizeFormData, type FormData} from '@/lib/forms/types';
import {FormNotFoundError, FormStateError} from '@/lib/forms/errors';
import {decideActivation, summarizeSignatures, type ActivationDecision, type SignatureRecord} from '@/lib/forms/signatures';
import {actorName, requireResidentFormManager} from './form-access';

/**
 * ISPs filled in the app (Dane County AFH form), stored on isp_files rows
 * with form_data instead of a file. Lifecycle:
 *   draft (status 'draft', finalized_at null) — editable by managers only
 *   finalized (status 'draft', finalized_at set) — frozen + content-hashed,
 *     signatures collected against the hash
 *   active — made live through the existing activation path, subject to
 *     decideActivation()
 * Changes after finalizing are made in a new version.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

async function loadRow(id: string) {
	const row = await db.query.ispFiles.findFirst({where: eq(ispFiles.id, id)});
	if (!row || row.formData == null) throw new FormNotFoundError();
	return row;
}

async function loadForManager(clerkUserId: string, id: string, auditDetail: string) {
	const row = await loadRow(id);
	const {resident} = await requireResidentFormManager(clerkUserId, row.residentId, auditDetail);
	return {row, resident};
}

/** Signature rows without secrets (token/OTP hashes never leave the server). */
export function publicSignature(s: typeof ispSignatures.$inferSelect) {
	return {
		id: s.id,
		participantIndex: s.participantIndex,
		signerName: s.signerName,
		signerRole: s.signerRole,
		signerEmail: s.signerEmail,
		required: s.required,
		method: s.method as 'in_person' | 'remote',
		status: s.status as SignatureRecord['status'],
		contentHash: s.contentHash,
		signatureKind: s.signatureKind,
		signatureImage: s.signatureImage,
		typedSignature: s.typedSignature,
		signedAt: s.signedAt,
		consentedAt: s.consentedAt,
		ipAddress: s.ipAddress,
		facilitatedByName: s.facilitatedByName,
		otpVerifiedAt: s.otpVerifiedAt,
		tokenExpiresAt: s.tokenExpiresAt,
		lastSentAt: s.lastSentAt,
		sentCount: s.sentCount,
		declineReason: s.declineReason,
		declinedAt: s.declinedAt,
		createdAt: s.createdAt,
		voidedAt: s.voidedAt
	};
}

export async function listSignatures(ispFileId: string) {
	return db.query.ispSignatures.findMany({
		where: eq(ispSignatures.ispFileId, ispFileId),
		orderBy: [ispSignatures.createdAt]
	});
}

/**
 * Activation decision for a form-built ISP, or null when the business rule
 * has not been implemented yet (decideActivation throws).
 *
 * Participants nobody has asked to sign yet count as required and pending,
 * so a plan can never look "fully signed" just because a request was never
 * sent. Marking someone optional creates an explicit (optional) row.
 */
export function activationFor(
	contentHash: string | null,
	signatures: (typeof ispSignatures.$inferSelect)[],
	formData: unknown
): {decision: ActivationDecision | null; summary: ReturnType<typeof summarizeSignatures>} {
	const records: SignatureRecord[] = signatures.map(publicSignature);
	const covered = new Set(records.filter((r) => r.status !== 'voided').map((r) => r.participantIndex));
	for (const p of ispParticipants(formData as FormData)) {
		if (covered.has(p.index)) continue;
		records.push({
			id: `participant-${p.index}`,
			participantIndex: p.index,
			signerName: p.name,
			signerRole: p.role,
			required: true,
			method: 'in_person',
			status: 'pending',
			contentHash: contentHash ?? '',
			signedAt: null
		});
	}
	const summary = summarizeSignatures(contentHash, records);
	try {
		return {decision: decideActivation(summary), summary};
	} catch (error) {
		console.error('[isp-forms] decideActivation failed', error);
		return {decision: null, summary};
	}
}

/** Header, participants and "start from current plan" data for a new ISP. */
export async function ispPrefill(clerkUserId: string, residentId: string) {
	const {resident} = await requireResidentFormManager(clerkUserId, residentId, 'isp_prefill_cross_location');
	const house = await db.query.locations.findFirst({where: ilike(locations.name, resident.location)});

	const guardianRows = await db
		.select()
		.from(guardians)
		.where(
			or(
				sql`${guardians.residentIds} @> ${JSON.stringify([residentId])}::jsonb`,
				resident.guardianIds?.length ? inArray(guardians.id, resident.guardianIds) : sql`false`
			)
		);

	const people: Record<string, string>[] = [{name: resident.name, role: 'resident'}];
	for (const g of guardianRows) people.push({name: g.name, role: 'guardian', ...(g.email ? {email: g.email} : {})});
	if (resident.caseManagerName) {
		const iris = (resident.fundingAgency ?? '').toLowerCase().includes('iris');
		people.push({
			name: resident.caseManagerName,
			role: iris ? 'iris_consultant' : 'case_manager',
			...(resident.caseManagerEmail ? {email: resident.caseManagerEmail} : {})
		});
	}

	const header: Record<string, string> = {
		individual: resident.name,
		adultFamilyHome: house?.name ?? resident.location
	};
	if (resident.caseManagerName) header.caseManager = resident.caseManagerName;

	// Attended and upcoming visits fill the Health section's last/next visit
	// dates and providers, on a blank plan and on a review alike.
	const today = await operationalToday();
	const visits = await db
		.select({
			type: residentAppointments.type,
			status: residentAppointments.status,
			appointmentDate: residentAppointments.appointmentDate,
			placeName: residentAppointments.placeName
		})
		.from(residentAppointments)
		.where(
			and(
				eq(residentAppointments.residentId, residentId),
				inArray(residentAppointments.status, ISP_VISIT_STATUSES),
				inArray(residentAppointments.type, ISP_VISIT_TYPES)
			)
		);

	const blank = applyVisitsToIspHealth(normalizeFormData(ispDaneAfhDef, {header, participants: {people}}), visits, today);

	// Latest finalized in-app plan (active first) to start a review from.
	const [source] = await db
		.select()
		.from(ispFiles)
		.where(and(eq(ispFiles.residentId, residentId), isNotNull(ispFiles.formData), isNotNull(ispFiles.finalizedAt)))
		.orderBy(sql`case when ${ispFiles.status} = 'active' then 0 else 1 end`, desc(ispFiles.finalizedAt))
		.limit(1);

	// A plan made with an older layout is rearranged into the current one, so a
	// review still starts from everything it said.
	const sourceData = source ? withProfileHeader(inCurrentLayout(source), resident.caseManagerName) : null;

	return {
		blank,
		fromCurrent:
			source && sourceData
				? {
						sourceId: source.id,
						sourceLabel: source.versionLabel,
						data: applyVisitsToIspHealth(ispCopyForNewVersion(sourceData), visits, today)
					}
				: null
	};
}

/**
 * Case manager from the resident's profile when the last plan has none. Plans
 * in the old layout had one "IRIS consultant" line that the app filled with
 * the case manager, so a copy of that name is not kept as an IRIS consultant.
 */
function withProfileHeader(data: FormData | null, caseManagerName: string | null | undefined): FormData | null {
	if (!data) return null;
	const header = {...(data.header ?? {})};
	const profile = caseManagerName?.trim() ?? '';
	if (!getText(data, 'header', 'caseManager') && profile) header.caseManager = profile;
	const iris = getText(data, 'header', 'irisConsultant');
	if (iris && iris.toLowerCase() === String(header.caseManager ?? '').trim().toLowerCase()) delete header.irisConsultant;
	return {...data, header};
}

/** A stored plan's answers in the current ISP layout, or null if they cannot be carried over. */
function inCurrentLayout(row: {formKey: string | null; formRevision: string | null; formData: unknown}): FormData | null {
	if (row.formKey !== CURRENT_ISP_FORM.key || !row.formData) return null;
	const upgraded = ispUpgradeData(row.formData as FormData, row.formRevision);
	if (!upgraded) return null;
	try {
		return normalizeFormData(ispDaneAfhDef, upgraded);
	} catch (err) {
		console.error('Could not carry ISP answers into the current layout', err);
		return null;
	}
}

/** Another plan's answers in this plan's layout, for "what changed", or null. */
function comparableData(
	row: {formKey: string | null; formRevision: string | null},
	other: {formKey: string | null; formRevision: string | null; formData: unknown}
): FormData | null {
	if (other.formKey !== row.formKey || !other.formData) return null;
	if (other.formRevision === row.formRevision) return other.formData as FormData;
	// Only older -> current can be lined up; anything else is not compared.
	return row.formRevision === CURRENT_ISP_FORM.revision ? inCurrentLayout(other) : null;
}

function defaultLabel(data: FormData) {
	const start = getText(data, 'header', 'planStart');
	const end = getText(data, 'header', 'planEnd');
	return start && end ? `ISP ${start} to ${end}` : start ? `ISP from ${start}` : 'ISP (in app)';
}

export async function createIspDraft(
	clerkUserId: string,
	residentId: string,
	input: {formData: unknown; versionLabel?: string; effectiveDate?: string}
) {
	const {resident} = await requireResidentFormManager(clerkUserId, residentId, 'isp_form_create_cross_location');
	const formData = normalizeFormData(ispDaneAfhDef, input.formData);
	const effective = input.effectiveDate && DATE_RE.test(input.effectiveDate) ? input.effectiveDate : null;
	const uploadedBy = await actorName(clerkUserId);
	const [row] = await db
		.insert(ispFiles)
		.values({
			residentId,
			versionLabel: (input.versionLabel?.trim() || defaultLabel(formData)).slice(0, 255),
			effectiveDate: effective ? new Date(`${effective}T12:00:00`) : new Date(),
			status: 'draft',
			formKey: CURRENT_ISP_FORM.key,
			formRevision: CURRENT_ISP_FORM.revision,
			formData,
			uploadedBy,
			uploadedAt: new Date()
		})
		.returning();
	await logAudit({
		clerkUserId,
		event: 'isp_file.form_draft_created',
		details: `Started in-app ISP ${row.id} for resident ${residentId}`,
		deviceId: 'system',
		location: resident.location
	});
	return row;
}

/**
 * Read one in-app ISP. Care staff at the resident's house may read finalized
 * plans; drafts are for managers. Returns signatures (no secrets), integrity,
 * the activation decision and the plan to compare against.
 */
export async function getIspForm(clerkUserId: string, id: string) {
	const row = await loadRow(id);
	const userRole = await requireCareAccess(clerkUserId);
	const inScope = await residentInScope({clerkUserId, userRole, residentId: row.residentId, auditDetail: 'isp_form_read_cross_location'});
	if (!inScope) throw new FormNotFoundError();
	const role = (userRole.role ?? '').toLowerCase();
	const isManager = role === 'admin' || role === 'supervisor';
	if (!row.finalizedAt && !isManager) throw new FormNotFoundError();

	const resident = await db.query.residents.findFirst({where: eq(residents.id, row.residentId)});
	if (!resident) throw new FormNotFoundError();

	const signatures = row.finalizedAt ? await listSignatures(row.id) : [];
	const {decision, summary} = activationFor(row.contentHash, signatures, row.formData);

	// What changed: a new version is compared with the live plan; the live
	// plan with the one it replaced (so staff acknowledging it can read just
	// the changes).
	let compareTo: {label: string; data: FormData} | null = null;
	if (row.status !== 'active') {
		const active = await db.query.ispFiles.findFirst({
			where: and(eq(ispFiles.residentId, row.residentId), eq(ispFiles.status, 'active'), isNotNull(ispFiles.formData))
		});
		const data = active && active.id !== row.id ? comparableData(row, active) : null;
		if (active && data) compareTo = {label: `the current plan (${active.versionLabel})`, data};
	} else {
		const [previous] = await db
			.select()
			.from(ispFiles)
			.where(and(eq(ispFiles.residentId, row.residentId), eq(ispFiles.status, 'archived'), isNotNull(ispFiles.formData)))
			.orderBy(desc(ispFiles.archivedAt))
			.limit(1);
		const data = previous ? comparableData(row, previous) : null;
		if (previous && data) compareTo = {label: `the previous plan (${previous.versionLabel})`, data};
	}

	return {
		id: row.id,
		residentId: row.residentId,
		residentName: resident.name,
		residentLocation: resident.location,
		versionLabel: row.versionLabel,
		effectiveDate: row.effectiveDate,
		status: row.status,
		formKey: row.formKey,
		formRevision: row.formRevision,
		formData: row.formData,
		finalizedAt: row.finalizedAt,
		finalizedBy: row.finalizedBy,
		contentHash: row.contentHash,
		activatedAt: row.activatedAt,
		activatedBy: row.activatedBy,
		integrity: contentIntegrity(row),
		canManage: isManager,
		signatures: isManager ? signatures.map(publicSignature) : signatures.map(publicSignature).map((s) => ({...s, signerEmail: null, ipAddress: null})),
		signatureSummary: {
			requiredCount: summary.requiredCount,
			requiredSigned: summary.requiredSigned.length,
			requiredPending: summary.requiredPending.length,
			requiredDeclined: summary.requiredDeclined.length,
			executed: summary.executed
		},
		activation: decision,
		compareTo
	};
}

export async function updateIspDraft(
	clerkUserId: string,
	id: string,
	input: {formData?: unknown; versionLabel?: string; effectiveDate?: string}
) {
	const {row} = await loadForManager(clerkUserId, id, 'isp_form_update_cross_location');
	if (row.finalizedAt) throw new FormStateError('This plan is finalized; start a new version to make changes');
	const def = getFormDef(row.formKey, row.formRevision);
	if (!def) throw new FormStateError('Unknown form revision');

	const set: Partial<typeof ispFiles.$inferInsert> = {};
	if (input.formData !== undefined) set.formData = normalizeFormData(def, input.formData);
	if (typeof input.versionLabel === 'string' && input.versionLabel.trim()) set.versionLabel = input.versionLabel.trim().slice(0, 255);
	if (typeof input.effectiveDate === 'string') {
		if (!DATE_RE.test(input.effectiveDate)) throw new FormValidationError('Effective date must be a date');
		set.effectiveDate = new Date(`${input.effectiveDate}T12:00:00`);
	}
	if (Object.keys(set).length === 0) return row;

	const [updated] = await db
		.update(ispFiles)
		.set(set)
		.where(and(eq(ispFiles.id, id), isNull(ispFiles.finalizedAt)))
		.returning();
	if (!updated) throw new FormStateError('This plan is finalized; start a new version to make changes');
	return updated;
}

export async function finalizeIspDraft(clerkUserId: string, id: string) {
	const {row, resident} = await loadForManager(clerkUserId, id, 'isp_form_finalize_cross_location');
	if (row.finalizedAt) throw new FormStateError('This plan is already finalized');
	const def = getFormDef(row.formKey, row.formRevision);
	if (!def) throw new FormStateError('Unknown form revision');

	const formData = normalizeFormData(def, row.formData);
	const problems = ispFinalizeProblems(formData, def);
	if (problems.length) throw new FormValidationError('Finish the plan before finalizing', problems);

	const contentHash = computeContentHash(def.key, def.revision, formData);
	const finalizedBy = await actorName(clerkUserId);
	const [updated] = await db
		.update(ispFiles)
		.set({formData, contentHash, finalizedAt: new Date(), finalizedBy})
		.where(and(eq(ispFiles.id, id), isNull(ispFiles.finalizedAt)))
		.returning();
	if (!updated) throw new FormStateError('This plan is already finalized');

	await logAudit({
		clerkUserId,
		event: 'isp_file.form_finalized',
		details: `Finalized in-app ISP ${id} for resident ${row.residentId}, hash ${contentHash}`,
		deviceId: 'system',
		location: resident.location
	});
	return updated;
}

export async function discardIspDraft(clerkUserId: string, id: string) {
	const {row, resident} = await loadForManager(clerkUserId, id, 'isp_form_discard_cross_location');
	const deleted = await db
		.delete(ispFiles)
		.where(and(eq(ispFiles.id, id), isNull(ispFiles.finalizedAt), eq(ispFiles.status, 'draft')))
		.returning({id: ispFiles.id});
	if (!deleted.length) throw new FormStateError('Only unfinalized drafts can be discarded');
	await logAudit({
		clerkUserId,
		event: 'isp_file.form_draft_discarded',
		details: `Discarded in-app ISP draft ${id} for resident ${row.residentId}`,
		deviceId: 'system',
		location: resident.location
	});
}

/**
 * Called by activateISPFile for form-built rows: must be finalized, unaltered,
 * and allowed by decideActivation(). Throws FormStateError with the reasons.
 *
 * Signature gaps are the manager's call, but it has to be a deliberate one: if
 * any required signature is missing or declined, the request must carry
 * `acknowledgeSignatureGaps`, otherwise it is refused with the list. Returns the
 * acknowledged gaps so the caller can audit-log them once activation succeeds.
 */
export async function assertFormIspActivatable(
	row: typeof ispFiles.$inferSelect,
	options: {acknowledgeSignatureGaps?: boolean} = {}
): Promise<string[]> {
	if (row.formData == null) return [];
	if (!row.finalizedAt || !row.contentHash) throw new FormStateError('Finalize this plan before activating it');
	if (contentIntegrity(row) !== 'ok') throw new FormStateError('This plan was changed after it was finalized and cannot be activated');
	const {decision} = activationFor(row.contentHash, await listSignatures(row.id), row.formData);
	if (!decision) throw new FormStateError('Activation rules are not configured yet');
	if (!decision.canActivate) throw new FormStateError(decision.blockers.join(' ') || 'This plan cannot be activated yet');
	if (decision.warnings.length > 0 && !options.acknowledgeSignatureGaps) {
		throw new FormStateError(`Confirm activating with signatures missing: ${decision.warnings.join('; ')}`);
	}
	return decision.warnings;
}

/** Audit trail for a manager activating a plan that is not fully signed. */
export async function logActivationWithSignatureGaps(
	clerkUserId: string,
	row: {id: string; residentId: string},
	gaps: string[]
) {
	if (!gaps.length) return;
	const resident = await db.query.residents.findFirst({where: eq(residents.id, row.residentId), columns: {location: true}});
	await logAudit({
		clerkUserId,
		event: 'isp_file.activated_with_signature_gaps',
		details: `Activated ISP ${row.id} with ${gaps.length} signature gap(s): ${gaps.join('; ')}`.slice(0, 2000),
		deviceId: 'system',
		location: resident?.location ?? 'unknown'
	});
}

export interface SignatureProgress {
	requiredCount: number;
	requiredSigned: number;
	declined: number;
	/** Latest signature or decline, so a list can show "something changed". */
	lastActivityAt: Date | null;
}

/**
 * Signature counts for finalized in-app ISPs in a list, keyed by ISP id, so the
 * ISP workspace can show progress (and late signatures or declines) without
 * opening each plan. Same counting as the plan view, including participants
 * nobody has asked yet.
 */
export async function signatureProgressFor(
	rows: {id: string; formData: unknown; finalizedAt: Date | null; contentHash: string | null}[]
): Promise<Record<string, SignatureProgress>> {
	const sealed = rows.filter((r) => r.formData != null && r.finalizedAt && r.contentHash);
	if (!sealed.length) return {};
	const all = await db.query.ispSignatures.findMany({
		where: inArray(
			ispSignatures.ispFileId,
			sealed.map((r) => r.id)
		)
	});
	const out: Record<string, SignatureProgress> = {};
	for (const row of sealed) {
		const mine = all.filter((s) => s.ispFileId === row.id);
		const {summary} = activationFor(row.contentHash, mine, row.formData);
		const times = mine
			.flatMap((s) => [s.signedAt, s.declinedAt])
			.filter((t): t is Date => t instanceof Date)
			.map((t) => t.getTime());
		out[row.id] = {
			requiredCount: summary.requiredCount,
			requiredSigned: summary.requiredSigned.length,
			declined: summary.requiredDeclined.length,
			lastActivityAt: times.length ? new Date(Math.max(...times)) : null
		};
	}
	return out;
}
