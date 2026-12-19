'use client';

import React, {useCallback, useState} from 'react';
import {toast} from 'sonner';
import {CheckCircle2, Clock, FileCheck2, Loader2, Mail, PenLine, ShieldCheck, XCircle} from 'lucide-react';
import SignaturePad, {type SignatureValue} from './SignaturePad';
import {CONSENT_TEXT} from '@/lib/forms/consent';
import {signerRoleLabel, type IspParticipant} from '@/lib/forms/isp-dane-afh';
import {getDeviceId} from '@/lib/device';

export interface PublicSignature {
	id: string;
	participantIndex: number | null;
	signerName: string;
	signerRole: string;
	signerEmail: string | null;
	required: boolean;
	method: 'in_person' | 'remote';
	status: 'pending' | 'signed' | 'declined' | 'voided';
	signedAt: string | null;
	facilitatedByName: string | null;
	otpVerifiedAt: string | null;
	tokenExpiresAt: string | null;
	lastSentAt: string | null;
	declineReason: string | null;
	declinedAt: string | null;
}

export interface ActivationInfo {
	canActivate: boolean;
	blockers: string[];
	warnings: string[];
}

const btn =
	'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:pointer-events-none disabled:opacity-50';
const btnPrimary = `${btn} bg-blue-600 text-white hover:bg-blue-700`;
const btnSecondary = `${btn} border border-gray-300 bg-white text-gray-800 hover:bg-gray-50`;
const btnQuiet = `${btn} text-gray-600 hover:bg-gray-100`;

function fmt(iso: string | null) {
	return iso ? new Date(iso).toLocaleString(undefined, {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}) : '';
}

async function errorMessage(res: Response, fallback: string) {
	const body = await res.json().catch(() => null);
	return body?.error || fallback;
}

/** True when the event happened after the plan went live, so managers can spot late changes. */
function afterActivation(at: string | null, activatedAt: string | null) {
	return !!at && !!activatedAt && new Date(at).getTime() > new Date(activatedAt).getTime();
}

function statusFor(sig: PublicSignature | undefined, activatedAt: string | null) {
	if (!sig) return {icon: <Clock className="h-4 w-4 text-gray-400" />, text: 'Not requested yet', tone: 'text-gray-600'};
	if (sig.status === 'signed') {
		const late = afterActivation(sig.signedAt, activatedAt) ? ' · after the plan went live' : '';
		return {
			icon: <CheckCircle2 className="h-4 w-4 text-green-600" />,
			text:
				sig.method === 'in_person'
					? `Signed in person ${fmt(sig.signedAt)}${sig.facilitatedByName ? ` · with ${sig.facilitatedByName}` : ''}${late}`
					: `Signed by email link ${fmt(sig.signedAt)}${late}`,
			tone: 'text-green-800'
		};
	}
	if (sig.status === 'declined') {
		const when = sig.declinedAt ? ` ${fmt(sig.declinedAt)}` : '';
		const late = afterActivation(sig.declinedAt, activatedAt) ? ' · after the plan went live' : '';
		return {
			icon: <XCircle className="h-4 w-4 text-red-600" />,
			text: `Declined${when}${late}${sig.declineReason ? `: “${sig.declineReason}”` : ''}`,
			tone: 'text-red-800'
		};
	}
	if (sig.method === 'remote' && sig.tokenExpiresAt) {
		const expired = new Date(sig.tokenExpiresAt).getTime() < Date.now();
		return {
			icon: <Mail className={`h-4 w-4 ${expired ? 'text-red-500' : 'text-blue-600'}`} />,
			text: expired
				? 'Link expired — send a new one'
				: `Link sent ${fmt(sig.lastSentAt)}${sig.otpVerifiedAt ? ' · opened' : ''} · expires ${fmt(sig.tokenExpiresAt)}`,
			tone: expired ? 'text-red-700' : 'text-blue-800'
		};
	}
	return {icon: <Clock className="h-4 w-4 text-gray-400" />, text: sig.required ? 'Waiting' : 'Optional — not signed', tone: 'text-gray-600'};
}

export default function IspSignaturesPanel({
	ispFileId,
	status,
	participants,
	signatures,
	activation,
	activatedAt,
	residentName,
	onChanged
}: {
	ispFileId: string;
	status: string;
	activatedAt: string | null;
	participants: IspParticipant[];
	signatures: PublicSignature[];
	activation: ActivationInfo | null;
	residentName: string;
	onChanged: () => Promise<void> | void;
}) {
	const [busy, setBusy] = useState<string | null>(null);
	const [signing, setSigning] = useState<IspParticipant | null>(null);
	const [emailFor, setEmailFor] = useState<{index: number; email: string} | null>(null);

	const live = (index: number) =>
		signatures.find((s) => s.participantIndex === index && (s.status === 'signed' || s.status === 'pending')) ??
		signatures.find((s) => s.participantIndex === index && s.status === 'declined');

	const post = useCallback(
		async (key: string, body: Record<string, unknown>, success: string) => {
			setBusy(key);
			try {
				const res = await fetch(`/api/care/isp-forms/${ispFileId}/signatures`, {
					method: 'POST',
					headers: {'Content-Type': 'application/json'},
					body: JSON.stringify(body)
				});
				if (!res.ok) throw new Error(await errorMessage(res, 'Something went wrong'));
				toast.success(success);
				await onChanged();
				return true;
			} catch (error) {
				toast.error(error instanceof Error ? error.message : 'Something went wrong');
				return false;
			} finally {
				setBusy(null);
			}
		},
		[ispFileId, onChanged]
	);

	const cancelRequest = async (sig: PublicSignature) => {
		if (!window.confirm(`Cancel the signing request for ${sig.signerName}? Their link will stop working.`)) return;
		setBusy(`void-${sig.id}`);
		try {
			const res = await fetch(`/api/care/isp-forms/${ispFileId}/signatures/${sig.id}`, {method: 'DELETE'});
			if (!res.ok) throw new Error(await errorMessage(res, 'Could not cancel'));
			toast.success('Request cancelled');
			await onChanged();
		} catch (error) {
			toast.error(error instanceof Error ? error.message : 'Could not cancel');
		} finally {
			setBusy(null);
		}
	};

	// Signed copies (DECIDED 12/18: manager button only, never automatic).
	const signedWithEmail = participants.filter((p) => {
		const sig = live(p.index);
		return sig?.status === 'signed' && !!(sig.signerEmail || p.email);
	});
	const signedWithoutEmail = participants.filter((p) => {
		const sig = live(p.index);
		return sig?.status === 'signed' && !(sig.signerEmail || p.email);
	});

	const sendCopies = async () => {
		const names = signedWithEmail.map((p) => `• ${p.name}`).join('\n');
		const message =
			`Email a signed copy of this plan to:\n\n${names}\n\n` +
			'Each person gets a link that works for 30 days. Opening it emails them a 6-digit code first. The email does not name the resident.' +
			(signedWithoutEmail.length ? `\n\nNot sent (no email address): ${signedWithoutEmail.map((p) => p.name).join(', ')}` : '');
		if (!window.confirm(message)) return;
		setBusy('copies');
		try {
			const res = await fetch(`/api/care/isp-forms/${ispFileId}/copies`, {method: 'POST'});
			if (!res.ok) throw new Error(await errorMessage(res, 'Could not send copies'));
			const result: {sent: {name: string}[]; skipped: {name: string; reason: string}[]} = await res.json();
			if (result.sent.length) toast.success(`Signed copy sent to ${result.sent.map((s) => s.name).join(', ')}`);
			if (result.skipped.length) {
				toast.warning(`Not sent to ${result.skipped.map((s) => `${s.name} (${s.reason})`).join('; ')}`, {duration: 10000});
			}
		} catch (error) {
			toast.error(error instanceof Error ? error.message : 'Could not send copies');
		} finally {
			setBusy(null);
		}
	};

	const activate = async () => {
		const gaps = activation?.warnings ?? [];
		const message = gaps.length
			? `Activate this plan with signatures missing?\n\n${gaps.map((g) => `• ${g}`).join('\n')}\n\n` +
				'This is your decision and it will be recorded under your name. They can still sign after the plan is live, and new signatures or declines will show here.\n\n' +
				'The current plan will be archived and staff will be asked to read and acknowledge this one.'
			: 'Make this the active plan? The current plan will be archived and staff will be asked to read and acknowledge this one.';
		if (!window.confirm(message)) return;
		setBusy('activate');
		try {
			const res = await fetch('/api/care/isp-files', {
				method: 'PUT',
				headers: {'Content-Type': 'application/json'},
				body: JSON.stringify({ispFileId, acknowledgeSignatureGaps: gaps.length > 0})
			});
			if (!res.ok) throw new Error(await errorMessage(res, 'Could not activate'));
			toast.success('Plan activated');
			await onChanged();
		} catch (error) {
			toast.error(error instanceof Error ? error.message : 'Could not activate');
		} finally {
			setBusy(null);
		}
	};

	// Count against required participants only: someone marked "Not required"
	// should not make a fully signed plan read as incomplete.
	const requiredParticipants = participants.filter((p) => live(p.index)?.required !== false);
	const signedCount = requiredParticipants.filter((p) => live(p.index)?.status === 'signed').length;
	const optionalSigned = participants.filter((p) => live(p.index)?.required === false && live(p.index)?.status === 'signed').length;
	const isActive = status === 'active';
	const isArchived = status === 'archived';

	return (
		<section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="sig-heading">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h3 id="sig-heading" className="text-base font-semibold text-gray-900">
						Signatures
					</h3>
					<p className="mt-0.5 text-sm text-gray-600">
						{signedCount} of {requiredParticipants.length} required signature{requiredParticipants.length === 1 ? '' : 's'} collected
						{optionalSigned > 0 ? ` (plus ${optionalSigned} optional)` : ''}. Each signature is tied to this exact version of the plan.
					</p>
				</div>
				<span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-700">
					<ShieldCheck className="h-3.5 w-3.5" /> Sealed at finalize
				</span>
			</div>

			<ul className="mt-4 divide-y divide-gray-100 rounded-lg border border-gray-200">
				{participants.map((p) => {
					const sig = live(p.index);
					const st = statusFor(sig, activatedAt);
					const canAct = !isArchived && sig?.status !== 'signed';
					return (
						<li key={p.index} className="p-3">
							<div className="flex flex-wrap items-start justify-between gap-3">
								<div className="min-w-0">
									<p className="font-medium text-gray-900">
										{p.name}
										<span className="ml-2 text-sm font-normal text-gray-500">{signerRoleLabel(p.role)}</span>
										{sig && !sig.required && <span className="ml-2 rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600">optional</span>}
									</p>
									<p className={`mt-0.5 flex items-center gap-1.5 text-sm ${st.tone}`}>
										{st.icon}
										{st.text}
									</p>
								</div>
								{canAct && (
									<div className="flex flex-wrap items-center gap-1.5">
										<button type="button" className={btnPrimary} onClick={() => setSigning(p)} disabled={!!busy}>
											<PenLine className="h-4 w-4" /> Sign on this device
										</button>
										<button
											type="button"
											className={btnSecondary}
											disabled={!!busy}
											onClick={() => setEmailFor({index: p.index, email: sig?.signerEmail || p.email || ''})}
										>
											<Mail className="h-4 w-4" /> {sig?.method === 'remote' ? 'Resend link' : 'Email link'}
										</button>
										{sig?.status === 'pending' && sig.method === 'remote' && (
											<button type="button" className={btnQuiet} disabled={!!busy} onClick={() => void cancelRequest(sig)}>
												Cancel request
											</button>
										)}
										{(!sig || sig.required) && sig?.status !== 'declined' && (
											<button
												type="button"
												className={btnQuiet}
												disabled={!!busy}
												onClick={() => void post(`opt-${p.index}`, {action: 'mark_optional', participantIndex: p.index}, `${p.name} marked as not required`)}
											>
												Not required
											</button>
										)}
									</div>
								)}
							</div>

							{emailFor?.index === p.index && (
								<form
									className="mt-3 flex flex-wrap items-end gap-2 rounded-md bg-gray-50 p-3"
									onSubmit={async (ev) => {
										ev.preventDefault();
										const ok = await post(`link-${p.index}`, {action: 'send_link', participantIndex: p.index, email: emailFor.email}, `Signing link sent to ${p.name}`);
										if (ok) setEmailFor(null);
									}}
								>
									<div className="min-w-[16rem] flex-1">
										<label htmlFor={`email-${p.index}`} className="mb-1 block text-xs font-medium text-gray-700">
											Email for {p.name}
										</label>
										<input
											id={`email-${p.index}`}
											type="email"
											required
											className="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
											value={emailFor.email}
											onChange={(ev) => setEmailFor({index: p.index, email: ev.target.value})}
										/>
									</div>
									<button type="submit" className={btnPrimary} disabled={busy === `link-${p.index}`}>
										{busy === `link-${p.index}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />} Send
									</button>
									<button type="button" className={btnQuiet} onClick={() => setEmailFor(null)}>
										Cancel
									</button>
									<p className="w-full text-xs text-gray-500">
										They get a link (valid 7 days) and, when they open it, a 6-digit code by email. The email does not name {residentName} or include the plan.
									</p>
								</form>
							)}
						</li>
					);
				})}
			</ul>

			{signedWithEmail.length + signedWithoutEmail.length > 0 && (
				<div className="mt-4 flex flex-wrap items-start justify-between gap-3 rounded-lg border border-gray-200 p-4">
					<div className="min-w-0 text-sm">
						<p className="font-medium text-gray-900">Signed copies</p>
						<p className="mt-0.5 max-w-prose text-gray-600">
							Email everyone who has signed a link to view and download this plan with its signatures. The link works for 30 days and asks for an emailed code first.
							{signedWithoutEmail.length > 0 && ` No email address for ${signedWithoutEmail.map((p) => p.name).join(', ')}; add one in the participants list to include them.`}
						</p>
					</div>
					<button type="button" className={btnSecondary} disabled={!signedWithEmail.length || busy === 'copies'} onClick={() => void sendCopies()}>
						{busy === 'copies' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCheck2 className="h-4 w-4" />} Email signed copies
					</button>
				</div>
			)}

			{/* Activation */}
			<div className="mt-4 rounded-lg border border-gray-200 bg-gray-50 p-4">
				{isActive ? (
					<div className="text-sm">
						<p className="flex items-center gap-2 font-medium text-green-800">
							<CheckCircle2 className="h-4 w-4" /> This is the active plan{activatedAt ? ` (since ${fmt(activatedAt)})` : ''}.
						</p>
						{activation && activation.warnings.length > 0 && (
							<>
								<p className="mt-2 text-gray-700">Still outstanding. They can sign or decline at any time, and the change will show above:</p>
								<ul className="mt-1 list-disc space-y-0.5 pl-5 text-amber-800">
									{activation.warnings.map((w) => (
										<li key={w}>{w}</li>
									))}
								</ul>
							</>
						)}
					</div>
				) : isArchived ? (
					<p className="text-sm text-gray-600">This plan was replaced by a newer version.</p>
				) : activation === null ? (
					<p className="text-sm text-amber-800">
						Activation rules are not set up yet (decideActivation in lib/forms/signatures.ts), so this plan cannot be activated from here.
					</p>
				) : (
					<div className="flex flex-wrap items-start justify-between gap-3">
						<div className="text-sm">
							{activation.blockers.length > 0 && (
								<ul className="list-disc space-y-0.5 pl-5 text-gray-800">
									{activation.blockers.map((b) => (
										<li key={b}>{b}</li>
									))}
								</ul>
							)}
							{activation.warnings.length > 0 && (
								<>
									<p className="font-medium text-gray-900">Not every required participant has signed. Activating now is your call:</p>
									<ul className="mt-1 list-disc space-y-0.5 pl-5 text-amber-800">
										{activation.warnings.map((w) => (
											<li key={w}>{w}</li>
										))}
									</ul>
									<p className="mt-1 text-gray-600">They can still sign after the plan goes live.</p>
								</>
							)}
							{activation.canActivate && activation.warnings.length === 0 && <p className="text-gray-700">Everyone required has signed. Ready to activate.</p>}
						</div>
						<button type="button" className={btnPrimary} disabled={!activation.canActivate || busy === 'activate'} onClick={() => void activate()}>
							{busy === 'activate' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}{' '}
							{activation.warnings.length > 0 ? 'Activate anyway' : 'Activate plan'}
						</button>
					</div>
				)}
			</div>

			{signing && (
				<InPersonSignDialog
					participant={signing}
					busy={busy === `sign-${signing.index}`}
					onCancel={() => setSigning(null)}
					onSubmit={async (value) => {
						const ok = await post(
							`sign-${signing.index}`,
							{action: 'in_person', participantIndex: signing.index, consent: true, deviceId: safeDeviceId(), ...value},
							`${signing.name} signed`
						);
						if (ok) setSigning(null);
					}}
				/>
			)}
		</section>
	);
}

function safeDeviceId() {
	try {
		return getDeviceId();
	} catch {
		return null;
	}
}

function InPersonSignDialog({
	participant,
	busy,
	onCancel,
	onSubmit
}: {
	participant: IspParticipant;
	busy: boolean;
	onCancel: () => void;
	onSubmit: (value: NonNullable<SignatureValue>) => Promise<void>;
}) {
	const [value, setValue] = useState<SignatureValue>(null);
	const [consent, setConsent] = useState(false);
	return (
		<div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="sign-title">
			<div className="w-full max-w-lg rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
				<h4 id="sign-title" className="text-lg font-semibold text-gray-900">
					Sign as {participant.name}
				</h4>
				<p className="mt-1 text-sm text-gray-600">
					{signerRoleLabel(participant.role)}. Hand the device to {participant.name}. They should read the plan before signing.
				</p>
				<div className="mt-4">
					<SignaturePad signerName={participant.name} onChange={setValue} disabled={busy} />
				</div>
				<label className="mt-4 flex items-start gap-2 text-sm text-gray-800">
					<input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-gray-300" checked={consent} onChange={(ev) => setConsent(ev.target.checked)} />
					<span>{CONSENT_TEXT}</span>
				</label>
				<div className="mt-5 flex justify-end gap-2">
					<button type="button" className={btnSecondary} onClick={onCancel} disabled={busy}>
						Cancel
					</button>
					<button type="button" className={btnPrimary} disabled={!value || !consent || busy} onClick={() => value && void onSubmit(value)}>
						{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PenLine className="h-4 w-4" />} Sign
					</button>
				</div>
			</div>
		</div>
	);
}
