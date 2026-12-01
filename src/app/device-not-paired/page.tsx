'use client';

// Where the proxy sends a signed-in staff member or supervisor who opens the
// app on a device that isn't paired (once ENFORCE_DEVICE_COOKIE is on).
// Plan: docs/plans/2026-11-23-001-feat-code-login-plan.md (section 5)

import {useState} from 'react';
import {useClerk} from '@clerk/nextjs';

export default function DeviceNotPairedPage() {
	const {signOut} = useClerk();
	const [signingOut, setSigningOut] = useState(false);

	async function handleSignOut() {
		setSigningOut(true);
		try {
			await signOut({redirectUrl: '/'});
		} catch (error) {
			console.error('Sign out failed:', error);
			setSigningOut(false);
		}
	}

	return (
		<main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
			<div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
				<h1 className="text-xl font-semibold text-slate-900">
					This device isn&apos;t set up for staff
				</h1>
				<p className="mt-3 text-sm leading-6 text-slate-600">
					Staff and supervisors can only use El Elyon on a facility tablet
					or computer that an admin has paired. Please sign out and use one
					of the devices at your home.
				</p>
				<p className="mt-3 text-sm leading-6 text-slate-600">
					If this is a facility device, ask an admin to pair it.
				</p>
				<button
					type="button"
					onClick={handleSignOut}
					disabled={signingOut}
					className="mt-6 w-full rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-60">
					{signingOut ? 'Signing out…' : 'Sign out'}
				</button>
			</div>
		</main>
	);
}
