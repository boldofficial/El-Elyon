// Replace a staff member's Clerk password with one nobody knows, so a code on
// a paired device is their only way in (plan section 6). Clerk can't switch
// passwords off for some users only, so this is the next best thing.
//
// Existing sessions are left alone on purpose: signing everyone out at the
// cut-over would interrupt staff mid-shift. Sessions on unpaired devices are
// already turned away by the proxy's device check.
//
// Server-only.

import {clerkClient} from '@clerk/nextjs/server';
import {generateUnusablePassword} from '@/lib/login-code';

export async function scrambleClerkPassword(clerkUserId: string): Promise<void> {
	const client = await clerkClient();
	await client.users.updateUser(clerkUserId, {
		password: generateUnusablePassword(),
		// Clerk's breach and strength checks are for passwords people choose.
		skipPasswordChecks: true,
		signOutOfOtherSessions: false,
	});
}
