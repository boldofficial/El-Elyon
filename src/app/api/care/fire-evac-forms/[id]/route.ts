import {NextRequest, NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {discardFireEvacDraft, getFireEvacForm, updateFireEvacDraft} from '@/db/mutations/fire-evac-forms';
import {formErrorResponse} from '@/lib/forms/errors';

type Ctx = {params: Promise<{id: string}>};

export async function GET(_req: NextRequest, {params}: Ctx) {
	try {
		const {userId} = await auth();
		if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
		const {id} = await params;
		return NextResponse.json(await getFireEvacForm(userId, id));
	} catch (error) {
		return formErrorResponse(error, 'FireEvacFormGet');
	}
}

/** PUT {formData} — save a draft (autosave). */
export async function PUT(req: NextRequest, {params}: Ctx) {
	try {
		const {userId} = await auth();
		if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
		const {id} = await params;
		const body = await req.json().catch(() => null);
		if (!body || typeof body.formData !== 'object') {
			return NextResponse.json({error: 'formData is required'}, {status: 400});
		}
		const row = await updateFireEvacDraft(userId, id, body.formData);
		return NextResponse.json({id: row.id, updatedAt: row.updatedAt});
	} catch (error) {
		return formErrorResponse(error, 'FireEvacFormUpdate');
	}
}

/** DELETE — discard a draft. Final assessments cannot be deleted here. */
export async function DELETE(_req: NextRequest, {params}: Ctx) {
	try {
		const {userId} = await auth();
		if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
		const {id} = await params;
		await discardFireEvacDraft(userId, id);
		return NextResponse.json({ok: true});
	} catch (error) {
		return formErrorResponse(error, 'FireEvacFormDiscard');
	}
}
