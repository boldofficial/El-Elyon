---
title: "feat: Code-based login for staff and supervisors"
type: feat
date: 2026-11-23
---

# feat: Code-based login for staff and supervisors

## Summary

Staff and supervisors stop signing in with email and password. Instead they type a short personal code on a facility device that an admin has paired. Admins keep email and password and can sign in from anywhere.

Only sign-in changes. Clock-in, clock-out, the selfie and the shift itself stay as they are. Staff still sign in, clock in, sign out, and then sign in and out many times during a shift so others can use the shared device. The shift is a database row, not a login session.

## Locked decisions

Decided 2026-09-30 and not reopened:

1. **Who uses codes:** staff and supervisors, with the code **only**. Admins keep email and password.
2. **Paired devices only.** A code typed on a device that isn't paired is refused. Nobody works remotely, so supervisors losing remote access is accepted.
3. **Code format:** 6 characters from a 31-character set (A–Z without I, L and O, plus digits 2–9). Not case-sensitive. The system generates the code; nobody picks their own.
4. **Storage:** the code is stored as a keyed hash (HMAC-SHA256 with a server secret). That lets us look a person up by code. A slow hash like bcrypt can't be searched, and there is no username to search by instead.
5. **Lockout is per device**, not per person, because the code is the only thing typed.
6. **Sign-in and clock-in stay separate.** Codes are used many times per shift. The selfie belongs to clock-in.
7. **The selfie stays an admin toggle** (`selfieEnforced`).
8. **Clerk stays the identity store.** The server checks the code, then starts a normal Clerk session. Every existing `requireAuth()` / `requireRole()` check keeps working unchanged.
9. **"Stays open" means the device stays paired**, not that a person stays signed in. Idle auto sign-out (PR #37) stays.

Decided 2026-11-30:

10. **A code only works at the employee's own homes.** The device's location must be one of the employee's `locations`. Staff who cover several homes need each one listed on their profile.
11. **Only admins generate and reset codes.** Supervisors can't, for now. It can become a delegated privilege later, the way Manage Staff Directory did.

## What the code does today (findings, 2026-11-23)

- **Two device systems exist.** The `devices` table is the live one. An admin registers a device by typing in the ID shown on the "Unauthorized Device" screen, and `/`, `/care` and `/admin` check it. The `kiosks` + `kiosk_pairing_tokens` tables and `/kiosk` are half-built and `/kiosk` still shows the Clerk form. **This plan builds on `devices` and leaves `kiosks` alone.**
- **The device ID is not a secret.** `lib/device.ts` makes it in the browser, keeps it in `localStorage` and sends it in the request body. The "Unauthorized Device" screen even prints it. Anyone who knows a registered ID can claim to be that device.
- **The device check only happens in the browser.** `/api/devices/check` tells the page whether to show the "Unauthorized Device" screen, but no API route checks the device. A staff member signed in at home can call every API directly.
- **Sign-in is Clerk's ready-made `<SignIn>` component** (`src/components/auth/SignInForm.tsx`).
- **Clock-in records `deviceId: 'web-browser'`** (`db/mutations/care.ts:364`) and never sets `shifts.kioskId`.

The first two findings mean "paired devices only" isn't real today. This feature has to fix that, or the code login would be no safer than today.

## Design

### 1. A device credential that can't be copied

Pairing creates a random 32-byte device secret on the server. It's stored only as a SHA-256 hash on the `devices` row and sent to the browser once, as a cookie:

- `ee_device` cookie: `httpOnly`, `Secure` (in production), `SameSite=Lax`, lasts 400 days (the browser maximum), path `/`. Lax rather than Strict so a staff member who opens the app from a link is still recognised; Lax still withholds the cookie from cross-site POSTs.
- Page scripts can't read it, and it can't be copied off the screen the way the device ID can.
- Unpairing a device (setting `isActive = false`, or a new "Unpair" button) kills it at once, because the hash no longer matches an active row.

**Pairing flow:** an admin signs in on the device itself, opens Devices, and clicks **Pair this device** (pick location and name) → `POST /api/devices/pair` sets the cookie. This replaces typing IDs by hand. Every existing facility device has to be paired again once, with an admin standing at it.

### 2. Storage (migration 0027)

`devices`:
- `secret_hash varchar(64)`, unique, nullable (null = registered the old way, not paired yet)
- `paired_at timestamp`, `paired_by varchar(255)`
- `failed_code_attempts integer not null default 0`, `locked_until timestamp`

New table `employee_login_codes` (one row per employee; resetting a code replaces it):
- `employee_id uuid` primary key, references `employees` (cascade delete)
- `code_hash varchar(64)` not null, unique
- `set_at timestamp`, `set_by varchar(255)`

The code lives in its own table, not on `employees`, because many API routes return whole employee rows (session, sync, webhook, onboarding, staff lists). A column there would ride along in all of them. Changed 2026-11-30 while building phase 4.

New env var: `LOGIN_CODE_PEPPER` (the HMAC key, 32+ random bytes). Without it, code login is switched off and the server logs an error. Changing it makes every code invalid, which is useful if codes ever leak.

Before running `db:migrate`, check the hand-applied migrations ([[drizzle-migration-bookkeeping]]).

### 3. Pure model: `lib/login-code.ts`

- `generateLoginCode()`: 6 characters from the 31-character set, using `crypto.randomInt` (not `Math.random`).
- `normalizeLoginCode(input)`: uppercase, remove spaces and dashes, reject anything outside the set.
- `hashLoginCode(code)`: HMAC-SHA256 with the pepper, as hex.
- `lockoutAfterFailure(attempts, now)`: returns the unlock time or null (see "Lockout rule" below).

Unit-tested like `waterTemperatureModel.test.ts`.

### 4. Code sign-in endpoint: `POST /api/auth/code-login`

Public in `src/proxy.ts`'s allowlist, because there's no Clerk session yet. It brings its own guard: the device cookie.

1. Read `ee_device`, hash it, and load the active `devices` row. If there's none → `403 "This device isn't set up for code sign-in"`.
2. If `locked_until` is in the future → `429` with the minutes left.
3. Normalize and hash the code, then find the employee via `employee_login_codes.code_hash`.
4. Refuse if: no match; the employee is marked `inactive`; there is no `clerkUserId`; the role (from the `roles` table) is `admin` (admins use email) or anything other than `staff` / `supervisor`. A malformed code also counts as a miss. Every refusal looks the same to the person typing ("Code not recognised") and adds to the device's failure count; the audit log records the real reason.
5. **Location rule (decision 10):** refuse if the device's location isn't one of the employee's `locations`.
6. On success: reset the failure count, then `clerkClient.signInTokens.createSignInToken({userId, expiresInSeconds: 60})` and return `{ticket}`.
7. Write to the audit log on both success and failure (`CODE_LOGIN_SUCCESS` / `CODE_LOGIN_FAILED`, with the device and location, never the code).

The browser then calls `signIn.create({strategy: 'ticket', ticket})` and `setActive()`. From then on it's an ordinary Clerk session.

### 5. Enforce the device on the server

**In the proxy (`src/proxy.ts`), not `lib/auth.ts`** (changed 2026-12-01: only 9 routes use `lib/auth.ts`; 176 call Clerk's `auth()` directly). For every signed-in request, page or API, except the public API allowlist and `/device-not-paired`:

- An active paired device (`ee_device` cookie) → allowed, whoever is signed in.
- Otherwise an admin (role row) → allowed from anywhere.
- Otherwise → API routes get `401 {error: 'device_not_paired'}`; pages redirect to `/device-not-paired`, which explains and offers Sign out.
- If the check itself errors: API `503`, page shells pass (they show nothing without their APIs).

Rules in `lib/device-enforcement.ts` (pure, tested), lookups in `lib/device-gate.ts`. The device is checked first, so a paired tablet costs one lookup; the role is only read for unpaired browsers. Both results are cached in memory for 15 seconds, so unpairing or deactivating a device takes up to 15 seconds to bite.

- **It ships behind `ENFORCE_DEVICE_COOKIE=true`** and stays off until every facility device has been paired again (see Rollout). Switching it on before then would lock out every staff member.
- Signed-out requests are never touched, so the sign-in screen and code sign-in keep working.

### 6. Make passwords unusable for staff and supervisors

Clerk can't turn off passwords for some users only. Once a person has a code, the server gives their Clerk account a random password nobody knows (`users.updateUser({password, skipPasswordChecks: true})`). Even before that, section 5 means a stolen password is useless away from a paired device.

The password-reset email routes were removed in 4ebc6bb (already in deployment), so there's no way to get a password back.

Built 2026-12-01:
- **Devices page → "Staff password cut-over" card** (admins only): *Preview* lists who would be touched and who is left alone with the reason; *Replace N passwords* (with confirm) then sets a random 43-character password on each (`skipPasswordChecks`), audits `PASSWORD_SCRAMBLED` / `PASSWORD_SCRAMBLE_FAILED`, and lists the result. Route: `/api/admin/login-codes/password-scramble` (GET preview, POST run). Clerk user IDs never reach the browser.
- **Who:** active staff and supervisors with an account **and a code** (`passwordScrambleSkipReason`). People without a code are skipped, since their password is still their only way in. Safe to run again after handing out more codes.
- **Sessions are not signed out**, so staff mid-shift aren't interrupted; sessions on unpaired devices are already turned away by section 5.
- **After the cut-over** (`ENFORCE_DEVICE_COOKIE` on), issuing or resetting a code also scrambles that person's password straight away, so new hires never have a working password. If Clerk refuses, the code is still issued and the admin is told to rerun the scramble.

### 7. Clock-in records the real device

`db/mutations/care.ts` clock-in: set `deviceId` to the paired device's `deviceId` and `kioskId` stays null (`kiosks` is out of scope). Remove `'web-browser'`. The route takes the device from the cookie, never the request body. An unpaired browser is stored as null rather than a made-up label (built 2026-11-30; the 2,293 existing shifts keep `web-browser`). Nothing reads this column yet; it is there for audits.

### 8. UI

- **Sign-in screen** (`SignInForm`): on a paired device, a 6-box code entry with an on-screen keypad (31 keys plus delete; physical keyboards work too), and an **Admin sign in** link that shows the Clerk form (with "Staff: sign in with your code instead" to go back). It submits on the 6th character. On a device that isn't paired, the Clerk email form shows as before, so staff can keep using passwords until the cut-over, with a note that code sign-in needs a paired device.
- **Employee page (admin):** a "Sign-in code" card with **Generate code** / **Reset code**. The new code is shown once, large, with a Copy button and "Write this down and give it to {name}. It won't be shown again." Admins only (decision 11), checked with `requireRole(['admin'])`.
- **Devices page (admin):** **Pair this device**, a "Paired" / "Not paired yet" badge on each row, and **Unpair**.

## Rollout

1. Merge with `ENFORCE_DEVICE_COOKIE` off. Email login still works for everyone, and the code entry appears only on paired devices.
2. An admin goes to each facility device and pairs it.
3. Admins give out codes. Staff start using them; passwords still work in the meantime.
4. When the Devices page shows every device as paired, switch on `ENFORCE_DEVICE_COOKIE` and scramble the staff and supervisor passwords (a one-off admin action that lists who it touched).

Steps 1–3 can be undone just by not using the feature. Step 4 is the cut-over.

## Phases

1. Migration 0027 + `lib/login-code.ts` + tests.
2. Device pairing cookie + `POST /api/devices/pair` + Devices page buttons.
3. `POST /api/auth/code-login` + proxy allowlist + code entry on the sign-in screen.
4. Admin "Sign-in code" card.
5. Clock-in device fix.
6. Server-side device enforcement behind the flag, plus password scramble. (Done 2026-12-01.)

Test everything in this worktree against a **Neon branch** (a throwaway copy of the database) and the Clerk test instance before opening the PR. As of 2026-11-30 the worktree's `.env.local` still points at the main Neon database: it has two `DATABASE_URL` lines and the last one, the Neon one, wins. No Postgres is running locally. Migration 0027 must not be applied until `.env.local` points at the branch.

## Lockout rule (decided 2026-11-30)

**5 wrong codes in a row lock that device for 5 minutes.** After the wait it gets another 5 tries. A correct code resets the count.

Why this is enough: codes are typed many times per shift on shared tablets, so a strict lockout would hold up a busy home. With 31⁶ ≈ 887 million codes and about 25 staff, each guess has roughly a 1-in-35-million chance of matching someone. At 5 guesses per 5 minutes, a script would get about 1,440 guesses a day, so finding any code would take tens of thousands of years on average.

## Out of scope

- The `kiosks` / `kiosk_pairing_tokens` / `/kiosk` system. Leave it, and remove it in a later cleanup.
- Changing clock-in, the selfie, or idle sign-out.
- Remote access for supervisors.
