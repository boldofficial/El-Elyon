// src/app/api/care/activities/suggestions/route.ts
//
// Ideas for a week's recreation activity. Admins and Manage Recreation only;
// homes read them through GET /api/care/activities.
//   POST {weekStart, suggestions: [{type, typeOther?, place?, note?, locations?}]}
//        locations: home names; leave out for every home

import {NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {postSuggestions} from '@/db/mutations/recreation-suggestions';
import {NO_STORE, activityErrorResponse, readJsonObject} from '../_shared';

export async function POST(request: Request) {
	const {userId} = await auth();
	if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});

	const body = await readJsonObject(request);
	if (!body) return NextResponse.json({error: 'Invalid JSON'}, {status: 400});

	try {
		return NextResponse.json(await postSuggestions(userId, body), {
			status: 201,
			headers: NO_STORE,
		});
	} catch (error) {
		return activityErrorResponse(error, 'Error posting recreation suggestions:');
	}
}
