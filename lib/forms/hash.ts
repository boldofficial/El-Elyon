import {createHash} from 'node:crypto';
import {signedContent} from './canonical';

/** SHA-256 (hex) of the canonical form content. Server-only. */
export function computeContentHash(formKey: string, formRevision: string, formData: unknown): string {
	return createHash('sha256').update(signedContent(formKey, formRevision, formData), 'utf8').digest('hex');
}

export function sha256Hex(value: string): string {
	return createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * Integrity of a stored, finalized form: 'ok' when the data still hashes to
 * the value recorded at finalize time, 'altered' when it does not, and
 * 'unsealed' when there is no recorded hash (drafts, uploads).
 */
export function contentIntegrity(row: {
	formKey: string | null;
	formRevision: string | null;
	formData: unknown;
	contentHash: string | null;
}): 'ok' | 'altered' | 'unsealed' {
	if (!row.contentHash || !row.formKey || !row.formRevision) return 'unsealed';
	return computeContentHash(row.formKey, row.formRevision, row.formData) === row.contentHash ? 'ok' : 'altered';
}
