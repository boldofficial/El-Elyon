// "Paired devices only": the database side of the proxy's device check.
//
// Called from src/proxy.ts on every signed-in request once
// ENFORCE_DEVICE_COOKIE=true, so the two lookups (is this an active paired
// device? is this person an admin?) are cached in memory for a few seconds.
// The cost: unpairing or deactivating a device, or changing someone's role,
// takes up to GATE_CACHE_MS to reach requests already in flight on a warm
// server.
//
// Plan: docs/plans/2026-11-23-001-feat-code-login-plan.md (section 5)

import {getActiveDeviceBySecretHash} from '@/db/queries/devices';
import {getRoleByClerkId} from '@/db/queries/roles';
import {decideDeviceGate, type DeviceGateDecision} from '@/lib/device-enforcement';
import {hashDeviceSecret} from '@/lib/login-code';

const GATE_CACHE_MS = 15_000;
const GATE_CACHE_MAX_ENTRIES = 2_000;

const gateCache = new Map<string, {value: unknown; expiresAt: number}>();

async function remember<T>(key: string, load: () => Promise<T>): Promise<T> {
	const now = Date.now();
	const hit = gateCache.get(key);
	if (hit && hit.expiresAt > now) return hit.value as T;

	const value = await load();
	// Crude bound: a few dozen staff and devices never get near it, and a
	// flood of junk cookies can't grow it without limit.
	if (gateCache.size >= GATE_CACHE_MAX_ENTRIES) gateCache.clear();
	gateCache.set(key, {value, expiresAt: now + GATE_CACHE_MS});
	return value;
}

/**
 * Should this signed-in request get through? `deviceSecret` is the raw
 * `ee_device` cookie value, or null when the browser sent none.
 *
 * Checks the device first: on a paired tablet that's the only lookup. The
 * role is fetched only for requests from unpaired browsers (admins on their
 * laptops, or someone being turned away).
 */
export async function checkDeviceGate(
	clerkUserId: string,
	deviceSecret: string | null
): Promise<DeviceGateDecision> {
	let onPairedDevice = false;
	if (deviceSecret) {
		const secretHash = hashDeviceSecret(deviceSecret);
		onPairedDevice = await remember(`device:${secretHash}`, async () =>
			Boolean(await getActiveDeviceBySecretHash(secretHash))
		);
	}
	if (onPairedDevice) return decideDeviceGate({onPairedDevice, role: null});

	const role = await remember(
		`role:${clerkUserId}`,
		async () => (await getRoleByClerkId(clerkUserId))?.role ?? null
	);
	return decideDeviceGate({onPairedDevice, role});
}
