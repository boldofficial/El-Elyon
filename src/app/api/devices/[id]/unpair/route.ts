// POST /api/devices/[id]/unpair - stop a device being recognised as paired.
//
// Works from any browser (e.g. an admin's laptop, for a lost tablet). The
// device's cookie stops matching on its next request. If the admin is
// unpairing the very browser they're using, its cookie is cleared too.

import {NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {unpairDevice} from '@/db/mutations/devices';
import {AccessDeniedError, logAudit, requireAdminOrPrivilege} from '@/lib/db-helpers';
import {clearDeviceCookie, getPairedDevice} from '@/lib/device-session';

export async function POST(
	_request: Request,
	{params}: {params: Promise<{id: string}>}
) {
	const {userId} = await auth();
	if (!userId) {
		return NextResponse.json({error: 'Unauthorized'}, {status: 401});
	}

	try {
		await requireAdminOrPrivilege(userId, 'manage_devices');
	} catch (error) {
		if (error instanceof AccessDeniedError) {
			return NextResponse.json({error: 'Forbidden'}, {status: 403});
		}
		throw error;
	}

	const {id} = await params;
	const thisDevice = await getPairedDevice();
	const device = await unpairDevice(id);

	if (!device) {
		return NextResponse.json({error: 'Device not found'}, {status: 404});
	}

	if (thisDevice?.id === device.id) {
		await clearDeviceCookie();
	}

	await logAudit({
		clerkUserId: userId,
		event: 'DEVICE_UNPAIRED',
		details: `Unpaired device "${device.deviceName}" (row ${device.id})`,
		deviceId: device.deviceId,
		location: device.location,
	});

	return NextResponse.json({ok: true});
}
