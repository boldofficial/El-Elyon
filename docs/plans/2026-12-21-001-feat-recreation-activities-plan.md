---
title: "feat: Weekly recreation activities for each home"
type: feat
date: 2026-12-21
status: phases 1 and 2 built 2026-12-21, not released
---

# feat: Weekly recreation activities for each home

## Summary

Every home should do at least one recreational activity a week: bowling, a movie, the zoo, a park, a game night. Staff record what they did, where, and who went, in under a minute. Activities show on the same calendar as appointments and tasks, and supervisors and admins can see which homes have met each week.

The goal is **one completed activity per home per week, Sunday to Saturday**. It is not tied to a fixed day. Planning ahead is optional, and a plan alone does not meet the goal.

## Decisions

**Confirmed**

1. Every home does at least one activity a week.
2. It appears on the existing calendar.
3. The form is quick, with very few required fields.
4. **Staff record which residents took part** (2026-12-21).

**Defaults, accepted with "Build phase 1" (2026-12-21)**

5. At-home activities count (game night, crafts), not only outings.
6. Any staff member at the home can plan or log an activity.
7. A missed week stays marked as missed, with an optional reason. No red banner, and nothing is blocked.
8. Staff can log an activity up to 14 days late, the same limit as care logs.
9. No photos, costs or emails in the first version.

## What staff do

**Log activity** (button on the calendar card):

| Field | Required | Behaviour |
|---|---|---|
| What | Yes | Tap one from the list below |
| Where | Yes | Short text. Filled with "At home" for at-home activities |
| Date | Yes | Already set to today. Can go back 14 days |
| Who went | At least one | Every active resident is ticked. Untick anyone who did not go |
| Note | No | Free text |

Activity list, kept in code with Other last, so adding one needs no migration: Bowling, Movies, Zoo or museum, Park or walk, Eating out, Shopping, Community or church event, Games or crafts at home, Other. Choosing Other asks for a few words saying what it was.

**Plan activity** is the same form with a future date and no "Who went". On the day, staff open it and tap **Done**, which asks who went, or **Didn't happen**, with an optional reason.

Staff who work at more than one home choose the home first. If two homes go out together, each home logs its own.

## What everyone sees

**Calendar (shift screen).** A green badge marks days with an activity, beside the indigo appointment badge. Tapping the day lists it. A line above the calendar gives the week's position:

- "This week's activity: not done yet"
- "This week's activity: movies planned for Friday"
- "This week's activity: done (bowling, Tuesday)"

**Reminders.** These are quiet items under "Due today", never a banner:

- From Thursday, if nothing is done or planned for the rest of the week: "No activity logged this week".
- When a planned day has passed with no answer: "Did this happen?"

**Activities page** (care portal and admin menu). It shows one row per home and one column per week, marked Done, Planned, Not yet or Missed. Selecting a week opens its activities. Admins see all homes; supervisors and staff see their own. A missed week can be given a reason: illness, weather, staffing, residents declined, or other.

**Resident record.** An Activities section lists what that resident took part in, and when they did not. It has to be added to both resident screens (`ResidentCase` and `CarePortalResidentDetails`), because on-shift staff and admins use different ones.

**Print.** A monthly record per home with date, activity, place, who went, who did not, and any missed week with its reason.

## Rules

- A week is met when the home has at least one **done** activity dated in it. It stays met even if some residents did not go.
- The current week is never "Missed". It becomes missed on the following Sunday, and turns to Done if staff log it late.
- Weeks before the feature goes live are not counted. Neither are weeks before a home was added, or homes with no active residents.
- The server works out today's date from the organization's time zone (`operationalToday`), not from the device.
- "Did not go" is stored as well as "went". That way the history can tell a resident who stayed back from one who had not moved in yet.
- Staff at the home can correct an entry for 14 days. After that, only the home's supervisors and admins can.
- Nothing is deleted. A supervisor or admin marks a wrong entry "Entered by mistake", and it stops counting.
- Inactive residents are not offered on the form. Their past activities stay on their record.

## Why it needs its own record

| | Task | Appointment | Recreation activity |
|---|---|---|---|
| Belongs to | A home or a person | One resident | A home, with several residents |
| Required details | Title, due date | Time, address, purpose | What, where, who went |
| If it doesn't happen | Red overdue banner | Outcome and reason required | Another activity can meet the week |

The tasks hub is also one-off only by design, so it has no weekly goal to build on. The care log's "Social Activity" tick stays as it is: it covers one resident's shift, not the home's week.

## Data model

```
home_activities
  id, location
  activity_date (date), type (varchar, list in code), type_other (nullable)
  place, note (nullable)
  status  CHECK in (planned, done, not_done, void)
  status_reason (nullable)
  status_changed_at / _by / _by_name_snapshot
  created_at / _by / _by_name_snapshot, updated_at / _by
  index (location, activity_date)

home_activity_residents
  activity_id -> home_activities, resident_id -> residents
  resident_name_snapshot, took_part (boolean)
  primary key (activity_id, resident_id), index (resident_id)

home_activity_week_notes            (phase 2, in the same migration: 0034)
  location, week_start (date, a Sunday), reason, note (nullable)
  created_at / _by / _by_name_snapshot
  unique (location, week_start)
```

Migration `0034_add_home_activities` adds the first two tables and changes nothing else. It is applied to production by hand, and only with explicit approval.

## Build notes

- Branch from `deployment` in a new worktree. The main checkout is on an old branch.
- Pure rules go in `lib/home-activities.ts` with unit tests: week boundaries, week status, reminder timing, who may edit, validation. Follow `lib/appointments.ts`.
- Reuse `buildMonthWeeks` in `lib/task-calendar.ts`, which already lays weeks out Sunday to Saturday, and `LATE_ENTRY_MAX_DAYS` in `lib/care-log-policy.ts`.
- Saving an activity and its residents must succeed or fail together. The database driver has no interactive transactions, so use one SQL statement, as appointments do for rescheduling.
- Check on the server that every resident sent belongs to that home.
- The dashboard feed must still load if the activity query fails, as it does for tasks and appointments.

## Phases

1. **Log and see.** Tables, rules, API, the log and plan forms, calendar badge, week line and reminders. Staff can start using it after this phase.
2. **Oversight and records.** Activities page, missed-week reasons, resident history and monthly print.

## How we will know it works

- Logging a normal outing takes four taps or fewer plus typing the place.
- Unit tests cover the Saturday/Sunday boundary, year end, late logging that turns a missed week to done, and a planned activity not meeting the goal.
- A staff member cannot see or log activities for a home they do not work at.
- Both phases are clicked through in the app by a signed-in user before merging.

## Settled while building phase 2

- The page is called **Recreation**, because residents already have an "Activity Log" and a "Recent Activity" tab.
- **When counting starts.** Weeks from before the feature was in use are "Not counted", never "Missed". Counting starts Sunday, January 3, 2027 (decided 2026-12-23: tracking begins in January, and the 1st is a Friday), or the day a home is added if that is later. Before then there are no missed weeks and no weekly reminder.
- A home where nobody lives now is not expected to do anything, but still shows in months it has records for.
- **Missed-week reasons:** illness, weather, staffing, residents declined, other (needs a note). Staff can give one for 14 days after the week ends; supervisors and admins any time. If a late activity then meets the week, the reason is no longer shown.
- A resident's history leaves out the activity's note, which may name other residents.
- The monthly print shows whole weeks, including days borrowed from the month before or after.
