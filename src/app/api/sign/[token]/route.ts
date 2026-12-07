import {NextRequest, NextResponse} from 'next/server';
import {getSigningStatus} from '@/db/mutations/isp-signatures';
import {formErrorResponse} from '@/lib/forms/errors';
import {readSignSession} from '@/lib/forms/sign-session';

// Public (no Clerk session): guarded by the link token. Returns no PHI.
export async function GET(req: NextRequest, {params}: {params: Promise<{token: string}>}) {
	try {
		const {token} = await params;
		const res = NextResponse.json(await getSigningStatus(token, readSignSession(req)));
		res.headers.set('Cache-Control', 'no-store');
		return res;
	} catch (error) {
		return formErrorResponse(error, 'SignStatus');
	}
}
