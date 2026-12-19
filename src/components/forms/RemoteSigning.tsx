'use client';

import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {CheckCircle2, Loader2, Lock, Mail, PenLine, Printer, XCircle} from 'lucide-react';
import SignaturePad, {type SignatureValue} from './SignaturePad';
import {buildFormPrintHtml, printForm} from './printForm';
import {CONSENT_TEXT} from '@/lib/forms/consent';
import {getFormDef} from '@/lib/forms/registry';
import type {FormData} from '@/lib/forms/types';

type State = 'loading' | 'invalid' | 'expired' | 'signed' | 'declined' | 'unavailable' | 'needs_code' | 'verified' | 'done' | 'declined_now';

interface SigningDoc {
	signerName: string;
	signerRole: string;
	residentName: string;
	versionLabel: string;
	formKey: string;
	formRevision: string;
	formData: FormData;
	contentHash: string;
	finalizedAt: string | null;
	finalizedBy: string | null;
}

const btn =
	'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50';
const btnPrimary = `${btn} bg-blue-600 text-white hover:bg-blue-700`;
const btnSecondary = `${btn} border border-gray-300 bg-white text-gray-800 hover:bg-gray-50`;

async function errorMessage(res: Response, fallback: string) {
	const body = await res.json().catch(() => null);
	return body?.error || fallback;
}

function Card({children}: {children: React.ReactNode}) {
	return <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">{children}</div>;
}

function Message({icon, title, body}: {icon: React.ReactNode; title: string; body: string}) {
	return (
		<Card>
			<div className="flex flex-col items-center text-center">
				{icon}
				<h1 className="mt-3 text-xl font-semibold text-gray-900">{title}</h1>
				<p className="mt-2 max-w-md text-sm text-gray-600">{body}</p>
			</div>
		</Card>
	);
}

export default function RemoteSigning({token}: {token: string}) {
	const [state, setState] = useState<State>('loading');
	const [signerName, setSignerName] = useState<string | null>(null);
	const [maskedEmail, setMaskedEmail] = useState<string | null>(null);
	const [codeSent, setCodeSent] = useState(false);
	const [code, setCode] = useState('');
	const [doc, setDoc] = useState<SigningDoc | null>(null);
	const [signature, setSignature] = useState<SignatureValue>(null);
	const [consent, setConsent] = useState(false);
	const [declining, setDeclining] = useState(false);
	const [reason, setReason] = useState('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [signedAt, setSignedAt] = useState<string | null>(null);

	const api = `/api/sign/${encodeURIComponent(token)}`;

	const loadDocument = useCallback(async () => {
		const res = await fetch(`${api}/document`, {cache: 'no-store'});
		if (!res.ok) {
			setState('needs_code');
			setError(await errorMessage(res, 'Please enter a new code.'));
			return;
		}
		setDoc(await res.json());
		setState('verified');
	}, [api]);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			const res = await fetch(api, {cache: 'no-store'});
			const body = res.ok ? await res.json() : {state: 'invalid'};
			if (cancelled) return;
			setSignerName(body.signerName ?? null);
			setMaskedEmail(body.maskedEmail ?? null);
			if (body.signedAt) setSignedAt(body.signedAt);
			if (body.state === 'verified') await loadDocument();
			else setState(body.state as State);
		})().catch(() => !cancelled && setState('invalid'));
		return () => {
			cancelled = true;
		};
	}, [api, loadDocument]);

	const sendCode = async () => {
		setBusy(true);
		setError(null);
		try {
			const res = await fetch(`${api}/code`, {method: 'POST'});
			if (!res.ok) throw new Error(await errorMessage(res, 'The code could not be sent.'));
			const body = await res.json();
			setMaskedEmail(body.maskedEmail ?? maskedEmail);
			setCodeSent(true);
		} catch (e) {
			setError(e instanceof Error ? e.message : 'The code could not be sent.');
		} finally {
			setBusy(false);
		}
	};

	const verify = async (ev: React.FormEvent) => {
		ev.preventDefault();
		setBusy(true);
		setError(null);
		try {
			const res = await fetch(`${api}/verify`, {
				method: 'POST',
				headers: {'Content-Type': 'application/json'},
				body: JSON.stringify({code})
			});
			if (!res.ok) throw new Error(await errorMessage(res, 'That code did not work.'));
			await loadDocument();
		} catch (e) {
			setError(e instanceof Error ? e.message : 'That code did not work.');
		} finally {
			setBusy(false);
		}
	};

	const submit = async () => {
		if (!doc || !signature || !consent) return;
		setBusy(true);
		setError(null);
		try {
			const res = await fetch(`${api}/submit`, {
				method: 'POST',
				headers: {'Content-Type': 'application/json'},
				body: JSON.stringify({...signature, consent: true, contentHash: doc.contentHash})
			});
			if (!res.ok) throw new Error(await errorMessage(res, 'Your signature could not be saved.'));
			const body = await res.json();
			setSignedAt(body.signedAt);
			setState('done');
		} catch (e) {
			setError(e instanceof Error ? e.message : 'Your signature could not be saved.');
		} finally {
			setBusy(false);
		}
	};

	const decline = async (ev: React.FormEvent) => {
		ev.preventDefault();
		setBusy(true);
		setError(null);
		try {
			const res = await fetch(`${api}/decline`, {
				method: 'POST',
				headers: {'Content-Type': 'application/json'},
				body: JSON.stringify({reason})
			});
			if (!res.ok) throw new Error(await errorMessage(res, 'Could not record your answer.'));
			setState('declined_now');
		} catch (e) {
			setError(e instanceof Error ? e.message : 'Could not record your answer.');
		} finally {
			setBusy(false);
		}
	};

	const def = doc ? getFormDef(doc.formKey, doc.formRevision) : null;
	const previewHtml = useMemo(
		() =>
			doc && def
				? buildFormPrintHtml({
						def,
						data: doc.formData,
						statusLine: doc.versionLabel,
						finalizedAt: doc.finalizedAt,
						finalizedBy: doc.finalizedBy,
						contentHash: doc.contentHash
					})
				: '',
		[doc, def]
	);

	let body: React.ReactNode;
	switch (state) {
		case 'loading':
			body = (
				<div className="flex justify-center py-24">
					<Loader2 className="h-6 w-6 animate-spin text-gray-400" aria-label="Loading" />
				</div>
			);
			break;
		case 'invalid':
			body = <Message icon={<XCircle className="h-10 w-10 text-gray-400" />} title="This link is not valid" body="It may have been replaced by a newer link or cancelled. Please contact the person who asked you to sign." />;
			break;
		case 'expired':
			body = <Message icon={<XCircle className="h-10 w-10 text-gray-400" />} title="This link has expired" body="Signing links last 7 days. Please ask the house supervisor to send you a new one." />;
			break;
		case 'unavailable':
			body = <Message icon={<XCircle className="h-10 w-10 text-gray-400" />} title="This plan can no longer be signed" body="It has been replaced by a newer version. You will receive a new link if your signature is still needed." />;
			break;
		case 'signed':
		case 'done':
			body = (
				<Message
					icon={<CheckCircle2 className="h-10 w-10 text-green-600" />}
					title="Thank you. Your signature is recorded."
					body={`${signedAt ? `Signed ${new Date(signedAt).toLocaleString()}. ` : ''}The house supervisor can email you a signed copy of the plan. You can close this page.`}
				/>
			);
			break;
		case 'declined':
		case 'declined_now':
			body = <Message icon={<CheckCircle2 className="h-10 w-10 text-gray-500" />} title="Your answer has been recorded" body="The house supervisor will see that you did not sign, along with your note, on the plan." />;
			break;
		case 'needs_code':
			body = (
				<Card>
					<div className="flex items-start gap-3">
						<span className="rounded-full bg-blue-50 p-2 text-blue-700">
							<Lock className="h-5 w-5" />
						</span>
						<div>
							<h1 className="text-xl font-semibold text-gray-900">Hello{signerName ? `, ${signerName}` : ''}</h1>
							<p className="mt-1 text-sm text-gray-600">
								You have been asked to review and sign an Individual Support Plan. To protect the resident’s information, we first email a 6-digit code to {maskedEmail ?? 'your address'}.
							</p>
						</div>
					</div>
					{!codeSent ? (
						<button type="button" className={`${btnPrimary} mt-6 w-full sm:w-auto`} onClick={() => void sendCode()} disabled={busy}>
							{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />} Email me a code
						</button>
					) : (
						<form onSubmit={verify} className="mt-6">
							<label htmlFor="otp" className="block text-sm font-medium text-gray-800">
								Enter the code we sent
							</label>
							<div className="mt-1 flex flex-wrap gap-2">
								<input
									id="otp"
									inputMode="numeric"
									autoComplete="one-time-code"
									pattern="[0-9]{6}"
									maxLength={6}
									required
									className="w-40 rounded-lg border border-gray-300 px-3 py-2.5 text-center text-xl tracking-[0.4em] focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
									value={code}
									onChange={(ev) => setCode(ev.target.value.replace(/\D/g, ''))}
								/>
								<button type="submit" className={btnPrimary} disabled={busy || code.length !== 6}>
									{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Continue
								</button>
							</div>
							<button type="button" className="mt-3 text-sm text-blue-700 hover:underline" onClick={() => void sendCode()} disabled={busy}>
								Send a new code
							</button>
						</form>
					)}
					{error && (
						<p className="mt-4 text-sm text-red-700" role="alert">
							{error}
						</p>
					)}
				</Card>
			);
			break;
		case 'verified':
			body = doc && def && (
				<div className="space-y-6">
					<Card>
						<p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Individual Support Plan</p>
						<h1 className="mt-1 text-xl font-semibold text-gray-900">{doc.residentName}</h1>
						<p className="text-sm text-gray-600">
							{doc.versionLabel} · You are signing as {doc.signerName} ({doc.signerRole})
						</p>
						<div className="mt-4 flex justify-end">
							<button
								type="button"
								className={btnSecondary}
								onClick={() => void printForm({def, data: doc.formData, statusLine: doc.versionLabel, finalizedAt: doc.finalizedAt, finalizedBy: doc.finalizedBy, contentHash: doc.contentHash})}
							>
								<Printer className="h-4 w-4" /> Print / save a copy
							</button>
						</div>
					</Card>

					<div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
						<iframe title="Plan to review" srcDoc={previewHtml} sandbox="allow-same-origin" className="block h-[70vh] w-full" />
					</div>

					<Card>
						{!declining ? (
							<>
								<h2 className="text-lg font-semibold text-gray-900">Sign</h2>
								<p className="mt-1 text-sm text-gray-600">Read the whole plan above first. Your signature means you agree with it.</p>
								<div className="mt-4">
									<SignaturePad signerName={doc.signerName} onChange={setSignature} disabled={busy} />
								</div>
								<label className="mt-4 flex items-start gap-2 text-sm text-gray-800">
									<input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-gray-300" checked={consent} onChange={(ev) => setConsent(ev.target.checked)} />
									<span>{CONSENT_TEXT}</span>
								</label>
								{error && (
									<p className="mt-3 text-sm text-red-700" role="alert">
										{error}
									</p>
								)}
								<div className="mt-5 flex flex-wrap items-center justify-between gap-3">
									<button type="button" className="text-sm text-gray-600 hover:text-gray-900 hover:underline" onClick={() => setDeclining(true)}>
										I do not agree with this plan
									</button>
									<button type="button" className={btnPrimary} disabled={!signature || !consent || busy} onClick={() => void submit()}>
										{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PenLine className="h-4 w-4" />} Sign the plan
									</button>
								</div>
							</>
						) : (
							<form onSubmit={decline}>
								<h2 className="text-lg font-semibold text-gray-900">Not signing</h2>
								<label htmlFor="decline-reason" className="mt-1 block text-sm text-gray-600">
									Tell the house supervisor what needs to change. They will see your note.
								</label>
								<textarea
									id="decline-reason"
									required
									minLength={3}
									maxLength={2000}
									className="mt-3 min-h-[110px] w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
									value={reason}
									onChange={(ev) => setReason(ev.target.value)}
								/>
								{error && (
									<p className="mt-3 text-sm text-red-700" role="alert">
										{error}
									</p>
								)}
								<div className="mt-4 flex justify-end gap-2">
									<button type="button" className={btnSecondary} onClick={() => setDeclining(false)} disabled={busy}>
										Back
									</button>
									<button type="submit" className={btnPrimary} disabled={busy || reason.trim().length < 3}>
										Send
									</button>
								</div>
							</form>
						)}
					</Card>
				</div>
			);
			break;
	}

	return (
		<main className="min-h-screen bg-gray-50 px-4 py-8 sm:py-12">
			<div className="mx-auto max-w-3xl">
				<p className="mb-6 text-center text-sm font-medium text-gray-500">El Elyon Supported Living Homes</p>
				{body}
			</div>
		</main>
	);
}
