import {NextRequest, NextResponse} from 'next/server';
import {submitRemoteSignature} from '@/db/mutations/isp-signatures';
import {formErrorResponse} from '@/lib/forms/errors';
import {readSignSession, writeSignSession} from '@/lib/forms/sign-session';
import {clientIp, parseSignatureInput} from '@/lib/signing';

// Public, session required: records the signature against the shown content hash.
export async function POST(req: NextRequest, {params}: {params: Promise<{token: string}>}) {
	try {
		const {token} = await params;
		const body = await req.json().catch(() => null);
		const signature = parseSignatureInput(body);
		if (!signature.ok) return NextResponse.json({error: signature.error}, {status: 400});
		const result = await submitRemoteSignature(
			token,
			readSignSession(req),
			{signature: signature.value, consent: body?.consent === true, contentHash: String(body?.contentHash ?? '')},
			{ip: clientIp(req.headers), userAgent: req.headers.get('user-agent')}
		);
		return writeSignSession(NextResponse.json(result), token, null);
	} catch (error) {
		return formErrorResponse(error, 'SignSubmit');
	}
}
