import {NextRequest, NextResponse} from 'next/server';
import {declineRemoteSignature} from '@/db/mutations/isp-signatures';
import {formErrorResponse} from '@/lib/forms/errors';
import {readSignSession, writeSignSession} from '@/lib/forms/sign-session';
import {clientIp} from '@/lib/signing';

// Public, session required: the signer declines, with a reason the supervisor sees.
export async function POST(req: NextRequest, {params}: {params: Promise<{token: string}>}) {
	try {
		const {token} = await params;
		const body = await req.json().catch(() => null);
		await declineRemoteSignature(token, readSignSession(req), body?.reason ?? '', {
			ip: clientIp(req.headers),
			userAgent: req.headers.get('user-agent')
		});
		return writeSignSession(NextResponse.json({ok: true}), token, null);
	} catch (error) {
		return formErrorResponse(error, 'SignDecline');
	}
}
