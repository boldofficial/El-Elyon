'use client';

import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {Download, Loader2, Lock, Mail, XCircle} from 'lucide-react';
import {buildFormPrintHtml, printForm, type FormPrintInput, type PrintSignature} from './printForm';
import {getFormDef} from '@/lib/forms/registry';
import type {FormData} from '@/lib/forms/types';

/**
 * Public page behind a signed-copy link (DECIDED 12/18). Same guard as the
 * signing page: an emailed 6-digit code first, then the plan with every
 * signature and the signature certificate, and a Download PDF button that
 * opens the browser's print dialog (Save as PDF).
 */

type State = 'loading' | 'invalid' | 'expired' | 'unavailable' | 'needs_code' | 'verified';

interface CopyDoc {
	recipientName: string;
	residentName: string;
	versionLabel: string;
	effectiveDate: string;
	formKey: string;
	formRevision: string;
	formData: FormData;
	contentHash: string;
	finalizedAt: string | null;
	finalizedBy: string | null;
	expiresAt: string;
	signatures: PrintSignature[];
}

const btn =
	'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50';
const btnPrimary = `${btn} bg-blue-600 text-white hover:bg-blue-700`;

function longDate(iso: string) {
	return new Date(iso).toLocaleDateString('en-US', {month: 'long', day: 'numeric', year: 'numeric'});
}

async function errorMessage(res: Response, fallback: string) {
	const body = await res.json().catch(() => null);
	return body?.error || fallback;
}

function Card({children}: {children: React.ReactNode}) {
	return <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">{children}</div>;
}

function Message({title, body}: {title: string; body: string}) {
	return (
		<Card>
			<div className="flex flex-col items-center text-center">
				<XCircle className="h-10 w-10 text-gray-400" />
				<h1 className="mt-3 text-xl font-semibold text-gray-900">{title}</h1>
				<p className="mt-2 max-w-md text-sm text-gray-600">{body}</p>
			</div>
		</Card>
	);
}

export default function SignedCopy({token}: {token: string}) {
	const [state, setState] = useState<State>('loading');
	const [recipientName, setRecipientName] = useState<string | null>(null);
	const [maskedEmail, setMaskedEmail] = useState<string | null>(null);
	const [codeSent, setCodeSent] = useState(false);
	const [code, setCode] = useState('');
	const [doc, setDoc] = useState<CopyDoc | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const api = `/api/copy/${encodeURIComponent(token)}`;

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
			setRecipientName(body.recipientName ?? null);
			setMaskedEmail(body.maskedEmail ?? null);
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

	const def = doc ? getFormDef(doc.formKey, doc.formRevision) : null;
	const printInput: FormPrintInput | null = useMemo(
		() =>
			doc && def
				? {
						def,
						data: doc.formData,
						statusLine: `${doc.versionLabel} · Effective ${new Date(doc.effectiveDate).toLocaleDateString()}`,
						finalizedAt: doc.finalizedAt,
						finalizedBy: doc.finalizedBy,
						contentHash: doc.contentHash,
						integrity: 'ok',
						signatures: doc.signatures
					}
				: null,
		[doc, def]
	);
	const previewHtml = useMemo(() => (printInput ? buildFormPrintHtml(printInput) : ''), [printInput]);

	const download = async () => {
		if (!printInput) return;
		setError(null);
		// The browser suggests the page title as the PDF's file name.
		const before = document.title;
		document.title = 'Individual Support Plan - signed copy';
		try {
			await printForm(printInput);
		} catch {
			setError('The download could not be prepared. Try again, or use your browser’s Print menu.');
		} finally {
			setTimeout(() => (document.title = before), 2000);
		}
	};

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
			body = <Message title="This link is not valid" body="It may have been replaced by a newer link. Please use the most recent email, or ask the house supervisor to send you a new copy." />;
			break;
		case 'expired':
			body = <Message title="This link has expired" body="Links to signed copies last 30 days. Please ask the house supervisor to send you a new one." />;
			break;
		case 'unavailable':
			body = <Message title="This copy is no longer available" body="Please ask the house supervisor to send you a new copy." />;
			break;
		case 'needs_code':
			body = (
				<Card>
					<div className="flex items-start gap-3">
						<span className="rounded-full bg-blue-50 p-2 text-blue-700">
							<Lock className="h-5 w-5" />
						</span>
						<div>
							<h1 className="text-xl font-semibold text-gray-900">Hello{recipientName ? `, ${recipientName}` : ''}</h1>
							<p className="mt-1 text-sm text-gray-600">
								This link opens your copy of a signed Individual Support Plan. To protect the resident’s information, we first email a 6-digit code to {maskedEmail ?? 'your address'}.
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
			body = doc && printInput && (
				<div className="space-y-6">
					<Card>
						<p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Signed Individual Support Plan</p>
						<h1 className="mt-1 text-xl font-semibold text-gray-900">{doc.residentName}</h1>
						<p className="text-sm text-gray-600">
							{doc.versionLabel} · Copy for {doc.recipientName}
						</p>
						<div className="mt-5 flex flex-wrap items-center justify-between gap-3">
							<p className="max-w-md text-sm text-gray-600">
								This link works until {longDate(doc.expiresAt)}. To keep a copy, press Download PDF and choose “Save as PDF” as the printer.
							</p>
							<button type="button" className={btnPrimary} onClick={() => void download()}>
								<Download className="h-4 w-4" /> Download PDF
							</button>
						</div>
						{error && (
							<p className="mt-3 text-sm text-red-700" role="alert">
								{error}
							</p>
						)}
					</Card>
					<div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
						<iframe title="Signed plan" srcDoc={previewHtml} sandbox="allow-same-origin" className="block h-[75vh] w-full" />
					</div>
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
