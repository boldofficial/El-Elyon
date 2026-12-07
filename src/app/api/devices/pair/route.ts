// POST /api/devices/pair - pair THIS browser as a facility device.
//
// Called by an admin (or a user with the manage_devices privilege, the same
// rule as registering a device) who is signed in on the device itself. Sets
// the httpOnly `ee_device` cookie that code sign-in requires.
//
// Plan: docs/plans/2026-11-23-001-feat-code-login-plan.md (section 1)

import {randomBytes} from 'node:crypto';
import {NextResponse} from 'next/server';
import {auth} from '@clerk/nextjs/server';
import {eq} from 'drizzle-orm';
import {db} from '@/db/index';
import {locations} from '@/db/schema';
import {pairDevice} from '@/db/mutations/devices';
import {AccessDeniedError, logAudit, requireAdminOrPrivilege} from '@/lib/db-helpers';
import {getPairedDevice, setDeviceCookie} from '@/lib/device-session';
import {generateDeviceSecret, hashDeviceSecret} from '@/lib/login-code';

// Device IDs come from lib/device.ts ("device_" + 16 hex chars). Anything
// else is ignored and a fresh ID is made instead.
const DEVICE_ID_PATTERN = /^device_[0-9a-f]{16}$/;

export async function POST(request: Request) {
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

	let body: {
		deviceId?: unknown;
		deviceName?: unknown;
		location?: unknown;
	};
	try {
		body = await request.json();
	} catch {
		return NextResponse.json({error: 'Invalid request body'}, {status: 400});
	}

	const deviceName = typeof body.deviceName === 'string' ? body.deviceName.trim() : '';
	const location = typeof body.location === 'string' ? body.location.trim() : '';

	if (!deviceName || deviceName.length > 255) {
		return NextResponse.json({error: 'Give the device a name'}, {status: 400});
	}

	try {
		return await pairThisDevice(userId, body.deviceId, deviceName, location);
	} catch (error) {
		console.error('Error pairing device:', error);
		return NextResponse.json(
			{error: 'Could not pair this device. Check the server log for details.'},
			{status: 500}
		);
	}
}

async function pairThisDevice(
	userId: string,
	rawDeviceId: unknown,
	deviceName: string,
	location: string
) {
	const knownLocation = location
		? await db.query.locations.findFirst({where: eq(locations.name, location)})
		: undefined;
	if (!knownLocation) {
		return NextResponse.json({error: 'Choose a valid location'}, {status: 400});
	}

	const deviceId =
		typeof rawDeviceId === 'string' && DEVICE_ID_PATTERN.test(rawDeviceId)
			? rawDeviceId
			: `device_${randomBytes(8).toString('hex')}`;

	const previous = await getPairedDevice();
	const secret = generateDeviceSecret();

	const device = await pairDevice({
		deviceId,
		deviceName,
		location: knownLocation.name,
		// Every facility device is a home's shared laptop (decided 2026-12-07);
		// there is no type to choose.
		deviceType: 'laptop',
		secretHash: hashDeviceSecret(secret),
		pairedBy: userId,
		previousRowId: previous?.id ?? null,
	});

	await setDeviceCookie(secret);

	await logAudit({
		clerkUserId: userId,
		event: 'DEVICE_PAIRED',
		details: `Paired device "${device.deviceName}" (row ${device.id}) at ${device.location}`,
		deviceId: device.deviceId,
		location: device.location,
	});

	return NextResponse.json({
		id: device.id,
		deviceId: device.deviceId,
		deviceName: device.deviceName,
		location: device.location,
		deviceType: device.deviceType,
		pairedAt: device.pairedAt,
	});
}
