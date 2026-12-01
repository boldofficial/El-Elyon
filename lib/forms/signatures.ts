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
	/** Shown next to the disabled Activate button, one reason per line. */
	blockers: string[];
	/** Shown even when activation is allowed (e.g. "2 signatures still pending"). */
	warnings: string[];
}

/**
 * May this finalized ISP be activated (made the live plan staff must follow)?
 *
 * Context: DHS 88 wants the plan signed by everyone involved in developing it,
 * and reviewed every 6 months. In practice the guardian or IRIS consultant can
 * take days to sign, while the house needs the new plan in force.
 *
 * TODO(human): implement the rule. Things to decide:
 *  - Must every required signer sign first (summary.executed), or can the plan
 *    go live with signatures pending, as a warning?
 *  - Are some roles non-negotiable before activation (e.g. 'guardian', or the
 *    'provider' / licensee)? Each record has signerRole.
 *  - What happens when someone declines (summary.requiredDeclined)? Block, or
 *    allow with a warning so the supervisor can revise the plan?
 *  - With zero signature requests (summary.requiredCount === 0), is the plan
 *    allowed to go live (wet signatures on the printout instead)?
 */
export function decideActivation(summary: SignatureSummary): ActivationDecision {
	void summary;
	throw new Error('decideActivation is not implemented yet (lib/forms/signatures.ts)');
}
