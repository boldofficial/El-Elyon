import {db} from '../index';
import {ispCopyLinks, ispFiles, residents} from '../schema';
import {and, eq, isNull, lt, ne, sql} from 'drizzle-orm';
import {logAudit} from '@/lib/db-helpers';
import {ispParticipants} from '@/lib/forms/isp-dane-afh';
import {contentIntegrity} from '@/lib/forms/hash';
import {FormNotFoundError, FormStateError} from '@/lib/forms/errors';
import {FormValidationError, type FormData} from '@/lib/forms/types';
import {copyRecipients, toPrintSignatures} from '@/lib/forms/signed-copy';
import {
	COPY_LINK_TTL_MS,
	LINK_RESEND_GAP_MS,
	OTP_MAX_ATTEMPTS,
	OTP_RESEND_GAP_MS,
	OTP_TTL_MS,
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
	safeEqualHex
} from '@/lib/signing';
import {sendSignedCopyEmail, sendSigningCodeEmail} from '@/lib/emails/signatures';
import {actorName, requireResidentFormManager} from './form-access';
import {listSignatures} from './isp-forms';
import type {RequestMeta} from './isp-signatures';

/**
 * Signed copies of a finalized in-app ISP (DECIDED 12/18): a manager presses
 * "Email signed copies" and everyone who signed gets a 30-day link. Opening it
 * works like remote signing: a 6-digit code to the same address, then a
 * short-lived session cookie, and only then the plan.
 */

type IspRow = typeof ispFiles.$inferSelect;
type CopyLinkRow = typeof ispCopyLinks.$inferSelect;

function assertCopyable(row: IspRow) {
	if (!row.finalizedAt || !row.contentHash) throw new FormStateError('Finalize the plan and collect signatures before sending copies');
	if (contentIntegrity(row) !== 'ok') throw new FormStateError('This plan changed after it was finalized, so copies cannot be sent');
}

export interface CopySendResult {
	sent: {name: string; maskedEmail: string}[];
	skipped: {name: string; reason: string}[];
}

/** Email a signed-copy link to everyone who signed this version of the plan. */
export async function sendSignedCopies(clerkUserId: string, ispFileId: string): Promise<CopySendResult> {
	const row = await db.query.ispFiles.findFirst({where: eq(ispFiles.id, ispFileId)});
	if (!row || row.formData == null) throw new FormNotFoundError();
	const {resident} = await requireResidentFormManager(clerkUserId, row.residentId, 'isp_copy_send_cross_location');
	assertCopyable(row);

	const signatures = (await listSignatures(row.id)).filter((s) => s.contentHash === row.contentHash);
	const recipients = copyRecipients(signatures, ispParticipants(row.formData as FormData));
	if (!recipients.length) throw new FormStateError('Nobody has signed this plan yet, so there is no signed copy to send');

	const live = await db.query.ispCopyLinks.findMany({where: and(eq(ispCopyLinks.ispFileId, row.id), isNull(ispCopyLinks.revokedAt))});
	const sentBy = await actorName(clerkUserId);
	const result: CopySendResult = {sent: [], skipped: []};

	for (const r of recipients) {
		if (!r.email || !isEmail(r.email)) {
			result.skipped.push({name: r.name, reason: 'no email address on the plan'});
			continue;
		}
		const last = live.filter((l) => l.signatureId === r.signatureId).sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime())[0];
		if (last && Date.now() - last.sentAt.getTime() < LINK_RESEND_GAP_MS) {
			result.skipped.push({name: r.name, reason: 'a copy was sent a few minutes ago'});
			continue;
		}

		const {token, tokenHash} = newLinkToken();
		const expiresAt = new Date(Date.now() + COPY_LINK_TTL_MS);
		// Email first, save second, as for signing links: if the email fails
		// nothing changes and their previous link (if any) keeps working.
		const mail = await sendSignedCopyEmail({to: r.email, recipientName: r.name, sentBy, token, expiresAt});
		if (!mail.success) {
			result.skipped.push({name: r.name, reason: `the email could not be sent (${mail.error})`});
			await logAudit({
				clerkUserId,
				event: 'isp_copy.send_failed',
				details: `Signed copy of ISP ${row.id} to ${r.name} at ${maskEmail(r.email)} could not be sent`,
				deviceId: 'system',
				location: resident.location
			});
			continue;
		}
		const [saved] = await db
			.insert(ispCopyLinks)
			.values({
				ispFileId: row.id,
				residentId: row.residentId,
				signatureId: r.signatureId,
				contentHash: row.contentHash!,
				recipientName: r.name,
				recipientEmail: r.email,
				tokenHash,
				expiresAt,
				sentBy: clerkUserId
			})
			.returning({id: ispCopyLinks.id});
		// Only the newest link per signer works.
		await db
			.update(ispCopyLinks)
			.set({revokedAt: new Date(), otpHash: null})
			.where(and(eq(ispCopyLinks.signatureId, r.signatureId), ne(ispCopyLinks.id, saved.id), isNull(ispCopyLinks.revokedAt)));
		result.sent.push({name: r.name, maskedEmail: maskEmail(r.email)});
	}

	await logAudit({
		clerkUserId,
		event: 'isp_copy.sent',
		details: `Signed copies of ISP ${row.id}: sent to ${result.sent.map((s) => `${s.name} (${s.maskedEmail})`).join(', ') || 'nobody'}${
			result.skipped.length ? `; not sent: ${result.skipped.map((s) => `${s.name} (${s.reason})`).join(', ')}` : ''
		}`.slice(0, 2000),
		deviceId: 'system',
		location: resident.location
	});
	return result;
}

// ---------------------------------------------------------------------------
// Public flow (no account: link token + emailed code)
// ---------------------------------------------------------------------------

const TOO_MANY_CODES = 'Too many wrong codes for this link. Ask the house supervisor to send you a new copy.';

export type CopyState = 'invalid' | 'expired' | 'unavailable' | 'needs_code' | 'verified';

async function loadByToken(token: string) {
	if (!isWellFormedToken(token)) return null;
	const link = await db.query.ispCopyLinks.findFirst({where: eq(ispCopyLinks.tokenHash, hashLinkToken(token))});
	if (!link) return null;
	const isp = await db.query.ispFiles.findFirst({where: eq(ispFiles.id, link.ispFileId)});
	return isp ? {link, isp} : null;
}

function stateOf(link: CopyLinkRow, isp: IspRow, sessionSecret?: string | null): CopyState {
	if (link.revokedAt) return 'invalid';
	if (link.expiresAt.getTime() < Date.now()) return 'expired';
	if (isp.formData == null || isp.contentHash !== link.contentHash || contentIntegrity(isp) !== 'ok') return 'unavailable';
	if (
		sessionSecret &&
		link.otpVerifiedAt &&
		Date.now() - link.otpVerifiedAt.getTime() < SIGN_SESSION_TTL_MS &&
		safeEqualHex(link.otpHash, hashSession(sessionSecret))
	) {
		return 'verified';
	}
	return 'needs_code';
}

/** What the landing page may show before the code is entered: no PHI. */
export async function getCopyStatus(token: string, sessionSecret?: string | null) {
	const found = await loadByToken(token);
	if (!found) return {state: 'invalid' as CopyState};
	const state = stateOf(found.link, found.isp, sessionSecret);
	return {
		state,
		recipientName: state === 'invalid' ? null : found.link.recipientName,
		maskedEmail: maskEmail(found.link.recipientEmail),
		expiresAt: found.link.expiresAt
	};
}

export async function sendCopyCode(token: string) {
	const found = await loadByToken(token);
	if (!found) throw new FormNotFoundError('This link is not valid');
	const state = stateOf(found.link, found.isp);
	if (state !== 'needs_code') throw new FormStateError(`This link cannot be used (${state})`);
	const {link} = found;
	if (link.otpAttempts >= OTP_MAX_ATTEMPTS) throw new FormValidationError(TOO_MANY_CODES);
	if (link.otpExpiresAt && Date.now() - (link.otpExpiresAt.getTime() - OTP_TTL_MS) < OTP_RESEND_GAP_MS) {
		throw new FormStateError('A code was just sent. Wait a minute before asking for another.');
	}
	const {code, otpHash} = newOtp(link.id);
	// Wrong guesses are not reset: the cap is per link.
	await db
		.update(ispCopyLinks)
		.set({otpHash, otpExpiresAt: new Date(Date.now() + OTP_TTL_MS), otpVerifiedAt: null})
		.where(and(eq(ispCopyLinks.id, link.id), isNull(ispCopyLinks.revokedAt)));
	const result = await sendSigningCodeEmail({to: link.recipientEmail, code, purpose: 'copy'});
	if (!result.success) throw new FormStateError('The code could not be emailed. Try again shortly.');
	return {maskedEmail: maskEmail(link.recipientEmail)};
}

/** Checks the code; on success returns a session secret for the cookie. */
export async function verifyCopyCode(token: string, code: string, meta: RequestMeta) {
	const found = await loadByToken(token);
	if (!found) throw new FormNotFoundError('This link is not valid');
	const {link, isp} = found;
	if (stateOf(link, isp) !== 'needs_code') throw new FormStateError('This link cannot be used');
	if (!link.otpHash || !link.otpExpiresAt || link.otpExpiresAt.getTime() < Date.now()) {
		throw new FormValidationError('The code has expired. Ask for a new one.');
	}
	if (link.otpAttempts >= OTP_MAX_ATTEMPTS) throw new FormValidationError(TOO_MANY_CODES);

	// Take this attempt's slot before comparing, in one conditional update, so
	// guesses sent at the same moment cannot share one count.
	const [slot] = await db
		.update(ispCopyLinks)
		.set({otpAttempts: sql`${ispCopyLinks.otpAttempts} + 1`})
		.where(
			and(
				eq(ispCopyLinks.id, link.id),
				isNull(ispCopyLinks.revokedAt),
				eq(ispCopyLinks.otpHash, link.otpHash),
				lt(ispCopyLinks.otpAttempts, OTP_MAX_ATTEMPTS)
			)
		)
		.returning({attempts: ispCopyLinks.otpAttempts});
	if (!slot) throw new FormValidationError('That code is no longer valid. Ask for a new one.');

	const clean = typeof code === 'string' ? code.replace(/\D/g, '') : '';
	if (!safeEqualHex(link.otpHash, hashOtp(link.id, clean))) {
		const left = OTP_MAX_ATTEMPTS - slot.attempts;
		throw new FormValidationError(left > 0 ? `That code is not right. ${left} attempt${left === 1 ? '' : 's'} left.` : TOO_MANY_CODES);
	}

	const {secret, sessionHash} = newSessionSecret();
	const [verified] = await db
		.update(ispCopyLinks)
		.set({otpHash: sessionHash, otpVerifiedAt: new Date(), otpExpiresAt: null, otpAttempts: 0})
		.where(and(eq(ispCopyLinks.id, link.id), isNull(ispCopyLinks.revokedAt), eq(ispCopyLinks.otpHash, link.otpHash)))
		.returning({id: ispCopyLinks.id});
	if (!verified) throw new FormValidationError('That code is no longer valid. Ask for a new one.');
	const resident = await db.query.residents.findFirst({where: eq(residents.id, link.residentId), columns: {location: true}});
	await logAudit({
		clerkUserId: null,
		event: 'isp_copy.opened',
		details: `${link.recipientName} opened their signed copy of ISP ${link.ispFileId} from ${meta.ip ?? 'unknown IP'}`,
		deviceId: 'remote',
		location: resident?.location ?? ''
	});
	return secret;
}

/** The signed plan, only after the emailed code was verified. */
export async function getCopyDocument(token: string, sessionSecret: string | null | undefined) {
	const found = await loadByToken(token);
	if (!found) throw new FormNotFoundError('This link is not valid');
	const {link, isp} = found;
	if (stateOf(link, isp, sessionSecret) !== 'verified') throw new FormStateError('Your session has ended. Enter a new code to continue.');

	const [resident, signatures] = await Promise.all([
		db.query.residents.findFirst({where: eq(residents.id, isp.residentId), columns: {name: true}}),
		listSignatures(isp.id)
	]);
	await db
		.update(ispCopyLinks)
		.set({viewCount: sql`${ispCopyLinks.viewCount} + 1`, lastViewedAt: new Date()})
		.where(eq(ispCopyLinks.id, link.id));
	return {
		recipientName: link.recipientName,
		residentName: resident?.name ?? '',
		versionLabel: isp.versionLabel,
		effectiveDate: isp.effectiveDate,
		formKey: isp.formKey,
		formRevision: isp.formRevision,
		formData: isp.formData,
		contentHash: isp.contentHash,
		finalizedAt: isp.finalizedAt,
		finalizedBy: isp.finalizedBy,
		expiresAt: link.expiresAt,
		signatures: toPrintSignatures(
			signatures.filter((s) => s.contentHash === isp.contentHash),
			{forCopy: true}
		)
	};
}
