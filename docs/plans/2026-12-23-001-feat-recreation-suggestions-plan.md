---
title: "feat: Weekly recreation suggestions and a same-day reminder"
type: feat
date: 2026-12-23
status: approved 2026-12-23, both phases built (migration 0035 applied to production 2026-12-23; phase 2 needs none)
builds_on: 2026-12-21-001-feat-recreation-activities-plan.md (PR 75)
---

# feat: Weekly recreation suggestions and a same-day reminder

## Summary

Each week the operations manager posts two or three suggested activities. They show on the homes' calendar, marked **Suggested**. A home picks one, or does something else entirely, and logs what it did the same day.

Two rules keep this simple:

- **A suggestion never counts.** Only an activity the home did and logged meets the week, whether or not it was suggested.
- **Homes stay free to choose.** Doing something else is a normal answer, not an exception to explain.

## From the voice call

These come from a call transcript, so please correct anything that is wrong.

1. The operations manager posts suggestions every week, usually two or three.
2. They appear on the calendar as suggestions.
3. A home can choose one, or do something different.
4. Homes report every week, ideally the same day, once they are back.
5. The app reminds staff that evening. Staff can still log up to 14 days late.

## Decided

- **Each home picks its own day** (2026-12-23). Homes can go on different days of the week. The only deadline is Saturday, the end of the week. So a suggestion belongs to a week and never carries a day.
- **The operations manager's login is a supervisor** (2026-12-23). A supervisor sees only their own homes, so posting and following up need the new permission below.
- **Suggestions go to every home by default** (2026-12-23). A home can be left out of any one of them.
- **Admins and people with "Manage Recreation" can post** (2026-12-23). Other supervisors cannot, so homes get one clear list.
- **The same-day reminder appears at 5:00 PM** (2026-12-23), in the organization's time zone.

## The "Manage Recreation" permission

An admin grants it on the existing admin privileges screen. It covers recreation and nothing else.

| With the permission | At every home | At their own homes |
|---|---|---|
| Post, change or remove suggestions | Yes | Yes |
| See the Recreation page, including who went, and print it | Yes | Yes |
| Log or correct activities, give a reason for a missed week | No | Yes, as today |
| Get the Thursday and same-day reminders | No | Yes, as today |

It does not open resident records, care logs or anything else at the other homes. Assigning the operations manager to every home would also show them all the weeks, but it would open every resident's records too, and send them every home's reminders.

**Clocking in.** Supervisors must clock in before most screens open. The Recreation page should open for this permission without clocking in, so suggestions can be posted from the office.

## How it works

### Posting (operations manager)

On the **Recreation** page, a **Suggest activities** button opens a form for one week, with room for three:

| Field | Required | Notes |
|---|---|---|
| What | Yes | The same list staff use: Bowling, Movies, Zoo or museum... Other |
| Where | No | Fills in the home's form later |
| Note | No | Cost, opening hours, what to bring, or the date of a one-off event |
| Homes | Already set to all | Untick homes it does not suit |

- Suggestions can be posted for this week or later weeks, so a month can be prepared in one sitting.
- They can be changed or removed until the week ends. A home that already picked one keeps its plan as it was.

### Choosing (staff at the home)

The week card above the calendar lists **Suggested this week**. Each suggestion has two buttons:

- **Plan this** asks only for the day, from today through Saturday with none chosen in advance (and the place, if none was given), then adds it to the calendar as a normal plan.
- **We did this** opens the log form with the activity and place filled in. Staff check the date and who went, then save.

**Log activity** and **Plan ahead** stay where they are for anything else.

Suggestions show for the whole week, never on one day, so nothing on the calendar looks like a set date. A plan has a hollow green dot on the day the home chose, and a done activity a solid one. Once a home has done its activity, the suggestions fold away.

### Same-day reminder

If an activity is planned for today and nobody has confirmed it by 5 PM, the dashboard asks: **"Back from bowling? Log who went."**

Staff who clock out with that question unanswered see it once more. It warns and never blocks, the same way the water temperature check does.

**What this cannot do:**

- The app does not know about an outing nobody planned. The same-day reminder needs a plan, which is why **Plan this** takes one tap and a day. Homes with nothing done or planned still get the Thursday reminder.
- It appears inside the app only. It does not text or alert anyone's phone. The clock-out question is there to catch staff who are not looking at the screen that evening.

### Following through (operations manager)

The Recreation page already shows each home by week. It gains:

- The week's suggestions, and what each home did with them: picked one, did its own, or nothing yet.
- When it was logged: "same day" or "3 days later". This is information, not a penalty.

## Rules

- A suggestion does not change a week's status, the "weeks done" count, a resident's history or the monthly print.
- Picking a suggestion copies its details. Later edits to the suggestion do not rewrite what a home planned or did.
- The server decides who may post and which homes a suggestion reaches. A home never sees one meant for other homes only.
- Removing a suggestion hides it. The record of who posted it stays.
- Suggestions for weeks that have ended cannot be added or changed.

## Data

```
recreation_suggestions                       (new)
  id, week_start (date, a Sunday)
  type, type_other (nullable)                same list as activities
  place, note                                both nullable
  locations (jsonb)                          null means every home
  removed_at / _by (nullable)
  created_at / _by / _by_name_snapshot, updated_at / _by
  index (week_start)

home_activities
  + suggestion_id (nullable) -> recreation_suggestions
```

One migration, `0035`. It adds a column to `home_activities`, so it **must reach production before the code does**: the app reads every column it knows about, and logging would fail without it. It is applied by hand, only with explicit approval.

## Build notes

- `lib/home-activities.ts`: rules for who can post, which homes a suggestion reaches, validation, and `shouldAskTonight(activity, now)`. `needsAnswer` starts the day *after* a plan, so tonight's question is a separate rule and the two must not both show.
- `DashboardNotifications` loads once and never refreshes. A screen left open all afternoon would never show a 5 PM reminder, so it needs to reload at the cut-off and when the screen is looked at again.
- Clock-out: extend the warning in `CareShiftWorkspace` (`resolveClockOutDecision`). If both warnings apply, show them together.
- `ActivityDialog` already takes a starting form, so filling it from a suggestion needs no new form.
- `loadActivityViewer` gains a flag for the permission, used only by the overview read and the suggestion routes. `canSeeHome` stays as it is, because it also guards logging, editing and missed-week reasons.
- The overview returns every home's rows, but `homes` (which fills the log form's home list) keeps only the caller's own.
- `CarePortal` locks its menu and content until clock-in. Shift History is already an exception, so follow that.
- The new permission joins the list in `lib/admin-privileges.ts` and needs no migration.

## Phases

1. **Suggestions.** Posting, choosing, and what each home picked.
2. **Same-day reminder.** The 5 PM question, the clock-out question, and "logged same day".

Phase 1 is useful without phase 2. Phase 2 works better after it, because picking a suggestion is what creates the plan it asks about.

## Before starting

PR 75 is still open and has not been tried by a signed-in user. Test, merge and release it first, then branch this from `deployment`. It also gives homes some time with the basic version, which may change what is wanted here.

## How we will know it works

- Posting three suggestions for every home takes under two minutes.
- Going from a suggestion to a plan takes two taps when the place is already filled in.
- Tests cover: a suggestion alone never meets a week; a home outside the list does not see it; a supervisor without the permission cannot post or see other homes; one with it can do both, but cannot log or edit at another home; editing a suggestion leaves existing plans alone; the reminder shows from 5 PM and not before, and stops once answered.

## Not included

Texts or phone alerts, budgets, bookings, repeating suggestions, and homes voting or commenting on them.
