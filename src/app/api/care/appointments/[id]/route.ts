// src/app/api/care/appointments/[id]/route.ts
//
//   PATCH {any appointment detail}  -> the updated appointment (while scheduled)

import {NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {updateAppointment} from '@/db/mutations/appointments';
import {NO_STORE, appointmentErrorResponse, readJsonObject} from '../_shared';

export async function PATCH(request: Request, {params}: {params: Promise<{id: string}>}) {
	const {userId} = await auth();
	if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});

	const body = await readJsonObject(request);
	if (!body) return NextResponse.json({error: 'Invalid JSON'}, {status: 400});

	try {
		const {id} = await params;
		return NextResponse.json(await updateAppointment(userId, id, body), {headers: NO_STORE});
	} catch (error) {
		return appointmentErrorResponse(error, 'Error updating appointment:');
	}
}
