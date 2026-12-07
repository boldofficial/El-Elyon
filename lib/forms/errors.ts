import {NextResponse} from 'next/server';
import {AccessDeniedError} from '@/lib/db-helpers';
import {internalServerError} from '@/lib/api-errors';
import {FormValidationError} from './types';

/** The document does not exist, or the caller may not know it exists. */
export class FormNotFoundError extends Error {
	constructor(message = 'Not found') {
		super(message);
		this.name = 'FormNotFoundError';
	}
}

/** The action does not fit the document's state (e.g. editing a final form). */
export class FormStateError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'FormStateError';
	}
}

/** Maps form-route errors to responses without leaking internals. */
export function formErrorResponse(error: unknown, context: string): NextResponse {
	if (error instanceof AccessDeniedError) {
		return NextResponse.json({error: 'Access denied'}, {status: 403});
	}
	if (error instanceof FormNotFoundError) {
		return NextResponse.json({error: error.message}, {status: 404});
	}
	if (error instanceof FormValidationError) {
		return NextResponse.json({error: error.message, issues: error.issues}, {status: 400});
	}
	if (error instanceof FormStateError) {
		return NextResponse.json({error: error.message}, {status: 409});
	}
	return internalServerError(error, context);
}
