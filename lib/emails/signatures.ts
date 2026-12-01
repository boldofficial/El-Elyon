import {Resend} from 'resend';
import {escapePrintHtml as esc} from '@/components/shared/printDocument';

/**
 * Emails for remote ISP signing. Neither email names the resident or includes
 * plan content: the link plus a separately emailed code is what unlocks the
 * document, so a forwarded or intercepted message alone reveals nothing.
 */

const resend = new Resend(process.env.RESEND_API_KEY);
const fromEmail = process.env.FROM_EMAIL || 'El Elyon <noreply@yourdomain.com>';
const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3001';

export function signingUrl(token: string) {
	return `${baseUrl}/sign/${token}`;
}

function shell(title: string, body: string) {
	return `<div style="font-family: Arial, Helvetica, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1f2937;">
		<h1 style="font-size: 20px; margin: 0 0 16px;">${esc(title)}</h1>
		${body}
		<p style="font-size: 12px; color: #6b7280; margin-top: 32px;">El Elyon Supported Living Homes. If you were not expecting this message, you can ignore it.</p>
	</div>`;
}

async function send(to: string, subject: string, html: string) {
	if (!process.env.RESEND_API_KEY) {
		console.error('[signatures] RESEND_API_KEY not configured');
		return {success: false as const, error: 'Email service not configured'};
	}
	const {error} = await resend.emails.send({from: fromEmail, to, subject, html});
	if (error) {
		console.error('[signatures] Resend error', error);
		return {success: false as const, error: 'Email could not be sent'};
	}
	return {success: true as const};
}

export async function sendSigningLinkEmail(args: {to: string; signerName: string; requestedBy: string; token: string; expiresAt: Date}) {
	const url = signingUrl(args.token);
	const html = shell(
		'Please review and sign an Individual Support Plan',
		`<p>Hello ${esc(args.signerName)},</p>
		<p>${esc(args.requestedBy)} at El Elyon has asked you to review and sign an Individual Support Plan you helped develop.</p>
		<p style="margin: 24px 0;"><a href="${esc(url)}" style="background: #2563eb; color: #fff; padding: 12px 20px; border-radius: 6px; text-decoration: none; font-weight: bold; display: inline-block;">Review and sign</a></p>
		<p>For your security we will email you a 6-digit code when you open the link. The link expires on ${esc(
			args.expiresAt.toLocaleDateString('en-US', {month: 'long', day: 'numeric', year: 'numeric'})
		)}.</p>
		<p style="font-size: 12px; color: #6b7280;">If the button does not work, copy this address into your browser:<br/>${esc(url)}</p>`
	);
	return send(args.to, 'Signature requested: Individual Support Plan', html);
}

export async function sendSigningCodeEmail(args: {to: string; code: string}) {
	const html = shell(
		'Your signing code',
		`<p>Enter this code to open the document:</p>
		<p style="font-size: 32px; letter-spacing: 6px; font-weight: bold; margin: 16px 0;">${esc(args.code)}</p>
		<p>The code expires in 10 minutes. Do not share it with anyone.</p>`
	);
	return send(args.to, `Your El Elyon signing code: ${args.code}`, html);
}
