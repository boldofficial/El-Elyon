import {NextRequest, NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {createIspDraft, ispPrefill} from '@/db/mutations/isp-forms';
import {formErrorResponse} from '@/lib/forms/errors';
import {getOperationalTimeZone} from '@/db/queries/care';
import {computeOperationalDate} from '@/lib/operational-time';

/** GET ?residentId= — header/participant prefill and "start from current plan". */
export async function GET(req: NextRequest) {
	try {
		const {userId} = await auth();
		if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
		const residentId = new URL(req.url).searchParams.get('residentId');
		if (!residentId) return NextResponse.json({error: 'residentId is required'}, {status: 400});
		return NextResponse.json(await ispPrefill(userId, residentId));
	} catch (error) {
		return formErrorResponse(error, 'IspFormPrefill');
	}
}

/** POST {residentId, formData, versionLabel?, effectiveDate?} — start a draft ISP. */
export async function POST(req: NextRequest) {
	try {
		const {userId} = await auth();
		if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
		const body = await req.json().catch(() => null);
		if (!body || typeof body.residentId !== 'string') {
			return NextResponse.json({error: 'residentId is required'}, {status: 400});
		}
		const row = await createIspDraft(userId, body.residentId, {
			formData: body.formData ?? {},
			versionLabel: typeof body.versionLabel === 'string' ? body.versionLabel : undefined,
			// Default to today in the homes' time zone: a bare `new Date()` is UTC
			// and reads as tomorrow every evening in Wisconsin.
			effectiveDate:
				typeof body.effectiveDate === 'string'
					? body.effectiveDate
					: computeOperationalDate(new Date(), await getOperationalTimeZone())
		});
		return NextResponse.json({id: row.id}, {status: 201});
	} catch (error) {
		return formErrorResponse(error, 'IspFormCreate');
	}
}
