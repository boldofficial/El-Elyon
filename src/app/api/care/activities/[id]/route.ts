// src/app/api/care/activities/[id]/route.ts
//
//   PATCH {action: 'edit' | 'done' | 'not_done' | 'void', ...}
//     edit, done:     activityDate, type, typeOther?, place, note?, tookPart?
//     not_done, void: reason?

import {NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {changeHomeActivity} from '@/db/mutations/home-activities';
import {NO_STORE, UUID_RE, activityErrorResponse, readJsonObject} from '../_shared';

export async function PATCH(request: Request, {params}: {params: Promise<{id: string}>}) {
	const {userId} = await auth();
	if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});

	const {id} = await params;
	if (!UUID_RE.test(id)) return NextResponse.json({error: 'Not found'}, {status: 404});
	const body = await readJsonObject(request);
	if (!body) return NextResponse.json({error: 'Invalid JSON'}, {status: 400});

	try {
		return NextResponse.json(await changeHomeActivity(userId, id, body), {headers: NO_STORE});
	} catch (error) {
		return activityErrorResponse(error, 'Error updating home activity:');
	}
}
