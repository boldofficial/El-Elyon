// src/app/api/care/dashboard-notifications/route.ts
//
// Aggregate feed for the dashboard notification area shown under the Clock In
// button. Returns the items the current user needs to see at a glance:
//   - pendingIspAcks: active ISP files (at their locations) not yet acknowledged
//   - unreadMemos:    memos targeted at them that they haven't read
//   - complianceReminders: ISP/fire-evac/smoke/fire-drill deadlines
//   - carbLogReminders: residents at their locations with an open or missed
//                       main meal on today's carb log (non-blocking)
//   - glucoseReminders: blood sugar checks due or missed today, rechecks still
//                       owed, and (supervisors/admins) out-of-range readings
//                       not yet reviewed
//   - overdueTasks:   open tasks past their due date that this user owns or
//                     oversees (drives the non-dismissible home-page banner)
//   - tasksDueToday:  open tasks due today that this user can act on
//   - appointmentsComingUp:       resident appointments today or tomorrow
//   - appointmentsNeedingOutcome: appointments whose day passed, no outcome yet
//   - activitiesToConfirmTonight: today's planned activities, asked from 5 PM
//   - askTonightInMs:             how long until they start being asked about
//   - homesWithoutActivity:       homes with no recreation activity this week
//                                 (from Thursday)
//   - activitiesNeedingAnswer:    planned activities whose day passed

import {auth} from '@clerk/nextjs/server';
import {NextResponse} from 'next/server';
import {getPendingISPFileAcknowledgments} from '@/db/queries/isp';
import {getMemos} from '@/db/queries/memos';
import {getComplianceRemindersForUser} from '@/db/queries/compliance';
import {getCarbLogRemindersForUser} from '@/db/queries/carb-logs';
import {getGlucoseRemindersForUser} from '@/db/queries/blood-glucose-logs';
import {getTaskAlertsForUser, type TaskAlerts} from '@/db/queries/tasks';
import {
	getAppointmentAlertsForUser,
	type AppointmentAlerts,
} from '@/db/queries/appointments';
import {getActivityAlertsForUser, type ActivityAlerts} from '@/db/queries/home-activities';

// Tasks are the newest part of the feed. If reading them fails (most likely
// the `tasks` table has not been migrated in this environment yet), log it
// loudly and still serve ISP acknowledgments, memos and care reminders rather
// than taking the whole dashboard down.
async function taskAlertsOrEmpty(userId: string): Promise<TaskAlerts> {
	try {
		return await getTaskAlertsForUser(userId);
	} catch (error) {
		console.error(
			'Error loading task alerts for dashboard:',
			error instanceof Error ? error.message : error
		);
		return {overdueTasks: [], tasksDueToday: []};
	}
}

// Same reasoning for appointments.
async function appointmentAlertsOrEmpty(userId: string): Promise<AppointmentAlerts> {
	try {
		return await getAppointmentAlertsForUser(userId);
	} catch (error) {
		console.error(
			'Error loading appointment alerts for dashboard:',
			error instanceof Error ? error.message : error
		);
		return {appointmentsComingUp: [], appointmentsNeedingOutcome: []};
	}
}

// And for the weekly recreation activities.
async function activityAlertsOrEmpty(userId: string): Promise<ActivityAlerts> {
	try {
		return await getActivityAlertsForUser(userId);
	} catch (error) {
		console.error(
			'Error loading activity alerts for dashboard:',
			error instanceof Error ? error.message : error
		);
		return {
			activitiesToConfirmTonight: [],
			askTonightInMs: null,
			homesWithoutActivity: [],
			activitiesNeedingAnswer: [],
		};
	}
}

export async function GET() {
	try {
		const {userId} = await auth();
		if (!userId) {
			return NextResponse.json({error: 'Unauthorized'}, {status: 401});
		}

		const [
			pendingIspAcks,
			memoRows,
			complianceReminders,
			carbLogReminders,
			glucoseReminders,
			taskAlerts,
			appointmentAlerts,
			activityAlerts,
		] = await Promise.all([
			getPendingISPFileAcknowledgments(userId),
			getMemos({clerkUserId: userId, unreadOnly: true, limit: 20}),
			getComplianceRemindersForUser(userId),
			getCarbLogRemindersForUser(userId),
			getGlucoseRemindersForUser(userId),
			taskAlertsOrEmpty(userId),
			appointmentAlertsOrEmpty(userId),
			activityAlertsOrEmpty(userId),
		]);

		const unreadMemos = memoRows.map((r) => r.memo);

		return NextResponse.json({
			pendingIspAcks,
			unreadMemos,
			complianceReminders,
			carbLogReminders,
			glucoseReminders,
			overdueTasks: taskAlerts.overdueTasks,
			tasksDueToday: taskAlerts.tasksDueToday,
			...appointmentAlerts,
			...activityAlerts,
		});
	} catch (error: any) {
		console.error('Error building dashboard notifications:', error);
		return NextResponse.json({error: error.message}, {status: 500});
	}
}
