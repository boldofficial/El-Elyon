// src/app/api/care/activities/suggestions/[id]/route.ts
//
//   PATCH {action: 'edit', type, typeOther?, place?, note?, locations?}
//   PATCH {action: 'remove'}

import {NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {changeSuggestion} from '@/db/mutations/recreation-suggestions';
import {NO_STORE, UUID_RE, activityErrorResponse, readJsonObject} from '../../_shared';

export async function PATCH(request: Request, {params}: {params: Promise<{id: string}>}) {
	const {userId} = await auth();
	if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});

	const {id} = await params;
	if (!UUID_RE.test(id)) return NextResponse.json({error: 'Not found'}, {status: 404});
	const body = await readJsonObject(request);
	if (!body) return NextResponse.json({error: 'Invalid JSON'}, {status: 400});

	try {
		return NextResponse.json(await changeSuggestion(userId, id, body), {headers: NO_STORE});
	} catch (error) {
		return activityErrorResponse(error, 'Error updating recreation suggestion:');
	}
}
