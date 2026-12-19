import {NextRequest, NextResponse} from 'next/server';
import {getCopyStatus} from '@/db/mutations/isp-copies';
import {formErrorResponse} from '@/lib/forms/errors';
import {readCopySession} from '@/lib/forms/sign-session';

// Public (no Clerk session): guarded by the link token. Returns no PHI.
export async function GET(req: NextRequest, {params}: {params: Promise<{token: string}>}) {
	try {
		const {token} = await params;
		const res = NextResponse.json(await getCopyStatus(token, readCopySession(req)));
		res.headers.set('Cache-Control', 'no-store');
		return res;
	} catch (error) {
		return formErrorResponse(error, 'CopyStatus');
	}
}
