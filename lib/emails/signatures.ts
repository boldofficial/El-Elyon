import {Resend} from 'resend';
import {escapePrintHtml as esc} from '@/components/shared/printDocument';

/**
 * Emails for remote ISP signing and signed copies. No email names the resident or includes
 * plan content (HIPAA: DECIDED 12/16, the resident's name stays out). The link
 * plus a separately emailed code is what unlocks the document, so a forwarded
 * or intercepted message alone reveals nothing about who the plan is for.
 */

// Created on first send: the Resend client throws without an API key, and
// building an email (or importing this file in a test) needs none.
let resend: Resend | null = null;
const fromEmail = process.env.FROM_EMAIL || 'El Elyon <noreply@yourdomain.com>';
const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3001';

export function signingUrl(token: string) {
	return `${baseUrl}/sign/${token}`;
}

export function copyUrl(token: string) {
	return `${baseUrl}/copy/${token}`;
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
	resend ??= new Resend(process.env.RESEND_API_KEY);
	const {error} = await resend.emails.send({from: fromEmail, to, subject, html});
	if (error) {
		console.error('[signatures] Resend error', error);
		return {success: false as const, error: 'Email could not be sent'};
	}
	return {success: true as const};
}

export interface SigningLinkEmailArgs {
	to: string;
	signerName: string;
	/** Name of the admin or supervisor sending the link. */
	requestedBy: string;
	token: string;
	expiresAt: Date;
}

/** The link email's HTML, separate from sending so it can be tested. */
export function signingLinkEmailHtml(args: Omit<SigningLinkEmailArgs, 'to'>) {
	const url = signingUrl(args.token);
	return shell(
		'Please review and sign an Individual Support Plan',
		`<p>Hello ${esc(args.signerName)},</p>
		<p>${esc(args.requestedBy)} at El Elyon has asked you to review and sign an Individual Support Plan.</p>
		<p style="margin: 24px 0;"><a href="${esc(url)}" style="background: #2563eb; color: #fff; padding: 12px 20px; border-radius: 6px; text-decoration: none; font-weight: bold; display: inline-block;">Review and sign</a></p>
		<p>For your security we will email you a 6-digit code when you open the link. The link expires on ${esc(
			args.expiresAt.toLocaleDateString('en-US', {month: 'long', day: 'numeric', year: 'numeric'})
		)}.</p>
		<p style="font-size: 12px; color: #6b7280;">If the button does not work, copy this address into your browser:<br/>${esc(url)}</p>`
	);
}

export async function sendSigningLinkEmail(args: SigningLinkEmailArgs) {
	return send(args.to, 'Signature requested: Individual Support Plan', signingLinkEmailHtml(args));
}

export interface SignedCopyEmailArgs {
	to: string;
	recipientName: string;
	/** Name of the admin or supervisor sending the copy. */
	sentBy: string;
	token: string;
	expiresAt: Date;
}

/** The signed-copy email's HTML. Names no resident and carries no plan content. */
export function signedCopyEmailHtml(args: Omit<SignedCopyEmailArgs, 'to'>) {
	const url = copyUrl(args.token);
	return shell(
		'Your signed copy of an Individual Support Plan',
		`<p>Hello ${esc(args.recipientName)},</p>
		<p>${esc(args.sentBy)} at El Elyon has sent you a copy of the Individual Support Plan you signed.</p>
		<p style="margin: 24px 0;"><a href="${esc(url)}" style="background: #2563eb; color: #fff; padding: 12px 20px; border-radius: 6px; text-decoration: none; font-weight: bold; display: inline-block;">View and download</a></p>
		<p>For your security we will email you a 6-digit code when you open the link. The link expires on ${esc(
			args.expiresAt.toLocaleDateString('en-US', {month: 'long', day: 'numeric', year: 'numeric'})
		)}; save a copy before then.</p>
		<p style="font-size: 12px; color: #6b7280;">If the button does not work, copy this address into your browser:<br/>${esc(url)}</p>`
	);
}

export async function sendSignedCopyEmail(args: SignedCopyEmailArgs) {
	return send(args.to, 'Your signed copy: Individual Support Plan', signedCopyEmailHtml(args));
}

export async function sendSigningCodeEmail(args: {to: string; code: string; purpose?: 'sign' | 'copy'}) {
	const copy = args.purpose === 'copy';
	const html = shell(
		copy ? 'Your access code' : 'Your signing code',
		`<p>Enter this code to open the document:</p>
		<p style="font-size: 32px; letter-spacing: 6px; font-weight: bold; margin: 16px 0;">${esc(args.code)}</p>
		<p>The code expires in 10 minutes. Do not share it with anyone.</p>`
	);
	return send(args.to, `Your El Elyon ${copy ? 'access' : 'signing'} code: ${args.code}`, html);
}
