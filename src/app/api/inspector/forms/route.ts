// src/app/api/inspector/forms/route.ts
//
// Read-only view of an ISP or evacuation assessment that was filled in the app
// (there is no file to download). Same scope rule as /api/inspector/download:
// only documents the inspector dashboard lists for the session's location.
// DQA Memo 26-001 expects surveyors to read ISPs and assessments this way.

import {NextResponse} from 'next/server';
import {eq} from 'drizzle-orm';
import {db} from '@/db/index';
import {fireEvac, ispFiles} from '@/db/schema';
import {getInspectorSession} from '@/lib/inspector-auth';
import {getInspectorLocationData} from '@/db/queries/inspector';
import {listSignatures, publicSignature} from '@/db/mutations/isp-forms';
import {contentIntegrity} from '@/lib/forms/hash';
import {logAudit} from '@/lib/db-helpers';

export async function GET(req: Request) {
	const session = await getInspectorSession(req);
	if (!session) return NextResponse.json({error: 'No active session'}, {status: 401});

	const {searchParams} = new URL(req.url);
	const type = searchParams.get('type');
	const id = searchParams.get('id');
	if ((type !== 'isp' && type !== 'fire_evac') || !id) {
		return NextResponse.json({error: 'Missing type or id'}, {status: 400});
	}

	const data = await getInspectorLocationData(session.location);
	const listed =
		type === 'isp'
			? data.isps.some((i) => i.id === id && i.hasForm)
			: data.fireEvacPlans.some((p) => p.id === id && p.hasForm);
	if (!listed) return NextResponse.json({error: 'Not found'}, {status: 404});

	try {
		let body: Record<string, unknown>;
		if (type === 'isp') {
			const row = await db.query.ispFiles.findFirst({where: eq(ispFiles.id, id), with: {resident: true}});
			if (!row?.formData) return NextResponse.json({error: 'Not found'}, {status: 404});
			const signatures = (await listSignatures(row.id)).map(publicSignature).filter((s) => s.status !== 'voided');
			body = {
				type,
				residentName: row.resident?.name ?? '',
				statusLine: `${row.versionLabel} · Effective ${row.effectiveDate.toLocaleDateString('en-US')}`,
				formKey: row.formKey,
				formRevision: row.formRevision,
				formData: row.formData,
				finalizedAt: row.finalizedAt,
				finalizedBy: row.finalizedBy,
				contentHash: row.contentHash,
				integrity: contentIntegrity(row),
				signatures
			};
		} else {
			const row = await db.query.fireEvac.findFirst({where: eq(fireEvac.id, id)});
			if (!row?.formData || row.status !== 'final') return NextResponse.json({error: 'Not found'}, {status: 404});
			body = {
				type,
				statusLine: `Version ${row.version} · Final`,
				formKey: row.formKey,
				formRevision: row.formRevision,
				formData: row.formData,
				finalizedAt: row.finalizedAt,
				finalizedBy: row.finalizedBy,
				contentHash: row.contentHash,
				integrity: contentIntegrity(row),
				signatures: []
			};
		}
		await logAudit({
			clerkUserId: null,
			event: 'inspector.view_form',
			details: `Inspector viewed ${type} ${id} (access ${session.accessId})`,
			deviceId: 'inspector',
			location: session.location
		});
		const res = NextResponse.json(body);
		res.headers.set('Cache-Control', 'no-store');
		return res;
	} catch (error) {
		console.error('Inspector form view error:', error);
		return NextResponse.json({error: 'Could not load the document'}, {status: 500});
	}
}
