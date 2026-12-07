import {NextRequest, NextResponse} from 'next/server';
import {sendSigningCode} from '@/db/mutations/isp-signatures';
import {formErrorResponse} from '@/lib/forms/errors';

// Public: emails a 6-digit code to the address the request was sent to.
export async function POST(_req: NextRequest, {params}: {params: Promise<{token: string}>}) {
	try {
		const {token} = await params;
		return NextResponse.json(await sendSigningCode(token));
	} catch (error) {
		return formErrorResponse(error, 'SignSendCode');
	}
}
