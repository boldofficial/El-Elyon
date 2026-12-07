// src/app/api/care/appointments/[id]/outcome/route.ts
//
//   POST {status: 'attended', note?}
//   POST {status: 'cancelled' | 'missed', reason, calledOffBy}
//   POST {status: 'rescheduled', reason, calledOffBy, newDate, newTime}
//   POST {status: 'postponed', reason, calledOffBy, followUpDate}
//   -> the appointment with its new status

import {NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {recordAppointmentOutcome} from '@/db/mutations/appointments';
import {NO_STORE, appointmentErrorResponse, readJsonObject} from '../../_shared';

export async function POST(request: Request, {params}: {params: Promise<{id: string}>}) {
	const {userId} = await auth();
	if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});

	const body = await readJsonObject(request);
	if (!body) return NextResponse.json({error: 'Invalid JSON'}, {status: 400});

	try {
		const {id} = await params;
		return NextResponse.json(await recordAppointmentOutcome(userId, id, body), {
			headers: NO_STORE,
		});
	} catch (error) {
		return appointmentErrorResponse(error, 'Error recording appointment outcome:');
	}
}
