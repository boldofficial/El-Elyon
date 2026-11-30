'use client';

// Code sign-in keypad for paired facility devices (staff + supervisors).
// Plan: docs/plans/2026-11-23-001-feat-code-login-plan.md (section 8)
//
// Deliberately no text <input>: on a tablet that would pop up the OS
// keyboard over the keypad. Physical keyboards still work via keydown.

import {useSignIn} from '@clerk/nextjs';
import {useCallback, useEffect, useState} from 'react';

// Must match LOGIN_CODE_ALPHABET in lib/login-code.ts (server-only module,
// so it can't be imported here).
const KEYS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;

type Status =
	| {kind: 'idle'}
	| {kind: 'checking'}
	| {kind: 'error'; message: string}
	| {kind: 'locked'; until: number};

export function CodeSignIn({
	deviceName,
	location,
	onUseAdminSignIn,
}: {
	deviceName: string;
	location: string;
	onUseAdminSignIn: () => void;
}) {
	const {isLoaded, signIn, setActive} = useSignIn();
	const [code, setCode] = useState('');
	const [status, setStatus] = useState<Status>({kind: 'idle'});
	const [now, setNow] = useState(() => Date.now());

	const locked = status.kind === 'locked' && status.until > now;
	const busy = status.kind === 'checking' || locked;

	// Tick once a second while locked so the countdown updates.
	useEffect(() => {
		if (status.kind !== 'locked') return;
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, [status.kind]);

	const submit = useCallback(
		async (fullCode: string) => {
			if (!isLoaded) return;
			setStatus({kind: 'checking'});
			try {
				const res = await fetch('/api/auth/code-login', {
					method: 'POST',
					headers: {'Content-Type': 'application/json'},
					body: JSON.stringify({code: fullCode}),
				});
				const data = await res.json().catch(() => ({}));

				if (res.status === 429) {
					setCode('');
					setNow(Date.now());
					setStatus({
						kind: 'locked',
						until: Date.now() + (data.retryAfterSeconds ?? 300) * 1000,
					});
					return;
				}
				if (!res.ok) {
					setCode('');
					setStatus({
						kind: 'error',
						message:
							data.error === 'not_recognised'
								? 'Code not recognised. Try again.'
								: data.error === 'device_not_paired'
									? "This device isn't set up for code sign-in. Ask an admin to pair it."
									: 'Sign-in is unavailable right now. Ask an admin.',
					});
					return;
				}

				const result = await signIn.create({strategy: 'ticket', ticket: data.ticket});
				if (result.status === 'complete' && result.createdSessionId) {
					await setActive({session: result.createdSessionId});
					// The page re-renders as signed in; keep the spinner until then.
					return;
				}
				throw new Error(`Unexpected sign-in status: ${result.status}`);
			} catch (error) {
				console.error('Code sign-in failed:', error);
				setCode('');
				setStatus({kind: 'error', message: 'Something went wrong. Try again.'});
			}
		},
		[isLoaded, signIn, setActive]
	);

	const press = useCallback(
		(key: string) => {
			if (busy) return;
			setStatus((s) => (s.kind === 'error' || s.kind === 'locked' ? {kind: 'idle'} : s));
			setCode((current) =>
				current.length >= CODE_LENGTH ? current : current + key
			);
		},
		[busy]
	);

	// Submit as soon as the last character is in. Done in an effect, not in
	// the setCode updater, because React may run updaters twice.
	useEffect(() => {
		if (code.length === CODE_LENGTH && status.kind === 'idle') {
			void submit(code);
		}
	}, [code, status.kind, submit]);

	const backspace = useCallback(() => {
		if (busy) return;
		setCode((current) => current.slice(0, -1));
	}, [busy]);

	// Physical keyboard support.
	useEffect(() => {
		function onKeyDown(e: KeyboardEvent) {
			if (e.ctrlKey || e.metaKey || e.altKey) return;
			if (e.key === 'Backspace') {
				e.preventDefault();
				backspace();
				return;
			}
			const key = e.key.toUpperCase();
			if (key.length === 1 && KEYS.includes(key)) {
				e.preventDefault();
				press(key);
			}
		}
		window.addEventListener('keydown', onKeyDown);
		return () => window.removeEventListener('keydown', onKeyDown);
	}, [press, backspace]);

	const secondsLeft = locked ? Math.ceil((status.until - now) / 1000) : 0;
	const lockText = locked
		? `Too many wrong codes. Try again in ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}.`
		: null;

	return (
		<div className="w-full max-w-md mx-auto">
			<h1 className="text-2xl font-bold text-gray-900">Sign in with your code</h1>
			<p className="text-sm text-gray-600 mt-1">
				{deviceName} · {location}
			</p>

			{/* Code boxes */}
			<div
				className="mt-6 flex justify-center gap-2"
				role="status"
				aria-live="polite"
				aria-label={`${code.length} of ${CODE_LENGTH} characters entered`}>
				{Array.from({length: CODE_LENGTH}, (_, i) => (
					<div
						key={i}
						className={`w-12 h-14 rounded-lg border-2 flex items-center justify-center text-2xl font-bold font-mono ${
							i < code.length
								? 'border-sky-500 bg-sky-50 text-sky-900'
								: i === code.length && !busy
									? 'border-sky-300 bg-white'
									: 'border-gray-200 bg-white'
						}`}>
						{code[i] ? '•' : ''}
					</div>
				))}
			</div>

			<p
				className={`mt-3 min-h-[1.5rem] text-center text-sm font-medium ${
					status.kind === 'error' || locked ? 'text-red-600' : 'text-gray-500'
				}`}
				aria-live="assertive">
				{status.kind === 'checking'
					? 'Checking…'
					: lockText ?? (status.kind === 'error' ? status.message : '')}
			</p>

			{/* Keypad: digits first, then letters */}
			<div className="mt-4 grid grid-cols-8 gap-1.5">
				{(KEYS.slice(23) + KEYS.slice(0, 23)).split('').map((key) => (
					<button
						key={key}
						type="button"
						onClick={() => press(key)}
						disabled={busy}
						className="h-12 rounded-lg bg-gray-100 text-lg font-semibold text-gray-800 hover:bg-sky-100 active:bg-sky-200 disabled:opacity-40 transition-colors">
						{key}
					</button>
				))}
				<button
					type="button"
					onClick={backspace}
					disabled={busy || code.length === 0}
					aria-label="Delete last character"
					className="h-12 rounded-lg bg-gray-200 text-lg font-semibold text-gray-700 hover:bg-gray-300 disabled:opacity-40 transition-colors">
					⌫
				</button>
			</div>

			<div className="mt-6 text-center">
				<button
					type="button"
					onClick={onUseAdminSignIn}
					className="text-sm text-sky-700 hover:text-sky-900 underline underline-offset-2">
					Admin sign in
				</button>
			</div>
		</div>
	);
}
