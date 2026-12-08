// src/app/api/care/appointments/route.ts
//
// Resident appointments (replaces the paper appointment calendar).
//   GET  ?residentId=<id>   -> {today, residentName, location, residentActive, upcoming, past}
//   GET  ?optionsFor=<id>   -> {escorts}  (staff at that resident's home)
//   GET  ?calendar=YYYY-MM  -> {today, appointments}  (scheduled, caller's homes)
//   POST {residentId, appointmentDate, appointmentTime, type, purpose,
//         placeName, address, phone?, escortStaffId?, transport?, notes?}
//
// Location scope is enforced in db/queries/appointments.ts, not here.

import {NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {
	getAppointmentCalendar,
	getAppointmentFormOptions,
	getAppointmentsForResident,
} from '@/db/queries/appointments';
import {createAppointment} from '@/db/mutations/appointments';
import {NO_STORE, appointmentErrorResponse, readJsonObject} from './_shared';

export async function GET(request: Request) {
	const {userId} = await auth();
	if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});

	const {searchParams} = new URL(request.url);
	const optionsFor = searchParams.get('optionsFor');
	const residentId = searchParams.get('residentId');
	const calendar = searchParams.get('calendar');

	try {
		if (calendar) {
			return NextResponse.json(await getAppointmentCalendar(userId, calendar), {
				headers: NO_STORE,
			});
		}
		if (optionsFor) {
			return NextResponse.json(await getAppointmentFormOptions(userId, optionsFor), {
				headers: NO_STORE,
			});
		}
		if (!residentId) {
			return NextResponse.json({error: 'residentId is required'}, {status: 400});
		}
		return NextResponse.json(await getAppointmentsForResident(userId, residentId), {
			headers: NO_STORE,
		});
	} catch (error) {
		return appointmentErrorResponse(error, 'Error fetching appointments:');
	}
}

export async function POST(request: Request) {
	const {userId} = await auth();
	if (!userId) return NextResponse.json({error: 'Unauthorized'}, {status: 401});

	const body = await readJsonObject(request);
	if (!body) return NextResponse.json({error: 'Invalid JSON'}, {status: 400});

	try {
		const created = await createAppointment(userId, body);
		return NextResponse.json(created, {status: 201, headers: NO_STORE});
	} catch (error) {
		return appointmentErrorResponse(error, 'Error creating appointment:');
	}
}
