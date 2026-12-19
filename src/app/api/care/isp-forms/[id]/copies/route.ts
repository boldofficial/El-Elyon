import {NextRequest, NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {sendSignedCopies} from '@/db/mutations/isp-copies';
import {formErrorResponse} from '@/lib/forms/errors';

/** POST: email a signed-copy link to everyone who signed this plan (admin / supervisor at the resident's house). */
export async function POST(_req: NextRequest, {params}: {params: Promise<{id: string}>}) {
	try {
		const {userId} = await auth();
		if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
		const {id} = await params;
		return NextResponse.json(await sendSignedCopies(userId, id));
	} catch (error) {
		return formErrorResponse(error, 'IspSendCopies');
	}
}
