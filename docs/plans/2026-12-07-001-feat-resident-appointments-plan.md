---
title: "feat: Resident appointments on the calendar"
type: feat
date: 2026-12-07
status: decisions locked 2026-12-07, ready to build
---

# feat: Resident appointments on the calendar

## Summary

Replace the paper appointment calendar. Every upcoming appointment for a resident is entered in the app with its **date, time, place, address and purpose**. It shows on the home's calendar, and it stays on the resident's record as part of a **year-long appointment history** that can be printed for an inspector.

An appointment that does not happen as planned is never erased. It is marked **Rescheduled**, **Postponed**, **Cancelled** or **Missed**, with a reason, and a rescheduled appointment links to its new date, so the history shows the whole story.

## Why a separate record, not just a task

The tasks hub already has an "Appointment / booking" kind, and the shift-screen calendar (`TaskCalendar`, `lib/task-calendar.ts`) is built on tasks. Appointments should **not** simply be tasks, because they behave differently:

| | Task | Appointment |
|---|---|---|
| What it is | Work someone must do | Something that happens to a resident |
| Ends as | Done / Cancelled | Attended / Rescheduled / Postponed / Cancelled / Missed |
| Past its date | Overdue banner, nags until done | Needs an **outcome** recorded |
| Needs | Title, due date | Place, address, purpose, time |
| Looked back on | Rarely | The yearly history per resident is the point |
| Moves to another date | Edit the date | Keep the old one, link to the new one |

So: a new `resident_appointments` table, shown **on the same calendar** as tasks. The two meet in one place: "Book a follow-up" or "Find a new date" can create an ordinary task that links to the appointment.

## Locked decisions (2026-12-07)

1. **All staff can enter appointments**, not only supervisors.
2. **Type stays**, as a fixed list with Other last (list below). Primary care is named so that it covers the annual preventive health visit.
3. **Postponed = moving, no new date yet.** Rescheduled = moving to a known date. This matches how staff use the words.
4. **Record the escort and transport**: which staff member takes the resident and how they get there.
5. **"Outcome needed" is a quiet feed item.** No banner.
6. **No back-filling** of past appointments from the paper calendar. Can be added later if needed.
7. **Every staff member at the home sees every appointment.** No supervisors-only appointments.
8. **After "Attended", a short note is enough.** The paper after-visit summary stays on file.

## Design

### What is recorded (R1)

Required:
- Resident (the home comes from the resident)
- Date: today or later. There is no back-filling (decision 6).
- Time (`HH:MM`)
- Type (list below)
- Place name (e.g. "Dr Patel – Riverside Family Clinic")
- Address
- Purpose (free text, e.g. "Annual physical", "Toenail trim", "Cleaning")
- Escort: the staff member taking the resident, picked from the home's staff. Nullable until it is known, because it is often decided closer to the day. It shows as "Escort not set" on the calendar.
- Transport: Home vehicle / Family or guardian / Medical transport (NEMT) / Public transport / Other. Also nullable until known.

Optional:
- Phone number of the place
- Notes

**Appointment types** are a fixed list with Other last. A type is only a label, using the same pattern as `TASK_KINDS`, so adding one is a code change with no migration:

| Key | Label |
|---|---|
| `primary_care` | Primary care / Annual preventive health visit |
| `dental` | Dental |
| `vision` | Vision (eye doctor / optometry) |
| `podiatry` | Podiatry (foot care) |
| `specialist` | Specialist (cardiology, neurology, etc.) |
| `mental_health` | Mental health / Behavioural |
| `therapy` | Therapy (physical, occupational, speech) |
| `lab_imaging` | Lab work / Imaging |
| `other` | Other |

The type is what lets the yearly report answer "did she have her annual preventive visit, dental and podiatry this year?" at a glance. The purpose carries the detail.

Recorded automatically: who entered it and when (name snapshot, as everywhere else).

### Statuses (R2)

```
                 ┌─────────► Attended   (outcome note optional, follow-up optional)
                 │
  Scheduled ─────┼─────────► Rescheduled ──► links to a NEW Scheduled appointment
                 │
                 ├─────────► Postponed  ──► no new date yet; creates a task "Find a new date"
                 │
                 ├─────────► Cancelled  (not happening at all)
                 │
                 └─────────► Missed     (it was on, the resident did not go)
```

- Every change away from **Scheduled** records: who, when, a **reason** (required), and **who called it off**: Provider / Home / Resident / Family or guardian / Other.
- **Rescheduled** asks for the new date and time in the same form and creates the new appointment, copying place, address and purpose. The old one shows "Rescheduled to 14 Jan" and the new one "Rescheduled from 3 Jan".
- **Postponed** is the "we know it's moving but have no date" case. When a date is found, the postponed appointment is rescheduled from there and becomes part of the same chain.
- Rows are never deleted. Mistakes are fixed by editing, while still Scheduled, or by a supervisor/admin correction afterwards.

### After the date passes (R3)

An appointment still **Scheduled** the day after its date shows **"Outcome needed"**, in the feed for the home and on the calendar, until someone marks it Attended / Missed / etc. This is how the yearly record stays complete. It is a **quiet feed item, not a banner** (decision 5), and it follows the tasks rule of day-level reminders, with no hourly ones.

"Attended" takes an optional short note (decision 8). There are no structured outcome fields.

### Where it shows up (R4)

1. **Home calendar (shift screen).** Appointments appear alongside tasks, in a different colour/icon. Clicking a day lists both. Upcoming appointments for **tomorrow** appear in the feed so the shift can prepare (transport, paperwork).
2. **Resident profile → Appointments tab.** A year view: upcoming at the top, then past appointments by month with their outcome badge. Filter by year and status.
3. **Printable yearly report.** "Appointments for <resident>, 2026": date, time, place, address, purpose, outcome, reason. Same print approach as the care-log report (refuse-don't-truncate rule applies).

### Who can do what (R5)

- **See:** every staff member, supervisor and admin at the resident's home sees all of its appointments (decision 7).
- **Create / edit while Scheduled:** staff, supervisors, admins at the resident's home (decision 1).
- **Record an outcome** (Attended, Missed, Rescheduled, Postponed, Cancelled): same people.
- **Correct a past outcome:** supervisors of the home and admins only.
- Inactive residents: appointments are kept and stop raising "outcome needed" / tomorrow alerts (same as tasks, R8 of the tasks hub).

### Data model (sketch)

```
resident_appointments
  id, resident_id → residents, location (copied from resident, for scoping)
  appointment_date (date), appointment_time (HH:MM)
  type (varchar, no CHECK — list lives in code), purpose (text)
  place_name, address, phone (nullable)
  escort_staff_id / escort_name_snapshot (nullable until known)
  transport (varchar, nullable, list lives in code), notes (nullable)
  status  CHECK in (scheduled, attended, rescheduled, postponed, cancelled, missed)
  status_reason, called_off_by (provider|home|resident|family|other)
  status_changed_at / _by / _by_name_snapshot
  outcome_note (nullable)
  rescheduled_from_id → resident_appointments (nullable)
  follow_up_task_id → tasks (nullable)
  created_at / _by / _by_name_snapshot, updated_at / _by
  index (location, appointment_date), index (resident_id, appointment_date)
```

Pure rules go in `lib/appointments.ts` (allowed transitions, "outcome needed", visibility), unit-tested, following `lib/tasks.ts`. The calendar helper `summarizeTaskDays` grows into a summary over both tasks and appointments.

Migration would be the next free number (currently `0030` after `0026_add_tasks` and the 0027–0029 already taken). Applied by hand, per the migration-bookkeeping note.

### Phases

1. **Record + statuses**: table, rules, API, create/edit/outcome forms, list on the resident profile.
2. **Calendar**: appointments on the shift-screen calendar beside tasks; "tomorrow" + "outcome needed" feed items.
3. **History + print**: year view, filters (year, type, status), printable yearly report.

Back-filling from the paper calendar is out of scope (decision 6).

## Still open (small, can be settled while building)

- Should the "tomorrow" feed item also flag **"Escort not set"** / **"Transport not set"** so the shift sorts it before the day? (Leaning yes.)

## Original open questions (answered above)

1. **Who can enter appointments?** Proposed: all staff at the home, with supervisors/admins correcting after the fact. Or only supervisors?
2. **Appointment types:** is the list in "What is recorded" right for your homes, or do you want no type at all?
3. **Postponed vs Rescheduled:** does the split (Postponed = no new date yet) match how staff use the words?
4. **Escort / transport:** do you want to record which staff member takes the resident, and whether it's the home's van, family, or medical transport?
5. **"Outcome needed" loudness:** a feed item (quiet), or the non-dismissible banner like overdue tasks?
6. **Back-filling:** should staff be able to enter past appointments from the paper calendar (e.g. from 1 Jan 2026), and how far back?
7. **Visibility:** can every staff member at the home see every resident's appointments, or is anything (e.g. mental health) supervisors-only?
8. **Outcome detail:** after "Attended", is a short note enough, or do you want structured fields (new prescriptions, next appointment needed Y/N, doctor's orders uploaded)?
