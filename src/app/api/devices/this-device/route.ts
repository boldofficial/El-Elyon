// GET /api/devices/this-device - is the browser making this request a
// paired facility device, and if so which one?
//
// Public (no Clerk session needed): the signed-out sign-in screen uses it to
// decide whether to offer code sign-in. It reveals only the device's own
// name and location, and only to a browser that already holds its cookie.

import {NextResponse} from 'next/server';
import {getPairedDevice} from '@/lib/device-session';

export async function GET() {
	const device = await getPairedDevice();

	if (!device) {
		return NextResponse.json({paired: false});
	}

	return NextResponse.json({
		paired: true,
		id: device.id,
		deviceName: device.deviceName,
		location: device.location,
	});
}
