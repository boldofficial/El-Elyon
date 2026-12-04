'use client';

import React, {useCallback, useEffect, useState} from 'react';
import {toast} from 'sonner';
import {Loader2} from 'lucide-react';
import BodyPortal from './BodyPortal';
import FormEditor from './FormEditor';
import {printForm} from './printForm';
import {fireEvacFinalizeProblems} from '@/lib/forms/fire-evac-assessment';
import {getFormDef} from '@/lib/forms/registry';
import type {FormData} from '@/lib/forms/types';

interface FireEvacFormRow {
	id: string;
	residentName: string;
	status: 'draft' | 'final';
	version: number | null;
	formKey: string;
	formRevision: string;
	formData: FormData;
	contentHash: string | null;
	finalizedAt: string | null;
	finalizedBy: string | null;
	integrity: 'ok' | 'altered' | 'unsealed';
}

/** Local calendar date (YYYY-MM-DD) for the client-side finalize preview. */
function localToday() {
	const d = new Date();
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function errorMessage(res: Response, fallback: string) {
	const body = await res.json().catch(() => null);
	if (body?.issues?.length > 1) return `${body.error}: ${body.issues.slice(0, 3).join('; ')}`;
	return body?.error || fallback;
}

interface FireEvacAssessmentProps {
	id: string;
	canEdit: boolean;
	onClose: () => void;
	onChanged: () => void;
}

export default function FireEvacAssessment(props: FireEvacAssessmentProps) {
	return (
		<BodyPortal>
			<FireEvacAssessmentScreen {...props} />
		</BodyPortal>
	);
}

function FireEvacAssessmentScreen({id, canEdit, onClose, onChanged}: FireEvacAssessmentProps) {
	const [row, setRow] = useState<FireEvacFormRow | null>(null);
	const [error, setError] = useState<string | null>(null);

	const fetchRow = useCallback(async (): Promise<{row?: FireEvacFormRow; error?: string}> => {
		const res = await fetch(`/api/care/fire-evac-forms/${id}`);
		if (!res.ok) return {error: await errorMessage(res, 'Could not load the assessment')};
		return {row: await res.json()};
	}, [id]);

	const load = useCallback(async () => {
		const result = await fetchRow();
		if (result.error) setError(result.error);
		else if (result.row) setRow(result.row);
	}, [fetchRow]);

	useEffect(() => {
		let cancelled = false;
		fetchRow().then((result) => {
			if (cancelled) return;
			if (result.error) setError(result.error);
			else if (result.row) setRow(result.row);
		});
		return () => {
			cancelled = true;
		};
	}, [fetchRow]);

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
	if (!row) {
		return (
			<div className="fixed inset-0 z-50 flex items-center justify-center bg-white/70">
				<Loader2 className="h-6 w-6 animate-spin text-gray-500" aria-label="Loading assessment" />
			</div>
		);
	}

	const def = getFormDef(row.formKey, row.formRevision);
	if (!def) return null;
	const isDraft = row.status === 'draft';
	const editable = isDraft && canEdit;

	return (
		<FormEditor
			key={`${row.id}-${row.status}`}
			def={def}
			initialData={row.formData}
			readOnly={!editable}
			title="Resident Evacuation Assessment"
			subtitle={`${row.residentName} · WI DHS F-62373`}
			statusBadge={
				row.integrity === 'altered'
					? {label: 'Altered after finalizing', tone: 'warn'}
					: isDraft
						? {label: 'Draft', tone: 'draft'}
						: {label: `Final · v${row.version}`, tone: 'final'}
			}
			onClose={onClose}
			onSave={
				editable
					? async (formData) => {
							const res = await fetch(`/api/care/fire-evac-forms/${row.id}`, {
								method: 'PUT',
								headers: {'Content-Type': 'application/json'},
								body: JSON.stringify({formData})
							});
							if (!res.ok) throw new Error(await errorMessage(res, 'Save failed'));
						}
					: undefined
			}
			finalizeProblems={(data) => fireEvacFinalizeProblems(data, localToday())}
			finalizeLabel="Finalize assessment"
			finalizeConfirm="Finalize this assessment? It becomes the resident's current evacuation assessment and can no longer be edited."
			onFinalize={
				editable
					? async () => {
							const res = await fetch(`/api/care/fire-evac-forms/${row.id}/finalize`, {method: 'POST'});
							if (!res.ok) {
								const msg = await errorMessage(res, 'Could not finalize');
								toast.error(msg);
								throw new Error(msg);
							}
							toast.success('Assessment finalized');
							onChanged();
							await load();
						}
					: undefined
			}
			onDiscard={
				editable
					? async () => {
							const res = await fetch(`/api/care/fire-evac-forms/${row.id}`, {method: 'DELETE'});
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
					statusLine: isDraft ? 'Draft' : `Version ${row.version} · Final`,
					finalizedAt: row.finalizedAt,
					finalizedBy: row.finalizedBy,
					contentHash: row.contentHash,
					integrity: row.integrity
				}).catch(() => toast.error('Could not open the print view'))
			}
		/>
	);
}
