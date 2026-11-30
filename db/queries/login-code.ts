// Code sign-in lookups. Plan: docs/plans/2026-11-23-001-feat-code-login-plan.md

import {eq} from 'drizzle-orm';
import {db} from '../index';
import {employees, roles} from '../schema';
import type {CodeLoginCandidate} from '@/lib/login-code';

/**
 * The employee whose code hashes to `loginCodeHash`, with their role row,
 * or null. employees.login_code_hash is unique, so at most one matches.
 */
export async function findCodeLoginCandidate(
	loginCodeHash: string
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
		.from(employees)
		.leftJoin(roles, eq(roles.clerkUserId, employees.clerkUserId))
		.where(eq(employees.loginCodeHash, loginCodeHash))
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
