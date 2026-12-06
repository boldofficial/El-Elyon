// Issue / remove staff sign-in codes. Plan: docs/plans/2026-11-23-001-feat-code-login-plan.md

import {eq} from 'drizzle-orm';
import {db} from '../index';
import {employeeLoginCodes} from '../schema';
import {generateLoginCode, hashLoginCode} from '@/lib/login-code';

const MAX_COLLISION_RETRIES = 5;

function isUniqueViolation(error: unknown): boolean {
	const code =
		(error as {code?: string})?.code ??
		(error as {cause?: {code?: string}})?.cause?.code;
	return code === '23505';
}

/**
 * Give an employee a new code, replacing any old one (which stops working
 * at once). Returns the plain code - the only time it exists outside the
 * admin's screen; only its keyed hash is stored.
 *
 * Two employees can't share a code (unique index on code_hash). With 887
 * million codes a clash is vanishingly rare, but if one happens a fresh
 * code is drawn.
 */
export async function issueLoginCode(
	employeeId: string,
	pepper: string,
	setBy: string
): Promise<{code: string; setAt: Date}> {
	for (let attempt = 0; attempt < MAX_COLLISION_RETRIES; attempt++) {
		const code = generateLoginCode();
		const setAt = new Date();
		try {
			await db
				.insert(employeeLoginCodes)
				.values({employeeId, codeHash: hashLoginCode(code, pepper), setAt, setBy})
				.onConflictDoUpdate({
					target: employeeLoginCodes.employeeId,
					set: {codeHash: hashLoginCode(code, pepper), setAt, setBy},
				});
			return {code, setAt};
		} catch (error) {
			if (!isUniqueViolation(error)) throw error;
		}
	}
	throw new Error('Could not generate a unique sign-in code');
}

/** Remove an employee's code. Returns false if they had none. */
export async function removeLoginCode(employeeId: string): Promise<boolean> {
	const deleted = await db
		.delete(employeeLoginCodes)
		.where(eq(employeeLoginCodes.employeeId, employeeId))
		.returning({employeeId: employeeLoginCodes.employeeId});
	return deleted.length > 0;
}
