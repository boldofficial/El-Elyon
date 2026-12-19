import {NextRequest, NextResponse} from 'next/server';
import {verifyCopyCode} from '@/db/mutations/isp-copies';
import {formErrorResponse} from '@/lib/forms/errors';
import {writeCopySession} from '@/lib/forms/sign-session';
import {clientIp} from '@/lib/signing';

// Public: checks the emailed code and starts a 60-minute viewing session.
export async function POST(req: NextRequest, {params}: {params: Promise<{token: string}>}) {
	try {
		const {token} = await params;
		const body = await req.json().catch(() => null);
		const secret = await verifyCopyCode(token, body?.code ?? '', {ip: clientIp(req.headers), userAgent: req.headers.get('user-agent')});
		return writeCopySession(NextResponse.json({ok: true}), token, secret);
	} catch (error) {
		return formErrorResponse(error, 'CopyVerifyCode');
	}
}
