/**
 * E-sign consent shown to every signer (in person and remote). UETA (Wis.
 * Stat. ch. 137) applies when the parties agree to transact electronically;
 * this checkbox is that agreement. Bump CONSENT_VERSION whenever the text
 * changes: each signature records the version it agreed to.
 */
export const CONSENT_VERSION = 'esign-consent-2026-12';
export const CONSENT_TEXT =
	'I agree to sign this document electronically. I understand that my electronic signature has the same legal effect as my handwritten signature (Wis. Stat. ch. 137), and that I have reviewed the Individual Support Plan shown above.';
