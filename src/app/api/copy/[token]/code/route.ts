import {NextRequest, NextResponse} from 'next/server';
import {sendCopyCode} from '@/db/mutations/isp-copies';
import {formErrorResponse} from '@/lib/forms/errors';

// Public: emails a 6-digit code to the address the copy was sent to.
export async function POST(_req: NextRequest, {params}: {params: Promise<{token: string}>}) {
	try {
		const {token} = await params;
		return NextResponse.json(await sendCopyCode(token));
	} catch (error) {
		return formErrorResponse(error, 'CopySendCode');
	}
}
