'use client';

import React, {useEffect, useMemo, useState} from 'react';
import {Loader2, Printer, X} from 'lucide-react';
import {buildFormPrintHtml, printForm, type FormPrintInput, type PrintSignature} from '@/components/forms/printForm';
import {getFormDef} from '@/lib/forms/registry';
import {signerRoleLabel} from '@/lib/forms/isp-dane-afh';

interface InspectorSignature {
	participantIndex: number | null;
	signerName: string;
	signerRole: string;
	required: boolean;
	method: 'in_person' | 'remote';
	status: 'pending' | 'signed' | 'declined' | 'voided';
	signedAt: string | null;
	signatureImage: string | null;
	typedSignature: string | null;
	facilitatedByName: string | null;
	otpVerifiedAt: string | null;
	ipAddress: string | null;
	declineReason: string | null;
}

/** Read-only paper-style view of an in-app ISP or evac assessment for inspectors. */
export default function InspectorFormViewer({doc, onClose}: {doc: {type: 'isp' | 'fire_evac'; id: string; title: string}; onClose: () => void}) {
	const [input, setInput] = useState<FormPrintInput | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		fetch(`/api/inspector/forms?type=${doc.type}&id=${encodeURIComponent(doc.id)}`, {cache: 'no-store'})
			.then(async (res) => {
				const body = await res.json().catch(() => null);
				if (cancelled) return;
				if (!res.ok || !body) return setError(body?.error || 'Could not load the document');
				const def = getFormDef(body.formKey, body.formRevision);
				if (!def) return setError('Unknown form version');
				const signatures: PrintSignature[] = (body.signatures as InspectorSignature[]).map((s) => ({
					participantIndex: s.participantIndex,
					signerName: s.signerName,
					roleLabel: signerRoleLabel(s.signerRole),
					required: s.required,
					method: s.method,
					status: s.status,
					signedAt: s.signedAt,
					signatureImage: s.signatureImage,
					typedSignature: s.typedSignature,
					verification:
						s.method === 'in_person'
							? `Signed in person${s.facilitatedByName ? `, facilitated by ${s.facilitatedByName}` : ''}`
							: s.otpVerifiedAt || s.status === 'signed'
								? 'Email link + one-time code verified'
								: 'Link sent',
					ipAddress: s.ipAddress,
					declineReason: s.declineReason
				}));
				setInput({
					def,
					data: body.formData,
					statusLine: body.statusLine,
					finalizedAt: body.finalizedAt,
					finalizedBy: body.finalizedBy,
					contentHash: body.contentHash,
					integrity: body.integrity,
					signatures
				});
			})
			.catch(() => !cancelled && setError('Could not load the document'));
		return () => {
			cancelled = true;
		};
	}, [doc]);

	const html = useMemo(() => (input ? buildFormPrintHtml(input) : ''), [input]);

	return (
		<div className="fixed inset-0 z-50 flex flex-col bg-gray-900/40 p-0 sm:p-6" role="dialog" aria-modal="true" aria-label={doc.title}>
			<div className="mx-auto flex h-full w-full max-w-4xl flex-col overflow-hidden bg-white shadow-xl sm:rounded-xl">
				<div className="flex items-center justify-between gap-3 border-b px-4 py-3">
					<p className="truncate font-medium text-gray-900">{doc.title}</p>
					<div className="flex items-center gap-2">
						<button
							type="button"
							disabled={!input}
							onClick={() => input && void printForm(input)}
							className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
						>
							<Printer className="h-4 w-4" /> Print
						</button>
						<button type="button" onClick={onClose} className="rounded-full p-2 text-gray-500 hover:bg-gray-100" aria-label="Close">
							<X className="h-5 w-5" />
						</button>
					</div>
				</div>
				{error ? (
					<p className="p-6 text-sm text-red-700">{error}</p>
				) : !input ? (
					<div className="flex flex-1 items-center justify-center">
						<Loader2 className="h-6 w-6 animate-spin text-gray-400" aria-label="Loading" />
					</div>
				) : (
					<iframe title={doc.title} srcDoc={html} sandbox="allow-same-origin" className="block w-full flex-1" />
				)}
			</div>
		</div>
	);
}
