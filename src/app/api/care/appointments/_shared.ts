// src/app/api/care/appointments/_shared.ts
//
// Helpers shared by the appointment routes. Not a route itself (Next.js only
// treats `route.ts` as one).

import {NextResponse} from 'next/server';
import {AccessDeniedError} from '@/lib/db-helpers';
import {
	AppointmentConflictError,
	AppointmentValidationError,
} from '@/db/mutations/appointments';

export {readJsonObject, NO_STORE} from '../tasks/_shared';

export function appointmentErrorResponse(error: unknown, fallback: string) {
	if (error instanceof AccessDeniedError) {
		return NextResponse.json({error: 'Access denied'}, {status: 403});
	}
	if (error instanceof AppointmentValidationError) {
		return NextResponse.json({error: error.message}, {status: 400});
	}
	if (error instanceof AppointmentConflictError) {
		return NextResponse.json({error: error.message}, {status: 409});
	}
	console.error(fallback, error instanceof Error ? error.message : error);
	return NextResponse.json({error: 'Internal server error'}, {status: 500});
}
