// Code sign-in lookups. Plan: docs/plans/2026-11-23-001-feat-code-login-plan.md

import {eq} from 'drizzle-orm';
import {db} from '../index';
import {employeeLoginCodes, employees, roles} from '../schema';
import type {CodeLoginCandidate} from '@/lib/login-code';

/**
 * The employee whose code hashes to `codeHash`, with their role row, or
 * null. employee_login_codes.code_hash is unique, so at most one matches.
 */
export async function findCodeLoginCandidate(
	codeHash: string
): Promise<CodeLoginCandidate | null> {
	const [row] = await db
		.select({
			employeeId: employees.id,
			clerkUserId: employees.clerkUserId,
			employmentStatus: employees.employmentStatus,
			employeeLocations: employees.locations,
			role: roles.role,
			roleLocations: roles.locations,
		})
		.from(employeeLoginCodes)
		.innerJoin(employees, eq(employees.id, employeeLoginCodes.employeeId))
		.leftJoin(roles, eq(roles.clerkUserId, employees.clerkUserId))
		.where(eq(employeeLoginCodes.codeHash, codeHash))
		.limit(1);

	if (!row) return null;

	return {
		employeeId: row.employeeId,
		clerkUserId: row.clerkUserId,
		employmentStatus: row.employmentStatus,
		role: row.role?.toLowerCase() ?? null,
		locations: Array.from(
			new Set([...(row.roleLocations ?? []), ...(row.employeeLocations ?? [])])
		),
	};
}

/**
 * Every employee with what the password scramble needs to decide about them
 * (lib/login-code.ts passwordScrambleSkipReason), sorted by name.
 */
export async function listPasswordScrambleCandidates() {
	const rows = await db
		.select({
			employeeId: employees.id,
			name: employees.name,
			clerkUserId: employees.clerkUserId,
			employmentStatus: employees.employmentStatus,
			role: roles.role,
			codeSetAt: employeeLoginCodes.setAt,
		})
		.from(employees)
		.leftJoin(roles, eq(roles.clerkUserId, employees.clerkUserId))
		.leftJoin(employeeLoginCodes, eq(employeeLoginCodes.employeeId, employees.id))
		.orderBy(employees.name);

	return rows.map((row) => ({
		employeeId: row.employeeId,
		name: row.name,
		clerkUserId: row.clerkUserId,
		employmentStatus: row.employmentStatus,
		role: row.role?.toLowerCase() ?? null,
		hasCode: row.codeSetAt !== null,
	}));
}

/** When (and by whom) an employee's current code was set, or null. */
export async function getLoginCodeStatus(employeeId: string) {
	const [row] = await db
		.select({setAt: employeeLoginCodes.setAt, setBy: employeeLoginCodes.setBy})
		.from(employeeLoginCodes)
		.where(eq(employeeLoginCodes.employeeId, employeeId))
		.limit(1);
	return row ?? null;
}
