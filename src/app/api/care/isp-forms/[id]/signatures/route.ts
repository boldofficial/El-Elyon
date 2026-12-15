import {NextRequest, NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {markSignatureOptional, sendSigningLink, signInPerson} from '@/db/mutations/isp-signatures';
import {formErrorResponse} from '@/lib/forms/errors';
import {clientIp, parseSignatureInput} from '@/lib/signing';

/** Only an explicit true/false changes whether a participant must sign; left out, the last choice stands. */
function requiredFlag(value: unknown): boolean | undefined {
	return typeof value === 'boolean' ? value : undefined;
}

/**
 * POST — collect a signature on a finalized in-app ISP.
 *   {action: 'in_person', participantIndex, consent, signatureKind, signatureImage | typedSignature, deviceId?}
 *   {action: 'send_link', participantIndex, email, required?}
 *   {action: 'mark_optional', participantIndex}
 */
export async function POST(req: NextRequest, {params}: {params: Promise<{id: string}>}) {
	try {
		const {userId} = await auth();
		if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
		const {id} = await params;
		const body = await req.json().catch(() => null);
		if (!body || typeof body !== 'object') return NextResponse.json({error: 'Invalid body'}, {status: 400});

		if (body.action === 'in_person') {
			const signature = parseSignatureInput(body);
			if (!signature.ok) return NextResponse.json({error: signature.error}, {status: 400});
			const saved = await signInPerson(
				userId,
				id,
				{participantIndex: body.participantIndex, signature: signature.value, consent: body.consent === true, required: requiredFlag(body.required)},
				{ip: clientIp(req.headers), userAgent: req.headers.get('user-agent'), deviceId: typeof body.deviceId === 'string' ? body.deviceId : null}
			);
			return NextResponse.json(saved, {status: 201});
		}
		if (body.action === 'send_link') {
			const saved = await sendSigningLink(userId, id, {
				participantIndex: body.participantIndex,
				email: body.email,
				required: requiredFlag(body.required)
			});
			return NextResponse.json(saved, {status: 201});
		}
		if (body.action === 'mark_optional') {
			return NextResponse.json(await markSignatureOptional(userId, id, body.participantIndex));
		}
		return NextResponse.json({error: 'Unknown action'}, {status: 400});
	} catch (error) {
		return formErrorResponse(error, 'IspSignatureAction');
	}
}
