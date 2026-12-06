// /api/admin/employees/[id]/login-code - an employee's staff sign-in code.
//
//   GET    -> whether they have a code (never the code itself), and whether
//             one can be issued to them
//   POST   -> generate a new code (replacing any old one); returns it ONCE
//   DELETE -> remove their code
//
// Admins only (decision 11 in the plan). Codes are only for active staff and
// supervisors with an account; admins keep email sign-in.
//
// Plan: docs/plans/2026-11-23-001-feat-code-login-plan.md (section 8)

import {NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {eq} from 'drizzle-orm';
import {db} from '@/db/index';
import {employees} from '@/db/schema';
import {getRoleByClerkId} from '@/db/queries/roles';
import {getLoginCodeStatus} from '@/db/queries/login-code';
import {issueLoginCode, removeLoginCode} from '@/db/mutations/login-code';
import {AccessDeniedError, logAudit, requireAdminAccess} from '@/lib/db-helpers';
import {
	codeIssueRefusal,
	formatLoginCodeForDisplay,
	getLoginCodePepper,
} from '@/lib/login-code';
import {isDeviceEnforcementOn} from '@/lib/device-enforcement';
import {scrambleClerkPassword} from '@/lib/password-scramble';

// The new code is in the POST body; never let anything cache these.
const NO_STORE = {'Cache-Control': 'no-store'};

type Params = {params: Promise<{id: string}>};

/** Admin check + the employee and their role, or an error response. */
async function load(params: Params['params']) {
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

	const {id} = await params;
	const employee = await db.query.employees.findFirst({
		where: eq(employees.id, id),
		columns: {id: true, name: true, clerkUserId: true, employmentStatus: true},
	});
	if (!employee) {
		return {error: NextResponse.json({error: 'Employee not found'}, {status: 404})};
	}

	const role = employee.clerkUserId
		? ((await getRoleByClerkId(employee.clerkUserId))?.role ?? null)
		: null;

	return {userId, employee, role};
}

export async function GET(_request: Request, {params}: Params) {
	const loaded = await load(params);
	if ('error' in loaded) return loaded.error;
	const {employee, role} = loaded;

	const status = await getLoginCodeStatus(employee.id);
	return NextResponse.json(
		{
			hasCode: status !== null,
			setAt: status?.setAt ?? null,
			cannotIssueReason: codeIssueRefusal({...employee, role}),
			codeSignInEnabled: getLoginCodePepper() !== null,
		},
		{headers: NO_STORE}
	);
}

export async function POST(_request: Request, {params}: Params) {
	const loaded = await load(params);
	if ('error' in loaded) return loaded.error;
	const {userId, employee, role} = loaded;

	const pepper = getLoginCodePepper();
	if (!pepper) {
		return NextResponse.json(
			{error: "Code sign-in isn't switched on (LOGIN_CODE_PEPPER is not set)."},
			{status: 503}
		);
	}

	const refusal = codeIssueRefusal({...employee, role});
	if (refusal) {
		return NextResponse.json({error: refusal}, {status: 400});
	}

	const hadCode = (await getLoginCodeStatus(employee.id)) !== null;
	const {code, setAt} = await issueLoginCode(employee.id, pepper, userId);

	await logAudit({
		clerkUserId: userId,
		event: hadCode ? 'LOGIN_CODE_RESET' : 'LOGIN_CODE_ISSUED',
		details: `employee=${employee.id} name="${employee.name}"`,
		deviceId: 'system',
		location: '',
	});

	// After the cut-over (enforcement on) a code replaces the password at
	// once, so a new hire never has a working password. Before it, passwords
	// keep working until the admin runs the scramble (plan, Rollout step 4).
	let passwordScrambled = false;
	let passwordScrambleFailed = false;
	if (isDeviceEnforcementOn() && employee.clerkUserId) {
		try {
			await scrambleClerkPassword(employee.clerkUserId);
			passwordScrambled = true;
			await logAudit({
				clerkUserId: userId,
				event: 'PASSWORD_SCRAMBLED',
				details: `employee=${employee.id} name="${employee.name}" on=code_issue`,
				deviceId: 'system',
				location: '',
			});
		} catch (error) {
			// The code is issued either way; the admin can rerun the scramble.
			console.error(`Password scramble failed for employee ${employee.id}:`, error);
			passwordScrambleFailed = true;
		}
	}

	return NextResponse.json(
		{
			code: formatLoginCodeForDisplay(code),
			setAt,
			passwordScrambled,
			passwordScrambleFailed,
		},
		{headers: NO_STORE}
	);
}

export async function DELETE(_request: Request, {params}: Params) {
	const loaded = await load(params);
	if ('error' in loaded) return loaded.error;
	const {userId, employee} = loaded;

	const removed = await removeLoginCode(employee.id);
	if (removed) {
		await logAudit({
			clerkUserId: userId,
			event: 'LOGIN_CODE_REMOVED',
			details: `employee=${employee.id} name="${employee.name}"`,
			deviceId: 'system',
			location: '',
		});
	}

	return NextResponse.json({removed}, {headers: NO_STORE});
}
