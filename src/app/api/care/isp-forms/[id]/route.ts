import {NextRequest, NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {discardIspDraft, getIspForm, updateIspDraft} from '@/db/mutations/isp-forms';
import {formErrorResponse} from '@/lib/forms/errors';

type Ctx = {params: Promise<{id: string}>};

export async function GET(_req: NextRequest, {params}: Ctx) {
	try {
		const {userId} = await auth();
		if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
		const {id} = await params;
		return NextResponse.json(await getIspForm(userId, id));
	} catch (error) {
		return formErrorResponse(error, 'IspFormGet');
	}
}

/** PUT {formData?, versionLabel?, effectiveDate?} — save a draft (autosave). */
export async function PUT(req: NextRequest, {params}: Ctx) {
	try {
		const {userId} = await auth();
		if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
		const {id} = await params;
		const body = await req.json().catch(() => null);
		if (!body || typeof body !== 'object') return NextResponse.json({error: 'Invalid body'}, {status: 400});
		const row = await updateIspDraft(userId, id, body);
		return NextResponse.json({id: row.id, versionLabel: row.versionLabel, effectiveDate: row.effectiveDate});
	} catch (error) {
		return formErrorResponse(error, 'IspFormUpdate');
	}
}

/** DELETE — discard an unfinalized draft. */
export async function DELETE(_req: NextRequest, {params}: Ctx) {
	try {
		const {userId} = await auth();
		if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
		const {id} = await params;
		await discardIspDraft(userId, id);
		return NextResponse.json({ok: true});
	} catch (error) {
		return formErrorResponse(error, 'IspFormDiscard');
	}
}
