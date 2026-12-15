import {db} from '../index';
import {ispFiles, ispSignatures, residents} from '../schema';
import {and, desc, eq, inArray, lt, sql} from 'drizzle-orm';
import {logAudit} from '@/lib/db-helpers';
import {ispParticipants, signerRoleLabel} from '@/lib/forms/isp-dane-afh';
import {contentIntegrity} from '@/lib/forms/hash';
import {FormNotFoundError, FormStateError} from '@/lib/forms/errors';
import {FormValidationError, type FormData} from '@/lib/forms/types';
import {
	CONSENT_VERSION,
	LINK_RESEND_GAP_MS,
	OTP_MAX_ATTEMPTS,
	OTP_RESEND_GAP_MS,
	OTP_TTL_MS,
	SIGN_LINK_TTL_MS,
	SIGN_SESSION_TTL_MS,
	hashLinkToken,
	hashOtp,
	hashSession,
	isEmail,
	isWellFormedToken,
	maskEmail,
	newLinkToken,
	newOtp,
	newSessionSecret,
	safeEqualHex,
	type SignatureInput
} from '@/lib/signing';
import {sendSigningCodeEmail, sendSigningLinkEmail} from '@/lib/emails/signatures';
import {actorName, requireResidentFormManager} from './form-access';
import {publicSignature} from './isp-forms';

type SignatureRow = typeof ispSignatures.$inferSelect;
type IspRow = typeof ispFiles.$inferSelect;

export interface RequestMeta {
	ip: string | null;
	userAgent: string | null;
	deviceId?: string | null;
}

/** A finalized, unaltered, not-archived in-app ISP, or a FormStateError. */
function assertSignable(row: IspRow) {
	if (row.formData == null) throw new FormNotFoundError();
	if (!row.finalizedAt || !row.contentHash) throw new FormStateError('Finalize the plan before collecting signatures');
	if (row.status === 'archived') throw new FormStateError('This plan has been replaced and can no longer be signed');
	if (contentIntegrity(row) !== 'ok') throw new FormStateError('This plan changed after it was finalized and cannot be signed');
}

async function loadSignableForManager(clerkUserId: string, ispFileId: string, auditDetail: string) {
	const row = await db.query.ispFiles.findFirst({where: eq(ispFiles.id, ispFileId)});
	if (!row) throw new FormNotFoundError();
	const {resident} = await requireResidentFormManager(clerkUserId, row.residentId, auditDetail);
	assertSignable(row);
	return {row, resident, participants: ispParticipants(row.formData as FormData)};
}

function participantAt(participants: ReturnType<typeof ispParticipants>, index: unknown) {
	const i = typeof index === 'number' ? index : Number.NaN;
	const p = Number.isInteger(i) ? participants[i] : undefined;
	if (!p) throw new FormValidationError('Choose a participant from the plan');
	return p;
}

async function liveRowsFor(ispFileId: string, participantIndex: number) {
	return db.query.ispSignatures.findMany({
		where: and(
			eq(ispSignatures.ispFileId, ispFileId),
			eq(ispSignatures.participantIndex, participantIndex),
			inArray(ispSignatures.status, ['pending', 'signed'])
		)
	});
}

/**
 * Whether a new request for this participant is required. Asking someone again
 * (after a decline, or resending a link) keeps what the manager last chose,
 * e.g. "Not required", unless the caller says otherwise.
 */
async function requiredFor(ispFileId: string, participantIndex: number, explicit: boolean | undefined) {
	if (typeof explicit === 'boolean') return explicit;
	const [latest] = await db
		.select({required: ispSignatures.required})
		.from(ispSignatures)
		.where(
			and(
				eq(ispSignatures.ispFileId, ispFileId),
				eq(ispSignatures.participantIndex, participantIndex),
				inArray(ispSignatures.status, ['pending', 'signed', 'declined'])
			)
		)
		.orderBy(desc(ispSignatures.createdAt))
		.limit(1);
	return latest?.required ?? true;
}

// ---------------------------------------------------------------------------
// Manager actions (signed-in admin / supervisor at the resident's house)
// ---------------------------------------------------------------------------

/**
 * Sign on this device: the facilitator is signed in; the participant signs on
 * the same screen. Completes a pending request for that participant if there
 * is one (cancelling its emailed link), otherwise creates a new row.
 */
export async function signInPerson(
	clerkUserId: string,
	ispFileId: string,
	input: {participantIndex: number; signature: SignatureInput; consent: boolean; required?: boolean},
	meta: RequestMeta
) {
	if (input.consent !== true) throw new FormValidationError('The signer must agree to sign electronically');
	const {row, resident, participants} = await loadSignableForManager(clerkUserId, ispFileId, 'isp_sign_in_person_cross_location');
	const p = participantAt(participants, input.participantIndex);
	const live = await liveRowsFor(ispFileId, p.index);
	if (live.some((r) => r.status === 'signed')) throw new FormStateError(`${p.name} has already signed`);

	const facilitatedByName = await actorName(clerkUserId);
	const now = new Date();
	const signed = {
		method: 'in_person',
		status: 'signed',
		contentHash: row.contentHash!,
		signatureKind: input.signature.signatureKind,
		signatureImage: input.signature.signatureKind === 'drawn' ? input.signature.signatureImage : null,
		typedSignature: input.signature.signatureKind === 'typed' ? input.signature.typedSignature : null,
		consentVersion: CONSENT_VERSION,
		consentedAt: now,
		signedAt: now,
		ipAddress: meta.ip,
		userAgent: meta.userAgent?.slice(0, 1000) ?? null,
		deviceId: meta.deviceId?.slice(0, 255) ?? null,
		facilitatedBy: clerkUserId,
		facilitatedByName,
		tokenHash: null,
		tokenExpiresAt: null,
		otpHash: null,
		otpExpiresAt: null
	} as const;

	let saved: SignatureRow | undefined;
	const pending = live.find((r) => r.status === 'pending');
	if (pending) {
		[saved] = await db
			.update(ispSignatures)
			.set(signed)
			.where(and(eq(ispSignatures.id, pending.id), eq(ispSignatures.status, 'pending')))
			.returning();
	} else {
		[saved] = await db
			.insert(ispSignatures)
			.values({
				...signed,
				ispFileId,
				residentId: row.residentId,
				participantIndex: p.index,
				signerName: p.name,
				signerRole: p.role,
				signerEmail: p.email || null,
				required: await requiredFor(ispFileId, p.index, input.required),
				createdBy: clerkUserId
			})
			.returning();
	}
	if (!saved) throw new FormStateError('This signature request changed; refresh and try again');

	await logAudit({
		clerkUserId,
		event: 'isp_signature.signed_in_person',
		details: `${p.name} (${p.role}) signed ISP ${ispFileId} in person, hash ${row.contentHash}`,
		deviceId: meta.deviceId ?? 'system',
		location: resident.location
	});
	return publicSignature(saved);
}

/**
 * Email a signing link to a participant. Reuses (and re-keys) a pending
 * remote request for the same participant, so only the newest link works.
 */
export async function sendSigningLink(
	clerkUserId: string,
	ispFileId: string,
	input: {participantIndex: number; email: string; required?: boolean}
) {
	const email = typeof input.email === 'string' ? input.email.trim() : '';
	if (!isEmail(email)) throw new FormValidationError('Enter a valid email address');
	const {row, resident, participants} = await loadSignableForManager(clerkUserId, ispFileId, 'isp_sign_link_cross_location');
	const p = participantAt(participants, input.participantIndex);
	const live = await liveRowsFor(ispFileId, p.index);
	if (live.some((r) => r.status === 'signed')) throw new FormStateError(`${p.name} has already signed`);

	const pending = live.find((r) => r.status === 'pending');
	if (pending?.lastSentAt && Date.now() - pending.lastSentAt.getTime() < LINK_RESEND_GAP_MS) {
		throw new FormStateError('A link was sent a few minutes ago. Wait 10 minutes before sending another.');
	}

	const {token, tokenHash} = newLinkToken();
	const now = new Date();
	const expiresAt = new Date(now.getTime() + SIGN_LINK_TTL_MS);
	const required = await requiredFor(ispFileId, p.index, input.required);

	// Email first, save second. If the email fails nothing changes: the
	// participant's current link keeps working and the manager can retry at
	// once (the 10-minute resend gap only starts once a link really went out).
	const result = await sendSigningLinkEmail({
		to: email,
		signerName: p.name,
		requestedBy: await actorName(clerkUserId),
		token,
		expiresAt
	});
	if (!result.success) {
		await logAudit({
			clerkUserId,
			event: 'isp_signature.link_send_failed',
			details: `Signing link for ${p.name} (${p.role}) on ISP ${ispFileId} to ${maskEmail(email)} could not be sent`,
			deviceId: 'system',
			location: resident.location
		});
		throw new FormStateError(`The email could not be sent (${result.error}). Nothing was changed; try again or sign in person.`);
	}

	const fields = {
		method: 'remote',
		signerEmail: email,
		required,
		contentHash: row.contentHash!,
		tokenHash,
		tokenExpiresAt: expiresAt,
		otpHash: null,
		otpExpiresAt: null,
		otpAttempts: 0,
		otpVerifiedAt: null,
		lastSentAt: now
	} as const;

	let saved: SignatureRow | undefined;
	if (pending) {
		[saved] = await db
			.update(ispSignatures)
			.set({...fields, sentCount: sql`${ispSignatures.sentCount} + 1`})
			.where(and(eq(ispSignatures.id, pending.id), eq(ispSignatures.status, 'pending')))
			.returning();
	} else {
		[saved] = await db
			.insert(ispSignatures)
			.values({
				...fields,
				ispFileId,
				residentId: row.residentId,
				participantIndex: p.index,
				signerName: p.name,
				signerRole: p.role,
				status: 'pending',
				sentCount: 1,
				createdBy: clerkUserId
			})
			.returning();
	}
	if (!saved) {
		// Someone signed or cancelled while the email was going out; the link
		// just sent leads to "not valid", which is the truth.
		throw new FormStateError('This signature request changed while the email was being sent. Refresh to see where it stands.');
	}

	await logAudit({
		clerkUserId,
		event: 'isp_signature.link_sent',
		details: `Signing link for ${p.name} (${p.role}) on ISP ${ispFileId} to ${maskEmail(email)}`,
		deviceId: 'system',
		location: resident.location
	});
	return publicSignature(saved);
}

/** Cancel a pending request (its link stops working). Signed rows are permanent. */
export async function voidSignatureRequest(clerkUserId: string, signatureId: string) {
	const sig = await db.query.ispSignatures.findFirst({where: eq(ispSignatures.id, signatureId)});
	if (!sig) throw new FormNotFoundError();
	const {resident} = await requireResidentFormManager(clerkUserId, sig.residentId, 'isp_sign_void_cross_location');
	const [voided] = await db
		.update(ispSignatures)
		.set({status: 'voided', voidedAt: new Date(), voidedBy: clerkUserId, tokenHash: null, otpHash: null})
		.where(and(eq(ispSignatures.id, signatureId), eq(ispSignatures.status, 'pending')))
		.returning();
	if (!voided) throw new FormStateError('Only pending requests can be cancelled');
	await logAudit({
		clerkUserId,
		event: 'isp_signature.voided',
		details: `Cancelled signature request ${signatureId} for ${sig.signerName} on ISP ${sig.ispFileId}`,
		deviceId: 'system',
		location: resident.location
	});
	return publicSignature(voided);
}

/**
 * Mark a participant as not required to sign (e.g. a consultant who attended
 * but does not sign). Recorded as an optional pending request; they can still
 * sign later.
 */
export async function markSignatureOptional(clerkUserId: string, ispFileId: string, participantIndex: number) {
	const {row, resident, participants} = await loadSignableForManager(clerkUserId, ispFileId, 'isp_sign_optional_cross_location');
	const p = participantAt(participants, participantIndex);
	const live = await liveRowsFor(ispFileId, p.index);
	if (live.some((r) => r.status === 'signed')) throw new FormStateError(`${p.name} has already signed`);
	let saved: SignatureRow | undefined;
	const pending = live.find((r) => r.status === 'pending');
	if (pending) {
		[saved] = await db.update(ispSignatures).set({required: false}).where(eq(ispSignatures.id, pending.id)).returning();
	} else {
		[saved] = await db
			.insert(ispSignatures)
			.values({
				ispFileId,
				residentId: row.residentId,
				contentHash: row.contentHash!,
				participantIndex: p.index,
				signerName: p.name,
				signerRole: p.role,
				signerEmail: p.email || null,
				required: false,
				method: 'in_person',
				status: 'pending',
				createdBy: clerkUserId
			})
			.returning();
	}
	await logAudit({
		clerkUserId,
		event: 'isp_signature.marked_optional',
		details: `${p.name} (${p.role}) marked not required to sign ISP ${ispFileId}`,
		deviceId: 'system',
		location: resident.location
	});
	return publicSignature(saved!);
}

// ---------------------------------------------------------------------------
// Public remote-signing flow (no account: link token + emailed code)
// ---------------------------------------------------------------------------

const TOO_MANY_CODES = 'Too many wrong codes for this link. Ask the person who asked you to sign to send a new link.';

export type SigningState = 'invalid' | 'expired' | 'signed' | 'declined' | 'unavailable' | 'needs_code' | 'verified';

async function loadByToken(token: string) {
	if (!isWellFormedToken(token)) return null;
	const sig = await db.query.ispSignatures.findFirst({where: eq(ispSignatures.tokenHash, hashLinkToken(token))});
	if (!sig) return null;
	const isp = await db.query.ispFiles.findFirst({where: eq(ispFiles.id, sig.ispFileId)});
	return isp ? {sig, isp} : null;
}

function stateOf(sig: SignatureRow, isp: IspRow, sessionSecret?: string | null): SigningState {
	if (sig.status === 'signed') return 'signed';
	if (sig.status === 'declined') return 'declined';
	if (sig.status !== 'pending' || sig.method !== 'remote') return 'invalid';
	if (!sig.tokenExpiresAt || sig.tokenExpiresAt.getTime() < Date.now()) return 'expired';
	try {
		assertSignable(isp);
	} catch {
		return 'unavailable';
	}
	if (sig.contentHash !== isp.contentHash) return 'unavailable';
	if (
		sessionSecret &&
		sig.otpVerifiedAt &&
		Date.now() - sig.otpVerifiedAt.getTime() < SIGN_SESSION_TTL_MS &&
		safeEqualHex(sig.otpHash, hashSession(sessionSecret))
	) {
		return 'verified';
	}
	return 'needs_code';
}

/** What the landing page may show before the code is entered: no PHI. */
export async function getSigningStatus(token: string, sessionSecret?: string | null) {
	const found = await loadByToken(token);
	if (!found) return {state: 'invalid' as SigningState};
	const state = stateOf(found.sig, found.isp, sessionSecret);
	return {
		state,
		signerName: state === 'invalid' ? null : found.sig.signerName,
		maskedEmail: found.sig.signerEmail ? maskEmail(found.sig.signerEmail) : null,
		signedAt: found.sig.status === 'signed' ? found.sig.signedAt : null
	};
}

export async function sendSigningCode(token: string) {
	const found = await loadByToken(token);
	if (!found) throw new FormNotFoundError('This link is not valid');
	const state = stateOf(found.sig, found.isp);
	if (state !== 'needs_code' && state !== 'verified') throw new FormStateError(`This link cannot be used (${state})`);
	const {sig} = found;
	if (sig.otpAttempts >= OTP_MAX_ATTEMPTS) throw new FormValidationError(TOO_MANY_CODES);
	// otpExpiresAt - TTL = when the last code was sent.
	if (sig.otpExpiresAt && Date.now() - (sig.otpExpiresAt.getTime() - OTP_TTL_MS) < OTP_RESEND_GAP_MS) {
		throw new FormStateError('A code was just sent. Wait a minute before asking for another.');
	}
	const {code, otpHash} = newOtp(sig.id);
	await db
		.update(ispSignatures)
		// Wrong guesses are NOT reset here: the cap is per link, so asking for
		// fresh codes never buys more guesses.
		.set({otpHash, otpExpiresAt: new Date(Date.now() + OTP_TTL_MS), otpVerifiedAt: null})
		.where(and(eq(ispSignatures.id, sig.id), eq(ispSignatures.status, 'pending')));
	const result = await sendSigningCodeEmail({to: sig.signerEmail!, code});
	if (!result.success) throw new FormStateError('The code could not be emailed. Try again shortly.');
	return {maskedEmail: maskEmail(sig.signerEmail!)};
}

/** Checks the code; on success returns a session secret for the cookie. */
export async function verifySigningCode(token: string, code: string, meta: RequestMeta) {
	const found = await loadByToken(token);
	if (!found) throw new FormNotFoundError('This link is not valid');
	const {sig, isp} = found;
	if (stateOf(sig, isp) !== 'needs_code') throw new FormStateError('This link cannot be used');
	if (!sig.otpHash || !sig.otpExpiresAt || sig.otpExpiresAt.getTime() < Date.now()) {
		throw new FormValidationError('The code has expired. Ask for a new one.');
	}
	if (sig.otpAttempts >= OTP_MAX_ATTEMPTS) throw new FormValidationError(TOO_MANY_CODES);

	// Take this attempt's slot before checking the code, in one conditional
	// update. Checking a count read earlier would let many guesses sent at the
	// same moment all be tried against it.
	const [slot] = await db
		.update(ispSignatures)
		.set({otpAttempts: sql`${ispSignatures.otpAttempts} + 1`})
		.where(
			and(
				eq(ispSignatures.id, sig.id),
				eq(ispSignatures.status, 'pending'),
				eq(ispSignatures.otpHash, sig.otpHash),
				lt(ispSignatures.otpAttempts, OTP_MAX_ATTEMPTS)
			)
		)
		.returning({attempts: ispSignatures.otpAttempts});
	if (!slot) throw new FormValidationError('That code is no longer valid. Ask for a new one.');

	const clean = typeof code === 'string' ? code.replace(/\D/g, '') : '';
	if (!safeEqualHex(sig.otpHash, hashOtp(sig.id, clean))) {
		const left = OTP_MAX_ATTEMPTS - slot.attempts;
		throw new FormValidationError(left > 0 ? `That code is not right. ${left} attempt${left === 1 ? '' : 's'} left.` : TOO_MANY_CODES);
	}

	const {secret, sessionHash} = newSessionSecret();
	const [verified] = await db
		.update(ispSignatures)
		.set({otpHash: sessionHash, otpVerifiedAt: new Date(), otpExpiresAt: null, otpAttempts: 0})
		.where(and(eq(ispSignatures.id, sig.id), eq(ispSignatures.status, 'pending'), eq(ispSignatures.otpHash, sig.otpHash)))
		.returning({id: ispSignatures.id});
	if (!verified) throw new FormValidationError('That code is no longer valid. Ask for a new one.');
	const resident = await db.query.residents.findFirst({where: eq(residents.id, sig.residentId), columns: {location: true}});
	await logAudit({
		clerkUserId: null,
		event: 'isp_signature.code_verified',
		details: `${sig.signerName} verified email code for ISP ${sig.ispFileId} from ${meta.ip ?? 'unknown IP'}`,
		deviceId: 'remote',
		location: resident?.location ?? ''
	});
	return secret;
}

async function requireVerified(token: string, sessionSecret: string | null | undefined) {
	const found = await loadByToken(token);
	if (!found) throw new FormNotFoundError('This link is not valid');
	if (stateOf(found.sig, found.isp, sessionSecret) !== 'verified') {
		throw new FormStateError('Your session has ended. Enter a new code to continue.');
	}
	return found;
}

/** The plan itself, only after the emailed code was verified. */
export async function getSigningDocument(token: string, sessionSecret: string | null | undefined) {
	const {sig, isp} = await requireVerified(token, sessionSecret);
	const resident = await db.query.residents.findFirst({where: eq(residents.id, isp.residentId), columns: {name: true}});
	return {
		signerName: sig.signerName,
		signerRole: signerRoleLabel(sig.signerRole),
		residentName: resident?.name ?? '',
		versionLabel: isp.versionLabel,
		formKey: isp.formKey,
		formRevision: isp.formRevision,
		formData: isp.formData,
		contentHash: isp.contentHash,
		finalizedAt: isp.finalizedAt,
		finalizedBy: isp.finalizedBy
	};
}

export async function submitRemoteSignature(
	token: string,
	sessionSecret: string | null | undefined,
	input: {signature: SignatureInput; consent: boolean; contentHash: string},
	meta: RequestMeta
) {
	if (input.consent !== true) throw new FormValidationError('Please agree to sign electronically');
	const {sig, isp} = await requireVerified(token, sessionSecret);
	// The page echoes back the hash it displayed: proof the signer saw this content.
	if (input.contentHash !== isp.contentHash) throw new FormStateError('The plan changed while you were reviewing it. Reload the page.');
	const now = new Date();
	const [saved] = await db
		.update(ispSignatures)
		.set({
			status: 'signed',
			signatureKind: input.signature.signatureKind,
			signatureImage: input.signature.signatureKind === 'drawn' ? input.signature.signatureImage : null,
			typedSignature: input.signature.signatureKind === 'typed' ? input.signature.typedSignature : null,
			consentVersion: CONSENT_VERSION,
			consentedAt: now,
			signedAt: now,
			ipAddress: meta.ip,
			userAgent: meta.userAgent?.slice(0, 1000) ?? null,
			otpHash: null
		})
		.where(and(eq(ispSignatures.id, sig.id), eq(ispSignatures.status, 'pending')))
		.returning();
	if (!saved) throw new FormStateError('This request was already completed');
	const resident = await db.query.residents.findFirst({where: eq(residents.id, sig.residentId), columns: {location: true}});
	await logAudit({
		clerkUserId: null,
		event: 'isp_signature.signed_remote',
		details: `${sig.signerName} (${sig.signerRole}) signed ISP ${sig.ispFileId} remotely from ${meta.ip ?? 'unknown IP'}, hash ${isp.contentHash}`,
		deviceId: 'remote',
		location: resident?.location ?? ''
	});
	return {signedAt: saved.signedAt};
}

export async function declineRemoteSignature(token: string, sessionSecret: string | null | undefined, reason: string, meta: RequestMeta) {
	const {sig} = await requireVerified(token, sessionSecret);
	const why = (typeof reason === 'string' ? reason.trim() : '').slice(0, 2000);
	if (why.length < 3) throw new FormValidationError('Tell us briefly why you are not signing');
	const [saved] = await db
		.update(ispSignatures)
		.set({status: 'declined', declineReason: why, declinedAt: new Date(), ipAddress: meta.ip, userAgent: meta.userAgent?.slice(0, 1000) ?? null, otpHash: null, signedAt: null})
		.where(and(eq(ispSignatures.id, sig.id), eq(ispSignatures.status, 'pending')))
		.returning();
	if (!saved) throw new FormStateError('This request was already completed');
	const resident = await db.query.residents.findFirst({where: eq(residents.id, sig.residentId), columns: {location: true}});
	await logAudit({
		clerkUserId: null,
		event: 'isp_signature.declined',
		details: `${sig.signerName} declined to sign ISP ${sig.ispFileId}`,
		deviceId: 'remote',
		location: resident?.location ?? ''
	});
}
