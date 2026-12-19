import {NextRequest, NextResponse} from 'next/server';
import {getCopyDocument} from '@/db/mutations/isp-copies';
import {formErrorResponse} from '@/lib/forms/errors';
import {readCopySession} from '@/lib/forms/sign-session';

// Public, session required: the signed plan with its signatures.
export async function GET(req: NextRequest, {params}: {params: Promise<{token: string}>}) {
	try {
		const {token} = await params;
		const res = NextResponse.json(await getCopyDocument(token, readCopySession(req)));
		res.headers.set('Cache-Control', 'no-store');
		return res;
	} catch (error) {
		return formErrorResponse(error, 'CopyDocument');
	}
}
