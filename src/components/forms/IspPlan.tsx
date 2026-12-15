'use client';

import React, {useCallback, useEffect, useState} from 'react';
import {toast} from 'sonner';
import {Loader2} from 'lucide-react';
import BodyPortal from './BodyPortal';
import FormEditor from './FormEditor';
import IspSignaturesPanel, {type ActivationInfo, type PublicSignature} from './IspSignaturesPanel';
import {printForm, type PrintSignature} from './printForm';
import {ispFinalizeProblems, ispParticipants, signerRoleLabel} from '@/lib/forms/isp-dane-afh';
import {getFormDef} from '@/lib/forms/registry';
import type {FormData} from '@/lib/forms/types';

interface IspFormResponse {
	id: string;
	residentName: string;
	versionLabel: string;
	effectiveDate: string;
	status: 'draft' | 'active' | 'archived';
	formKey: string;
	formRevision: string;
	formData: FormData;
	finalizedAt: string | null;
	finalizedBy: string | null;
	activatedAt: string | null;
	contentHash: string | null;
	integrity: 'ok' | 'altered' | 'unsealed';
	canManage: boolean;
	signatures: (PublicSignature & {ipAddress: string | null; signatureImage: string | null; typedSignature: string | null})[];
	activation: ActivationInfo | null;
	compareTo: {label: string; data: FormData} | null;
}

async function errorMessage(res: Response, fallback: string) {
	const body = await res.json().catch(() => null);
	if (body?.issues?.length > 1) return `${body.error}: ${body.issues.slice(0, 3).join('; ')}`;
	return body?.error || fallback;
}

function verificationText(s: IspFormResponse['signatures'][number]) {
	if (s.method === 'in_person') {
		if (s.status !== 'signed') return s.status === 'pending' ? 'Not yet signed' : '';
		return s.facilitatedByName ? `Signed in person, facilitated by ${s.facilitatedByName}` : 'Signed in person';
	}
	if (s.status === 'signed') return `Email link + one-time code to ${s.signerEmail ? s.signerEmail.replace(/^(.).*(@.*)$/, '$1***$2') : 'signer'} verified`;
	if (s.status === 'pending') return s.lastSentAt ? 'Link sent, not yet signed' : 'Not yet signed';
	return '';
}

const inputClass =
	'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:bg-gray-50';

interface IspPlanProps {
	id: string;
	onClose: () => void;
	onChanged: () => void;
}

export default function IspPlan(props: IspPlanProps) {
	return (
		<BodyPortal>
			<IspPlanScreen {...props} />
		</BodyPortal>
	);
}

function IspPlanScreen({id, onClose, onChanged}: IspPlanProps) {
	const [row, setRow] = useState<IspFormResponse | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [meta, setMeta] = useState<{versionLabel: string; effectiveDate: string} | null>(null);

	const fetchRow = useCallback(async () => {
		const res = await fetch(`/api/care/isp-forms/${id}`);
		if (!res.ok) return {error: await errorMessage(res, 'Could not load the plan')};
		return {row: (await res.json()) as IspFormResponse};
	}, [id]);

	const apply = useCallback((result: {row?: IspFormResponse; error?: string}) => {
		if (result.error) setError(result.error);
		else if (result.row) {
			setRow(result.row);
			setMeta({versionLabel: result.row.versionLabel, effectiveDate: result.row.effectiveDate.slice(0, 10)});
		}
	}, []);

	const reload = useCallback(async () => {
		apply(await fetchRow());
		onChanged();
	}, [apply, fetchRow, onChanged]);

	useEffect(() => {
		let cancelled = false;
		fetchRow().then((r) => {
			if (!cancelled) apply(r);
		});
		return () => {
			cancelled = true;
		};
	}, [fetchRow, apply]);

	if (error) {
		return (
			<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
				<div className="max-w-sm rounded-lg bg-white p-6 text-sm shadow-xl">
					<p className="font-medium text-gray-900">{error}</p>
					<button type="button" className="mt-4 rounded-md border px-3 py-2" onClick={onClose}>
						Close
					</button>
				</div>
			</div>
		);
	}
	if (!row || !meta) {
		return (
			<div className="fixed inset-0 z-50 flex items-center justify-center bg-white/70">
				<Loader2 className="h-6 w-6 animate-spin text-gray-500" aria-label="Loading plan" />
			</div>
		);
	}

	const def = getFormDef(row.formKey, row.formRevision);
	if (!def) return null;
	const editable = row.canManage && !row.finalizedAt;

	const saveMeta = async (patch: Partial<{versionLabel: string; effectiveDate: string}>) => {
		const res = await fetch(`/api/care/isp-forms/${row.id}`, {
			method: 'PUT',
			headers: {'Content-Type': 'application/json'},
			body: JSON.stringify(patch)
		});
		if (!res.ok) toast.error(await errorMessage(res, 'Could not save'));
	};

	const badge =
		row.integrity === 'altered'
			? {label: 'Altered after finalizing', tone: 'warn' as const}
			: row.status === 'active'
				? {label: 'Active plan', tone: 'final' as const}
				: row.status === 'archived'
					? {label: 'Archived', tone: 'final' as const}
					: row.finalizedAt
						? {label: 'Finalized · collecting signatures', tone: 'draft' as const}
						: {label: 'Draft', tone: 'draft' as const};

	const printSignatures: PrintSignature[] = row.signatures
		.filter((s) => s.status !== 'voided')
		.map((s) => ({
			participantIndex: s.participantIndex,
			signerName: s.signerName,
			roleLabel: signerRoleLabel(s.signerRole),
			required: s.required,
			method: s.method,
			status: s.status,
			// A decline has no signing time; show when it was declined instead.
			signedAt: s.status === 'declined' ? s.declinedAt : s.signedAt,
			signatureImage: s.signatureImage,
			typedSignature: s.typedSignature,
			verification: verificationText(s),
			ipAddress: s.ipAddress,
			declineReason: s.declineReason
		}));

	return (
		<FormEditor
			key={`${row.id}-${row.finalizedAt ?? 'draft'}`}
			def={def}
			initialData={row.formData}
			readOnly={!editable}
			title="Individual Support Plan"
			subtitle={`${row.residentName} · ${row.versionLabel}`}
			statusBadge={badge}
			onClose={onClose}
			compareTo={row.compareTo}
			topSlot={
				<div className="grid gap-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:grid-cols-2 sm:p-5">
					<div>
						<label htmlFor="isp-version-label" className="mb-1 block text-sm font-medium text-gray-800">
							Version name
						</label>
						<input
							id="isp-version-label"
							className={inputClass}
							value={meta.versionLabel}
							disabled={!editable}
							maxLength={255}
							onChange={(ev) => setMeta({...meta, versionLabel: ev.target.value})}
							onBlur={() => editable && meta.versionLabel.trim() && void saveMeta({versionLabel: meta.versionLabel})}
						/>
					</div>
					<div>
						<label htmlFor="isp-effective" className="mb-1 block text-sm font-medium text-gray-800">
							Effective date <span className="font-normal text-gray-500">(starts the 6-month review clock)</span>
						</label>
						<input
							id="isp-effective"
							type="date"
							className={inputClass}
							value={meta.effectiveDate}
							disabled={!editable}
							onChange={(ev) => {
								setMeta({...meta, effectiveDate: ev.target.value});
								if (ev.target.value) void saveMeta({effectiveDate: ev.target.value});
							}}
						/>
					</div>
				</div>
			}
			onSave={
				editable
					? async (formData) => {
							const res = await fetch(`/api/care/isp-forms/${row.id}`, {
								method: 'PUT',
								headers: {'Content-Type': 'application/json'},
								body: JSON.stringify({formData})
							});
							if (!res.ok) throw new Error(await errorMessage(res, 'Save failed'));
						}
					: undefined
			}
			finalizeProblems={(d) => ispFinalizeProblems(d, def)}
			finalizeLabel="Finalize for signing"
			finalizeConfirm="Finalize this plan? Its text is sealed so every signature is tied to exactly this version. Later changes need a new version."
			onFinalize={
				editable
					? async () => {
							const res = await fetch(`/api/care/isp-forms/${row.id}/finalize`, {method: 'POST'});
							if (!res.ok) {
								const msg = await errorMessage(res, 'Could not finalize');
								toast.error(msg);
								throw new Error(msg);
							}
							toast.success('Plan finalized. Collect signatures below.');
							await reload();
						}
					: undefined
			}
			onDiscard={
				editable
					? async () => {
							const res = await fetch(`/api/care/isp-forms/${row.id}`, {method: 'DELETE'});
							if (!res.ok) {
								toast.error(await errorMessage(res, 'Could not discard'));
								return;
							}
							toast.success('Draft discarded');
							onChanged();
							onClose();
						}
					: undefined
			}
			onPrint={(data) =>
				void printForm({
					def,
					data,
					statusLine: `${row.versionLabel} · Effective ${new Date(row.effectiveDate).toLocaleDateString()}`,
					finalizedAt: row.finalizedAt,
					finalizedBy: row.finalizedBy,
					contentHash: row.contentHash,
					integrity: row.integrity,
					signatures: printSignatures
				}).catch(() => toast.error('Could not open the print view'))
			}
		>
			{row.finalizedAt && row.canManage && (
				<IspSignaturesPanel
					ispFileId={row.id}
					status={row.status}
					participants={ispParticipants(row.formData)}
					signatures={row.signatures}
					activation={row.activation}
					activatedAt={row.activatedAt}
					residentName={row.residentName}
					onChanged={reload}
				/>
			)}
		</FormEditor>
	);
}
