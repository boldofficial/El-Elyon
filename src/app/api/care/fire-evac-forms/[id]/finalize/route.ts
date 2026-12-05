import {NextRequest, NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {finalizeFireEvacDraft} from '@/db/mutations/fire-evac-forms';
import {getOperationalTimeZone} from '@/db/queries/care';
import {computeOperationalDate} from '@/lib/operational-time';
import {formErrorResponse} from '@/lib/forms/errors';

/** POST — validate, freeze and version the assessment. */
export async function POST(_req: NextRequest, {params}: {params: Promise<{id: string}>}) {
	try {
		const {userId} = await auth();
		if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
		const {id} = await params;
		const today = computeOperationalDate(new Date(), await getOperationalTimeZone());
		const row = await finalizeFireEvacDraft(userId, id, today);
		return NextResponse.json({id: row.id, version: row.version, contentHash: row.contentHash});
	} catch (error) {
		return formErrorResponse(error, 'FireEvacFormFinalize');
	}
}
