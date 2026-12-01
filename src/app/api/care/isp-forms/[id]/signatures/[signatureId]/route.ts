import {NextRequest, NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {voidSignatureRequest} from '@/db/mutations/isp-signatures';
import {formErrorResponse} from '@/lib/forms/errors';

/** DELETE — cancel a pending signature request; its link stops working. */
export async function DELETE(_req: NextRequest, {params}: {params: Promise<{id: string; signatureId: string}>}) {
	try {
		const {userId} = await auth();
		if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
		const {signatureId} = await params;
		return NextResponse.json(await voidSignatureRequest(userId, signatureId));
	} catch (error) {
		return formErrorResponse(error, 'IspSignatureVoid');
	}
}
