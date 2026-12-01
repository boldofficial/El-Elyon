// "Paired devices only" for staff and supervisors: the pure rules.
//
// The proxy (src/proxy.ts) applies these to every signed-in request once
// ENFORCE_DEVICE_COOKIE=true. The database side lives in lib/device-gate.ts.
//
// Plan: docs/plans/2026-11-23-001-feat-code-login-plan.md (section 5)
//
// No imports on purpose: the proxy and unit tests both load this.

/** Name of the httpOnly paired-device cookie (see lib/device-session.ts). */
export const DEVICE_COOKIE = 'ee_device';

/** Where a signed-in person on an unpaired device is sent. */
export const DEVICE_NOT_PAIRED_PATH = '/device-not-paired';

/**
 * Whether the server turns away staff and supervisors who aren't on a paired
 * device. Off unless ENFORCE_DEVICE_COOKIE is exactly "true" (any case):
 * switching it on before every facility device is paired locks staff out.
 */
export function isDeviceEnforcementOn(
	env: Record<string, string | undefined> = process.env
): boolean {
	return env.ENFORCE_DEVICE_COOKIE?.trim().toLowerCase() === 'true';
}

export type DeviceGateDecision = 'allow' | 'block';

/**
 * A signed-in request gets through if it comes from an active paired device
 * (whoever is signed in) or the person is an admin (admins work from any
 * device, decision 4). Everyone else, including people with no role row yet,
 * is blocked.
 */
export function decideDeviceGate(input: {
	onPairedDevice: boolean;
	role: string | null;
}): DeviceGateDecision {
	if (input.onPairedDevice) return 'allow';
	if (input.role?.trim().toLowerCase() === 'admin') return 'allow';
	return 'block';
}
