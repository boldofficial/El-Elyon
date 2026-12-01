'use client';

// Admin card for an employee's staff sign-in code.
// Plan: docs/plans/2026-11-23-001-feat-code-login-plan.md (section 8)
//
// The server never sends a code back except in the response to "Generate",
// so it is shown here once and then forgotten.

import {useCallback, useEffect, useState} from 'react';
import {toast} from 'sonner';

interface CodeStatus {
	hasCode: boolean;
	setAt: string | null;
	cannotIssueReason: string | null;
	codeSignInEnabled: boolean;
}

export function LoginCodeCard({
	employeeId,
	employeeName,
}: {
	employeeId: string;
	employeeName: string;
}) {
	const [status, setStatus] = useState<CodeStatus | null>(null);
	const [newCode, setNewCode] = useState<string | null>(null);
	const [working, setWorking] = useState(false);

	const load = useCallback(async () => {
		try {
			const res = await fetch(`/api/admin/employees/${employeeId}/login-code`, {
				cache: 'no-store',
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			setStatus(await res.json());
		} catch (error) {
			console.error('Error loading sign-in code status:', error);
			setStatus(null);
		}
	}, [employeeId]);

	useEffect(() => {
		setNewCode(null);
		setStatus(null);
		load();
	}, [load]);

	const generate = async () => {
		if (
			status?.hasCode &&
			!confirm(
				`Give ${employeeName} a new code? Their current code stops working straight away.`
			)
		)
			return;
		setWorking(true);
		try {
			const res = await fetch(`/api/admin/employees/${employeeId}/login-code`, {
				method: 'POST',
			});
			const data = await res.json();
			if (!res.ok) throw new Error(data.error || 'Failed to generate a code');
			setNewCode(data.code);
			if (data.passwordScrambleFailed) {
				toast.warning(
					`Code issued, but ${employeeName}'s old password couldn't be replaced. Run the password scramble on the Devices page.`
				);
			}
			await load();
		} catch (error: any) {
			toast.error(error.message || 'Failed to generate a code');
		} finally {
			setWorking(false);
		}
	};

	const remove = async () => {
		if (
			!confirm(
				`Remove ${employeeName}'s sign-in code? They won't be able to sign in with a code until you give them a new one.`
			)
		)
			return;
		setWorking(true);
		try {
			const res = await fetch(`/api/admin/employees/${employeeId}/login-code`, {
				method: 'DELETE',
			});
			if (!res.ok) throw new Error('Failed to remove the code');
			setNewCode(null);
			toast.success('Sign-in code removed');
			await load();
		} catch (error: any) {
			toast.error(error.message || 'Failed to remove the code');
		} finally {
			setWorking(false);
		}
	};

	const copy = async () => {
		if (!newCode) return;
		try {
			await navigator.clipboard.writeText(newCode.replace(' ', ''));
			toast.success('Code copied');
		} catch {
			toast.error("Couldn't copy - write it down instead");
		}
	};

	return (
		<section
			aria-labelledby="login-code-heading"
			className="mt-6 pt-6 border-t border-gray-200">
			<h4 id="login-code-heading" className="text-base font-semibold text-gray-900">
				Sign-in code
			</h4>

			{status === null ? (
				<p className="text-sm text-gray-500 mt-2">Loading…</p>
			) : !status.codeSignInEnabled ? (
				<p className="text-sm text-gray-600 mt-2">
					Code sign-in isn&apos;t switched on for this app yet.
				</p>
			) : status.cannotIssueReason && !status.hasCode ? (
				<p className="text-sm text-gray-600 mt-2">{status.cannotIssueReason}</p>
			) : (
				<>
					{newCode ? (
						<div className="mt-3 rounded-lg border border-green-300 bg-green-50 p-4">
							<p className="text-sm text-green-900">
								Write this down and give it to <strong>{employeeName}</strong>.
								It won&apos;t be shown again.
							</p>
							<p
								className="mt-3 text-center font-mono text-4xl font-bold tracking-[0.3em] text-green-950"
								aria-label={`New code: ${newCode.split('').join(' ')}`}>
								{newCode}
							</p>
							<div className="mt-3 flex justify-center gap-3">
								<button
									type="button"
									onClick={copy}
									className="px-3 py-1.5 text-sm rounded-md border border-green-400 text-green-900 hover:bg-green-100">
									Copy
								</button>
								<button
									type="button"
									onClick={() => setNewCode(null)}
									className="px-3 py-1.5 text-sm rounded-md bg-green-700 text-white hover:bg-green-800">
									Done
								</button>
							</div>
						</div>
					) : (
						<p className="text-sm text-gray-600 mt-2">
							{status.hasCode
								? `Code set ${new Date(status.setAt!).toLocaleDateString()}. Staff sign in with it on a paired device at their homes.`
								: `${employeeName} has no sign-in code yet.`}
						</p>
					)}

					{status.cannotIssueReason ? (
						// e.g. made inactive, or promoted to admin, after a code was issued
						<p className="text-sm text-amber-700 mt-2">
							{status.cannotIssueReason} Their code won&apos;t work; you can remove it.
						</p>
					) : null}

					<div className="mt-3 flex gap-2">
						{!status.cannotIssueReason && (
							<button
								type="button"
								onClick={generate}
								disabled={working}
								className="px-4 py-2 rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors">
								{status.hasCode ? 'Reset code' : 'Generate code'}
							</button>
						)}
						{status.hasCode && (
							<button
								type="button"
								onClick={remove}
								disabled={working}
								className="px-4 py-2 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition-colors">
								Remove code
							</button>
						)}
					</div>
				</>
			)}
		</section>
	);
}
