/**
 * Signature status for a finalized, form-built ISP.
 *
 * `summarizeSignatures` does the counting (pure bookkeeping). `decideActivation`
 * is the business rule: whether the plan may go live, given who has and has
 * not signed. Both run on the server before activation and in the UI to
 * explain why the Activate button is disabled.
 */

export type SignatureStatus = 'pending' | 'signed' | 'declined' | 'voided';

export interface SignatureRecord {
	id: string;
	participantIndex: number | null;
	signerName: string;
	signerRole: string;
	required: boolean;
	method: 'in_person' | 'remote';
	status: SignatureStatus;
	contentHash: string;
	signedAt: Date | string | null;
}

export interface SignatureSummary {
	/** Required, non-voided requests. */
	requiredCount: number;
	/** Required requests signed against the plan's current content hash. */
	requiredSigned: SignatureRecord[];
	/** Required requests still waiting (includes signatures on stale content). */
	requiredPending: SignatureRecord[];
	/** Required requests the signer declined. */
	requiredDeclined: SignatureRecord[];
	/** Optional signers who have signed. */
	optionalSigned: SignatureRecord[];
	/** True when at least one required signer exists and every one has signed. */
	executed: boolean;
}

export function summarizeSignatures(
	contentHash: string | null,
	records: SignatureRecord[]
): SignatureSummary {
	const live = records.filter((r) => r.status !== 'voided');
	const required = live.filter((r) => r.required);
	const signedCurrent = (r: SignatureRecord) => r.status === 'signed' && !!contentHash && r.contentHash === contentHash;

	const requiredSigned = required.filter(signedCurrent);
	const requiredDeclined = required.filter((r) => r.status === 'declined');
	const requiredPending = required.filter((r) => !signedCurrent(r) && r.status !== 'declined');

	return {
		requiredCount: required.length,
		requiredSigned,
		requiredPending,
		requiredDeclined,
		optionalSigned: live.filter((r) => !r.required && signedCurrent(r)),
		executed: required.length > 0 && requiredSigned.length === required.length
	};
}

export interface ActivationDecision {
	canActivate: boolean;
	/** Hard stops, one reason per line. Signatures never produce one (see below). */
	blockers: string[];
	/** Signature gaps the supervisor or admin must confirm before activating. */
	warnings: string[];
}

const ROLE_LABELS: Record<string, string> = {
	resident: 'resident',
	guardian: 'guardian',
	provider: 'AFH provider',
	supervisor: 'house supervisor',
	iris_consultant: 'IRIS consultant',
	case_manager: 'case manager',
	other: 'participant'
};

function who(r: SignatureRecord) {
	return `${r.signerName || 'Unnamed participant'} (${ROLE_LABELS[r.signerRole] ?? 'participant'})`;
}

/**
 * May this finalized ISP be activated (made the live plan staff must follow)?
 *
 * DECIDED 2026-12-03: the supervisor or admin decides, not a rule. Guardians and
 * IRIS consultants can take days to sign while the house needs the new plan in
 * force, and a decline may be a reason to revise or a disagreement the team
 * works through. So signatures never block activation. Every missing or
 * declined required signature becomes a warning the manager must explicitly
 * confirm, and the activation is audit-logged with those gaps. Signing stays
 * open after activation, so late signatures still land on the live plan.
 *
 * (Finalized + unaltered content is enforced separately, in
 * assertFormIspActivatable, and is not a judgment call.)
 */
export function decideActivation(summary: SignatureSummary): ActivationDecision {
	const warnings = [
		...summary.requiredDeclined.map((r) => `${who(r)} declined to sign`),
		...summary.requiredPending.map((r) => `${who(r)} has not signed yet`)
	];
	return {canActivate: true, blockers: [], warnings};
}
