import {NextRequest, NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {finalizeIspDraft} from '@/db/mutations/isp-forms';
import {formErrorResponse} from '@/lib/forms/errors';

/** POST — validate and freeze the plan so it can be signed. */
export async function POST(_req: NextRequest, {params}: {params: Promise<{id: string}>}) {
	try {
		const {userId} = await auth();
		if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
		const {id} = await params;
		const row = await finalizeIspDraft(userId, id);
		return NextResponse.json({id: row.id, contentHash: row.contentHash, finalizedAt: row.finalizedAt});
	} catch (error) {
		return formErrorResponse(error, 'IspFormFinalize');
	}
}
