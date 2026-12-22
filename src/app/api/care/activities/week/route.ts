// src/app/api/care/activities/week/route.ts
//
//   PUT {location, weekStart, reason, note?}
//     Why a home did no activity in a missed week. Saying it again replaces
//     what was said before.

import {NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {saveWeekReason} from '@/db/mutations/home-activities';
import {NO_STORE, activityErrorResponse, readJsonObject} from '../_shared';

export async function PUT(request: Request) {
	const {userId} = await auth();
	if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});

	const body = await readJsonObject(request);
	if (!body) return NextResponse.json({error: 'Invalid JSON'}, {status: 400});

	try {
		return NextResponse.json(await saveWeekReason(userId, body), {headers: NO_STORE});
	} catch (error) {
		return activityErrorResponse(error, 'Error saving week reason:');
	}
}
