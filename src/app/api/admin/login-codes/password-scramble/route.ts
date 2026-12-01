// /api/admin/login-codes/password-scramble - the code sign-in cut-over.
//
//   GET  -> preview: whose passwords would be replaced, who is skipped and
//           why, and whether ENFORCE_DEVICE_COOKIE is on. Changes nothing.
//   POST -> replace each listed person's Clerk password with a random one
//           nobody knows, and report who it touched.
//
// Safe to run again: a new hire who gets a code later is picked up by the
// next run, and re-scrambling someone already scrambled changes nothing for
// them. Admins only.
//
// Plan: docs/plans/2026-11-23-001-feat-code-login-plan.md (section 6, Rollout)

import {NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {listPasswordScrambleCandidates} from '@/db/queries/login-code';
import {AccessDeniedError, logAudit, requireAdminAccess} from '@/lib/db-helpers';
import {isDeviceEnforcementOn} from '@/lib/device-enforcement';
import {passwordScrambleSkipReason} from '@/lib/login-code';
import {scrambleClerkPassword} from '@/lib/password-scramble';

const NO_STORE = {'Cache-Control': 'no-store'};

async function requireAdmin() {
	const {userId} = await auth();
	if (!userId) {
		return {error: NextResponse.json({error: 'Unauthorized'}, {status: 401})};
	}
	try {
		await requireAdminAccess(userId);
	} catch (error) {
		if (error instanceof AccessDeniedError) {
			return {error: NextResponse.json({error: 'Forbidden'}, {status: 403})};
		}
		throw error;
	}
	return {userId};
}

async function buildPlan() {
	const candidates = await listPasswordScrambleCandidates();
	const targets: {employeeId: string; name: string; role: string; clerkUserId: string}[] = [];
	const skipped: {employeeId: string; name: string; role: string | null; reason: string}[] = [];

	for (const candidate of candidates) {
		const reason = passwordScrambleSkipReason(candidate);
		if (reason || !candidate.clerkUserId || !candidate.role) {
			skipped.push({
				employeeId: candidate.employeeId,
				name: candidate.name,
				role: candidate.role,
				reason: reason ?? 'Not eligible.',
			});
		} else {
			targets.push({
				employeeId: candidate.employeeId,
				name: candidate.name,
				role: candidate.role,
				clerkUserId: candidate.clerkUserId,
			});
		}
	}
	return {targets, skipped};
}

/** Never send Clerk user IDs to the browser; the list only needs names. */
function publicPerson({employeeId, name, role}: {employeeId: string; name: string; role: string | null}) {
	return {employeeId, name, role};
}

export async function GET() {
	const admin = await requireAdmin();
	if ('error' in admin) return admin.error;

	const {targets, skipped} = await buildPlan();
	return NextResponse.json(
		{
			enforcementOn: isDeviceEnforcementOn(),
			targets: targets.map(publicPerson),
			skipped,
		},
		{headers: NO_STORE}
	);
}

export async function POST() {
	const admin = await requireAdmin();
	if ('error' in admin) return admin.error;

	const {targets, skipped} = await buildPlan();
	const scrambled: ReturnType<typeof publicPerson>[] = [];
	const failed: (ReturnType<typeof publicPerson> & {error: string})[] = [];

	// One at a time: a couple of dozen people, and it keeps well inside
	// Clerk's rate limit.
	for (const target of targets) {
		try {
			await scrambleClerkPassword(target.clerkUserId);
			scrambled.push(publicPerson(target));
			await logAudit({
				clerkUserId: admin.userId,
				event: 'PASSWORD_SCRAMBLED',
				details: `employee=${target.employeeId} name="${target.name}"`,
				deviceId: 'system',
				location: '',
			});
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			console.error(`Password scramble failed for employee ${target.employeeId}:`, error);
			failed.push({...publicPerson(target), error: 'Clerk refused the change.'});
			await logAudit({
				clerkUserId: admin.userId,
				event: 'PASSWORD_SCRAMBLE_FAILED',
				details: `employee=${target.employeeId} name="${target.name}" error="${message.slice(0, 200)}"`,
				deviceId: 'system',
				location: '',
			});
		}
	}

	return NextResponse.json(
		{enforcementOn: isDeviceEnforcementOn(), scrambled, failed, skipped},
		{headers: NO_STORE}
	);
}
