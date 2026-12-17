import {auth} from '@clerk/nextjs/server';
import {and, eq, isNull} from 'drizzle-orm';
import {db} from '@/db/index';
import {employees, roles, shifts} from '@/db/schema';
import {getOperationalTimeZone} from '@/db/queries/care';
import {getUserRoleDoc, logAudit} from '@/lib/db-helpers';
import {createOpenShiftHandlers} from './handler';

export const {GET, POST} = createOpenShiftHandlers({
	getUserId: async () => (await auth()).userId,
	getRole: getUserRoleDoc,
	listOpenShifts: async () => {
		const rows = await db
			.select({
				id: shifts.id,
				clerkUserId: shifts.clerkUserId,
				staffName: employees.name,
				staffRole: roles.role,
				location: shifts.location,
				shiftSlot: shifts.shiftSlot,
				clockInTime: shifts.clockInTime,
			})
			.from(shifts)
			.leftJoin(employees, eq(employees.clerkUserId, shifts.clerkUserId))
			.leftJoin(roles, eq(roles.clerkUserId, shifts.clerkUserId))
			.where(isNull(shifts.clockOutTime));
		return rows.map((row) => ({...row, staffName: row.staffName || 'Unknown'}));
	},
	findShift: async (id) => {
		// Not a uuid: no such shift (and keeps Postgres from throwing).
		if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
		const row = await db.query.shifts.findFirst({where: eq(shifts.id, id)});
		return row
			? {
					id: row.id,
					clerkUserId: row.clerkUserId,
					location: row.location,
					clockInTime: row.clockInTime,
					clockOutTime: row.clockOutTime,
				}
			: null;
	},
	getTimeZone: () => getOperationalTimeZone(),
	closeShift: async ({id, clockOutTime, clockedOutBy, clockedOutAt}) => {
		const updated = await db
			.update(shifts)
			.set({clockOutTime, clockedOutBy, clockedOutAt})
			.where(and(eq(shifts.id, id), isNull(shifts.clockOutTime)))
			.returning({id: shifts.id});
		return updated.length > 0;
	},
	audit: ({actorId, staffId, shiftId, location, clockInTime, clockOutTime}) =>
		logAudit({
			clerkUserId: actorId,
			event: 'shift.clocked_out_by_supervisor',
			details: `staff=${staffId},shiftId=${shiftId},clockIn=${clockInTime.toISOString()},clockOut=${clockOutTime.toISOString()}`,
			deviceId: 'system',
			location,
		}),
});
