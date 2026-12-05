import {NextRequest, NextResponse} from 'next/server';
import {verifySigningCode} from '@/db/mutations/isp-signatures';
import {formErrorResponse} from '@/lib/forms/errors';
import {writeSignSession} from '@/lib/forms/sign-session';
import {clientIp} from '@/lib/signing';

// Public: checks the emailed code and starts a 60-minute signing session.
export async function POST(req: NextRequest, {params}: {params: Promise<{token: string}>}) {
	try {
		const {token} = await params;
		const body = await req.json().catch(() => null);
		const secret = await verifySigningCode(token, body?.code ?? '', {ip: clientIp(req.headers), userAgent: req.headers.get('user-agent')});
		return writeSignSession(NextResponse.json({ok: true}), token, secret);
	} catch (error) {
		return formErrorResponse(error, 'SignVerifyCode');
	}
}
