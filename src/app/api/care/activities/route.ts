// src/app/api/care/activities/route.ts
//
// Weekly recreation activities for each home.
//   GET  ?calendar=YYYY-MM -> {today, homes, activities}  (caller's homes)
//   GET  ?overview=YYYY-MM -> the same plus {month, rows}: home by week
//   GET  ?residentId=<id>  -> {today, residentName, entries}
//   GET  ?tonight=<home>   -> {activities}: today's plans to confirm, from 5 PM
//   POST {location, status: 'done' | 'planned', activityDate, type, typeOther?,
//         place, note?, tookPart?: residentId[]}
//
// Location scope is enforced in db/queries|mutations/home-activities.ts.

import {NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {
	getActivitiesToConfirmTonight,
	getActivityCalendar,
	getActivityOverview,
	getResidentRecreation,
} from '@/db/queries/home-activities';
import {createHomeActivity} from '@/db/mutations/home-activities';
import {NO_STORE, UUID_RE, activityErrorResponse, readJsonObject} from './_shared';

export async function GET(request: Request) {
	const {userId} = await auth();
	if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});

	const {searchParams} = new URL(request.url);
	const residentId = searchParams.get('residentId');
	const overview = searchParams.get('overview');
	const tonight = searchParams.get('tonight');
	if (residentId && !UUID_RE.test(residentId)) {
		return NextResponse.json({error: 'Not found'}, {status: 404});
	}
	try {
		const body = residentId
			? await getResidentRecreation(userId, residentId)
			: overview !== null
				? await getActivityOverview(userId, overview)
				: tonight !== null
					? {activities: await getActivitiesToConfirmTonight(userId, tonight)}
					: await getActivityCalendar(userId, searchParams.get('calendar') ?? '');
		return NextResponse.json(body, {headers: NO_STORE});
	} catch (error) {
		return activityErrorResponse(error, 'Error fetching home activities:');
	}
}

export async function POST(request: Request) {
	const {userId} = await auth();
	if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});

	const body = await readJsonObject(request);
	if (!body) return NextResponse.json({error: 'Invalid JSON'}, {status: 400});

	try {
		const created = await createHomeActivity(userId, body);
		return NextResponse.json(created, {status: 201, headers: NO_STORE});
	} catch (error) {
		return activityErrorResponse(error, 'Error creating home activity:');
	}
}
