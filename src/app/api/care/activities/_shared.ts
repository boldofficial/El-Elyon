// src/app/api/care/activities/_shared.ts
//
// Helpers shared by the activity routes. Not a route itself (Next.js only
// treats `route.ts` as one).

import {NextResponse} from 'next/server';
import {AccessDeniedError} from '@/lib/db-helpers';
import {ActivityConflictError, ActivityValidationError} from '@/db/mutations/home-activities';

export {readJsonObject, NO_STORE} from '../tasks/_shared';

export const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function activityErrorResponse(error: unknown, fallback: string) {
	if (error instanceof AccessDeniedError) {
		return NextResponse.json({error: 'Access denied'}, {status: 403});
	}
	if (error instanceof ActivityValidationError) {
		return NextResponse.json({error: error.message}, {status: 400});
	}
	if (error instanceof ActivityConflictError) {
		return NextResponse.json({error: error.message}, {status: 409});
	}
	console.error(fallback, error instanceof Error ? error.message : error);
	return NextResponse.json({error: 'Internal server error'}, {status: 500});
}
