import type {PrintSignature} from '@/components/forms/printForm';
import {signerRoleLabel, type IspParticipant} from './isp-dane-afh';

/**
 * Pure helpers for signed ISP copies (DECIDED 12/18: a manager emails a link
 * to everyone who signed; the link opens the plan with its signatures and
 * signature certificate). Shared with the plan view so both print alike.
 */

/** The fields of a signature row these helpers read (server row or API JSON). */
export interface SignatureLike {
	id: string;
	participantIndex: number | null;
	signerName: string;
	signerRole: string;
	signerEmail: string | null;
	required: boolean;
	method: string;
	status: string;
	signedAt: Date | string | null;
	declinedAt?: Date | string | null;
	signatureImage: string | null;
	typedSignature: string | null;
	facilitatedByName: string | null;
	ipAddress: string | null;
	declineReason: string | null;
	lastSentAt?: Date | string | null;
}

export interface CopyRecipient {
	signatureId: string;
	participantIndex: number | null;
	name: string;
	/** Null when neither the signature nor the participants list has an address. */
	email: string | null;
}

function time(v: Date | string | null | undefined) {
	return v ? new Date(v).getTime() : 0;
}

/**
 * Who gets a signed copy: each participant with a signature on this version,
 * once (their latest signature), at the address their link went to or else the
 * one on the participants list.
 */
export function copyRecipients(signatures: SignatureLike[], participants: IspParticipant[]): CopyRecipient[] {
	const latest = new Map<string, SignatureLike>();
	for (const s of signatures) {
		if (s.status !== 'signed') continue;
		const key = s.participantIndex == null ? `sig-${s.id}` : `p-${s.participantIndex}`;
		const seen = latest.get(key);
		if (!seen || time(s.signedAt) > time(seen.signedAt)) latest.set(key, s);
	}
	return [...latest.values()]
		.sort((a, b) => (a.participantIndex ?? 999) - (b.participantIndex ?? 999))
		.map((s) => {
			const listed = s.participantIndex == null ? undefined : participants.find((p) => p.index === s.participantIndex);
			const email = s.signerEmail?.trim() || listed?.email?.trim() || null;
			return {signatureId: s.id, participantIndex: s.participantIndex, name: s.signerName, email};
		});
}

function maskedEmail(email: string | null) {
	return email ? email.replace(/^(.).*(@.*)$/, '$1***$2') : 'signer';
}

export function verificationText(s: SignatureLike) {
	if (s.method === 'in_person') {
		if (s.status !== 'signed') return s.status === 'pending' ? 'Not yet signed' : '';
		return s.facilitatedByName ? `Signed in person, facilitated by ${s.facilitatedByName}` : 'Signed in person';
	}
	if (s.status === 'signed') return `Email link + one-time code to ${maskedEmail(s.signerEmail)} verified`;
	if (s.status === 'pending') return s.lastSentAt ? 'Link sent, not yet signed' : 'Not yet signed';
	return '';
}

function iso(v: Date | string | null | undefined) {
	return v ? new Date(v).toISOString() : null;
}

/**
 * Signature rows as the printout shows them. For a copy sent outside the
 * house, other people's reasons for declining are left out: those are notes to
 * the supervisor, not part of the plan.
 */
export function toPrintSignatures(rows: SignatureLike[], options: {forCopy?: boolean} = {}): PrintSignature[] {
	return rows
		.filter((s) => s.status !== 'voided')
		.map((s) => ({
			participantIndex: s.participantIndex,
			signerName: s.signerName,
			roleLabel: signerRoleLabel(s.signerRole),
			required: s.required,
			method: s.method === 'remote' ? 'remote' : 'in_person',
			status: s.status as PrintSignature['status'],
			// A decline has no signing time; show when it was declined instead.
			signedAt: iso(s.status === 'declined' ? s.declinedAt : s.signedAt),
			signatureImage: s.signatureImage,
			typedSignature: s.typedSignature,
			verification: verificationText(s),
			ipAddress: s.ipAddress,
			declineReason: options.forCopy ? null : s.declineReason
		}));
}
