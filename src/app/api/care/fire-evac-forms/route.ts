import {NextRequest, NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {createFireEvacDraft, fireEvacPrefill} from '@/db/mutations/fire-evac-forms';
import {formErrorResponse} from '@/lib/forms/errors';

/** GET ?residentId= — header prefill and "start from last assessment" data. */
export async function GET(req: NextRequest) {
	try {
		const {userId} = await auth();
		if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
		const residentId = new URL(req.url).searchParams.get('residentId');
		if (!residentId) return NextResponse.json({error: 'residentId is required'}, {status: 400});
		return NextResponse.json(await fireEvacPrefill(userId, residentId));
	} catch (error) {
		return formErrorResponse(error, 'FireEvacFormPrefill');
	}
}

/** POST {residentId, formData} — start a draft assessment. */
export async function POST(req: NextRequest) {
	try {
		const {userId} = await auth();
		if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
		const body = await req.json().catch(() => null);
		if (!body || typeof body.residentId !== 'string') {
			return NextResponse.json({error: 'residentId is required'}, {status: 400});
		}
		const row = await createFireEvacDraft(userId, body.residentId, body.formData ?? {});
		return NextResponse.json(row, {status: 201});
	} catch (error) {
		return formErrorResponse(error, 'FireEvacFormCreate');
	}
}
