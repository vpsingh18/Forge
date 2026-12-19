# Handover Notes — UI & Layout Unification

**Author:** Arjun  
**Branch:** `forgev1.1_ui-polish` (synced with `main` at `3c50fe3`)  
**Date:** 2026-12-07

> **Note for AI Agents & Contributors:**  
> Please read [GEMINI.md](./GEMINI.md) alongside this file before adding or modifying pages in `owner`, `trainer`, or `member`. All three role modules now share a single layout wrapper and UI component library in `src/layouts/` and `src/components/ui/`.

---

## 1. What Changed (Summary)

1. **Pulled latest `main` into the branch** (`3598b16`..`3c50fe3`, including Supabase auth/DB integration, member auto-provisioning, forced password reset, and topbar sync updates).
2. **Built a shared layout & UI component library** (`src/layouts/` and `src/components/ui/`) to eliminate duplicate headers, forms, tables, cards, avatars, empty states, and cross-module CSS leakage across `owner`, `trainer`, and `member`.
3. **Migrated all role pages & shared profile** (`src/pages/owner/*`, `src/pages/trainer/*`, `src/pages/member/*`, and `src/pages/UserProfile.jsx`) onto the shared components.
4. **Replaced all native `<select>` dropdowns globally** with a custom Forge-themed `<Select />` component (`src/components/ui/Select.jsx`) that blends with `.input`, properly insets the chevron arrow, portals above `overflow: hidden` containers while inheriting the active role theme, and opens upward or downward based on viewport space.
5. **Expanded narrow member & profile pages** (`BookSessions.jsx`, `Profile.jsx`, and `UserProfile.jsx`) to full workspace width so there is no empty trailing space on the right.
6. **Redesigned `DietBuilder` visual hierarchy** (`src/pages/trainer/DietBuilder.jsx` & `DietBuilder.css`) to clearly separate the top 3 configuration/macro telemetry/quick-add cards from the meal plan schedule cards below.
7. **Cleaned up obsolete & conflicting CSS**: removed `src/pages/owner/Revenue.css` and `src/pages/owner/Trainers.css`, removed `.btn-danger !important` overrides and cross-module leaks from `Members.css`, and stripped dead/duplicate `.od-*`, `.md-*`, `.td-*`, `.crud-*`, `.rev-*`, `.member-avatar`, and `.members-title` selectors.

---

## 2. New Shared Files & Components

### Layout Wrapper
- `src/layouts/PageContainer.jsx` & `PageContainer.css`
  - Variants: `default` (full width), `narrow` (`max-width: 880px`), `fullHeight` (for chat views like `Messages.jsx`).
  - Manages `animate-fade-in-up`, `flex-direction: column`, and `gap: var(--space-6)` uniformly.

### Reusable UI Components (`src/components/ui/index.js`)
- **`PageHeader`** (`PageHeader.jsx`): Standardizes two-tone uppercase `<h1>` (`title` + gradient `accentTitle`), stacked `subtitle`, and right-aligned `actions` (fixes broken `.page-header` flex alignment).
- **`Card`** (`Card.jsx`, `Card.css`): Supports `variant="flat" | "interactive"`, `padding="default" | "compact" | "none"`, `accentPosition="none" | "top" | "left"`, `accentColor`, `title`, `subtitle`, `headerActions`, and `as` (e.g. `"form"` or `"button"`).
- **`StatGrid`** (`StatGrid.jsx`): Responsive grid for `<StatCard />` that automatically sizes to 2, 3, or 4 columns (`grid-stats--2`, `grid-stats--3`, `grid-stats`) so 2- and 3-card pages don't leave empty trailing tracks.
- **`DataTable`** (`DataTable.jsx`, `DataTable.css`): Semantic `<table>` with uniform `12px 14px` padding across all columns, `overflow-x: auto`, `stickyHeader`, `maxHeight`, column alignment (`left | center | right`), and built-in empty state.
- **`FormField`, `FormGrid`, `FormActions`** (`Form.jsx`, `Form.css`): Unified form label, hint/error display, responsive 1/2/3-column grids, and consistent footer action alignment.
- **`Select`** (`Select.jsx`, `Select.css`): Custom portal-based dropdown supporting `<option>` children or `options` array, `size="sm" | "md"`, `placeholder`, keyboard navigation, theme inheritance, and automatic up/down flip positioning.
- **`ActionToolbar`** (`ActionToolbar.jsx`, `ActionToolbar.css`): Search bar + filter pills + right action slot.
- **`Avatar`** (`Avatar.jsx`, `Avatar.css`): Sizes `sm | md | lg | xl`, shapes `circle | rounded`.
- **`EmptyState`** (`EmptyState.jsx`, `EmptyState.css`): `card | dashed | plain` variants.
- **`ProfileBanner`** (`ProfileBanner.jsx`, `ProfileBanner.css`): Shared identity card used by `src/pages/member/Profile.jsx` and `src/pages/UserProfile.jsx`.

### Global Styles (`src/index.css`)
- Added mobile `@media (max-width: 768px)` stacking for `.page-header`.
- Added `.grid-stats--2` and `.grid-stats--3` with responsive breakpoints.
- Added `.btn-danger-outline` and `.btn-danger-text` button classes.
- Added fallback styling for any `select.input`.

### UI Rules File (`GEMINI.md`)
- Added `GEMINI.md` documenting UI & Layout Standards (shared layout wrapper, spacing scale, typography, form/table formatting, and no duplicated UI primitives inside role modules).

---

## 3. Module-by-Module Changes

### Owner (`src/pages/owner/`)
- Migrated `OwnerDashboard.jsx`, `Members.jsx`, `Trainers.jsx`, `Revenue.jsx`, `Renewals.jsx`, `Analytics.jsx`, `Schedule.jsx`, `Notifications.jsx`, `DataMigration.jsx`, and `Settings.jsx` to shared UI components and `<Select />`.
- Cleaned `OwnerDashboard.css` and `Members.css`; added responsive `Settings.css` and `Notifications.css`; deleted `Revenue.css` and `Trainers.css`.
- In `Notifications.jsx` / `Notifications.css`, matched the **Sent History** card height strictly to the **Compose Broadcast** card and enabled internal scrolling for the notification list.
- Migrated `Revenue.jsx` and `Renewals.jsx` modals onto shared `src/components/Modal.jsx`.

### Trainer (`src/pages/trainer/`)
- Migrated `TrainerDashboard.jsx`, `Clients.jsx`, `WorkoutBuilder.jsx`, `DietBuilder.jsx`, `ProgressTracker.jsx`, `ProgressPhotos.jsx`, `Messages.jsx`, and `SessionBookingModal.jsx` to shared UI components and `<Select />`.
- Cleaned `TrainerDashboard.css` and added responsive layout CSS in `WorkoutBuilder.css`, `DietBuilder.css`, `ProgressPhotos.css`, and `Messages.css`.
- **`DietBuilder` redesign**:
  - Top 3 controls live inside `.db-controls-panel` (`Plan Configuration & Macro Telemetry`):
    1. *Client & Daily Targets* (`accentPosition="top"`)
    2. *Live Macro Telemetry* (4 `.db-macro-tile` cards with progress bars)
    3. *Quick Add Custom Food* (dashed `.db-quick-add-card`)
  - Followed by a `Meal Plan Schedule` section header (`.db-meals-divider`) and left-accented meal cards.

### Member & Shared Profile (`src/pages/member/` & `src/pages/UserProfile.jsx`)
- Migrated `MemberDashboard.jsx`, `WorkoutLog.jsx`, `CaloriesBurnt.jsx`, `DietPlan.jsx`, `Attendance.jsx`, `BookSessions.jsx`, `Leaderboard.jsx`, `Messages.jsx`, `MyProgress.jsx`, `Challenges.jsx`, `Profile.jsx`, and `UserProfile.jsx`.
- Fixed broken `.page-header` subtitle alignment in `WorkoutLog`, `CaloriesBurnt`, `Attendance`, `Leaderboard`, and `Messages` (and in Trainer's `Clients`, `WorkoutBuilder`, `ProgressTracker`, `ProgressPhotos`).
- Expanded `BookSessions.jsx`, `Profile.jsx`, and `UserProfile.jsx` to full width (`<PageContainer>`).
- Cleaned `MemberDashboard.css` and added responsive `DietPlan.css`.

---

## 4. Verification Run Before Commit

- **Native `<select>` check**: `grep -rn "<select" src/` — 0 remaining native `<select>` elements.
- **Legacy CSS check**: Zero remaining references to `.od-header`, `.od-title`, `.od-sub`, `.md-header`, `.td-header`, `.rev-table`, `.rev-fg`, `.rev-modal`, `.crud-*`, `.member-avatar`, `.members-title`, `Revenue.css`, or `Trainers.css`.
- **Build**: `npm run build` passed (`2527 modules transformed`, 0 errors).
- **ESLint**: `npx eslint` on all refactored/new files passed with **0 errors and 0 warnings** *(note: `src/context/AppContext.jsx`, `src/context/AuthContext.jsx`, and `src/pages/trainer/AttendanceModal.jsx` have pre-existing lint errors from earlier commits and were left untouched).*

---

## 5. Conventions for Future Development

- Import layout & UI primitives from `src/layouts/PageContainer` and `src/components/ui` — do not duplicate headers, tables, forms, or cards inside individual role folders.
- Always use `<Select>` from `src/components/ui` instead of raw `<select>`.
- Keep `src/pages/trainer/AttendanceModal.jsx` untouched unless addressing its pre-existing `react-hooks/set-state-in-effect` lint error separately.

---

## 6. Trainer QA — T1 and related fixes (2026-12-13)

Branch: `forgev1.1_ui-polish`. Source: `Forge QA task list.xlsx`, row T1.

### Done
- **T1 — roster Progress column** (`TrainerDashboard.jsx`): replaced the invented values (`weight - 2`, `totalWorkouts * 0.05`) with the weight change between the client's **last two check-ins**, using `analyzeTrends` from `trendEngine.js`. Coloured by goal sentiment (green/red; grey = neutral, e.g. weight for General Fitness, which is judged on body fat). Shows "—" with fewer than two check-ins.
- **Progress Tracker lists all assigned clients**, not only PT clients (`ProgressTracker.jsx`). RLS already allowed this; no schema change.
- **PT vs Regular**: PT/Regular tags and PT-first ordering on the dashboard roster, Progress Tracker and My Clients (stable sort, existing order kept within each group).
- **Log Progress validation** (`ProgressTracker.jsx`): date required, no future dates (`max` + check), at least one measurement, values > 0, percentages ≤ 100, values within the `progress_logs` column limits, visceral fat a whole number. Save button disables after the first click.
- **One check-in per day**: saving for a date that already has a check-in replaces it (form shows a hint). Reducer filters the same date; `db.addProgressLog` inserts first, then deletes that day's older rows.
- **Ordering and current weight** (`AppContext.jsx`, `supabaseService.js`): logs kept in date order; a back-dated check-in no longer overwrites `members.weight`; fetch orders by `date, created_at`.
- **Escape closes pop-ups**: shared `Modal.jsx` and the Progress Photos lightbox.
- **Local "today"**: new `todayISO()` in `helpers.js` (device local time; `toISOString()` is UTC, i.e. yesterday before 05:30 IST). Used in `TrainerDashboard.jsx`, `AttendanceModal.jsx` (only the helper swap), `owner/Schedule.jsx` and `ProgressTracker.jsx`.
- **Data cleanup** (live DB, this trainer's clients only): removed future-dated, blank, negative and same-day duplicate `progress_logs` rows; reset affected `members.weight` to the latest remaining check-in.

### Verification
- Playwright runs against the live Supabase project as a trainer: logged check-ins, every validation case, double-click, back-dated and same-day entries, reloads, Escape on each pop-up, phone width (390px), and a clock-in at 04:12 IST stored as the correct local date.
- `npm run build` passes. ESLint passes on the changed files except the existing `react-refresh/only-export-components` error in `AppContext.jsx`.
- Not tested in the browser: owner Schedule (no owner login), QR client check-in (needs a camera), Progress Photos lightbox (no photos).
- Test data left in place on purpose: the trainer's 04:12 am clock-in on 2026-12-13 and a few check-ins for Surabhi and Akki.

### Pending — known issues, not implemented
- The roster's **Attendance** and **Status** columns are still invented (`totalWorkouts / 2.5`, streak-based). Not covered by the QA sheet.
- **Progress Photos** is still PT-only.
- Several **member and owner pages still use the UTC date** (`toISOString().split('T')[0]`): member DietPlan "today" key, BookSessions default/min date, Messages timestamps, owner Members join/expiry dates, Trainers join date, Diet/Workout builder `createdAt`, progress photo date, CSV import defaults, and fallbacks in `supabaseService.js`. Switch them to `todayISO()`.
- The owner's **Revenue export pop-up** (custom `rev-modal-overlay`, not `Modal`) doesn't close with Escape.
- The **live database has no `profiles.deleted_at` column**: every page load sends a profiles query that fails with HTTP 400. Login still works. The current `supabase/schema.sql` has probably not been applied.

---

## 7. Trainer QA — T2 double-booking (2026-12-13)

Branch: `trainer-t2-double-booking` (created from `forgev1.1_ui-polish`). Source: `Forge QA task list.xlsx`, row T2.

### Done
- **Shared clash check** in `helpers.js`: `timeToMinutes()` reads both stored time formats (trainer bookings `"07:00"`, member requests `"07:00 AM"`). `findSessionClashes(sessions, { trainerId, date, timeFrom, timeTo, excludeId }, blockingStatuses)` returns the trainer's overlapping sessions that day. Cancelled never blocks; back-to-back is allowed; a session with no end time counts as 60 min.
- **Book a Session pop-up** (`SessionBookingModal.jsx`): start/end times that overlap the trainer's **Pending or Confirmed** sessions are disabled and labelled "· booked". Confirm re-checks before saving ("Clashes with …") and can't fire twice.
- **Session Requests** (`TrainerDashboard.jsx`): Confirm is disabled (dimmed) when the request overlaps an already **Confirmed** session, with a message to decline it or cancel the other session.

### Verification
- Assert script for time parsing and overlap rules.
- Playwright against the live project as the trainer: greyed slots for pending and confirmed sessions, back-to-back booking, double-click (one row in DB), Confirm blocked/allowed/declined on requests, and a clashing request arriving over Realtime while the pop-up was open.
- Test sessions on 2026-12-13/14 left in place; test requests have notes `QA-T2 test`.

### Pending — check when working on those modules
- **Member booking page (M3)** doesn't use `findSessionClashes` yet. The QA sheet says the T2 fix should cover M3.
- **Owner Schedule** can still confirm a clashing pending request.
- **Past time slots for today** can still be booked (T7). **Fixed in section 12.**
- **Client cards in step 1 of the booking pop-up** are clickable `div`s and can't be selected with the keyboard.

## 8. Trainer QA — T3 expired members can check in (2026-12-13)

Branch: `trainer-t3-expired-checkin` (created from `trainer-t2-double-booking`). Source: `Forge QA task list.xlsx`, row T3.

### Done
- **Expired check-in blocked** (`TrainerDashboard.jsx` `handleMarkClientAttendance`): if `computeMemberStatus` says `expired`, nothing is recorded and the handler returns `{ blocked: 'expired' }`. "Expiring" members (0–7 days left, including expiry today) still check in.
- **Reason shown on the scan screen** (`AttendanceModal.jsx`): "<name> — Membership expired on <date>. Not checked in. Ask them to renew at the front desk."
- **Member QR fixed** (`QRCode.jsx`): it cut values to 32 characters, so 36-char member UUIDs never matched and every real scan showed "Unknown QR Code". The encoder now uses QR Version 3-L (29×29, up to 53 bytes).

### Verification
- QR encode → jsQR decode: all live member IDs, 200 random UUIDs, a 53-char value and the demo `member-1` round-trip exactly.
- Playwright with Chrome's fake camera fed each member's QR, as the trainer on the live project: expired member blocked twice (0 rows in DB), expiry-today member checked in, active member checked in, unknown QR rejected, "Marked today" list persists after reload, no DB/page errors. Expiry dates used for the test were restored.
- Test attendance rows left for Surabhi and Arun on 2026-12-13.

### Pending — check when working on those modules
- ~~Repeat scan shows success~~ — fixed in T4 (section 9).
- The block is client-side only; the DB/RLS still accepts attendance for an expired member.
- New QR not yet tried with a physical phone camera.

## 9. Trainer QA — T4 repeat scan shows "success" (2026-12-13)

Branch: `trainer-t4-repeat-scan` (created from `trainer-t3-expired-checkin`). Source: `Forge QA task list.xlsx`, row T4.

### Done
- `handleMarkClientAttendance` (`TrainerDashboard.jsx`) returns the outcome: `{ blocked: 'already', time }` for a member already checked in today, `{ blocked: 'expired' }` (T3), `{ blocked: 'error' }` if the trainer record hasn't loaded (previously also showed a false success), and nothing on success.
- Scan screen (`AttendanceModal.jsx`): amber "Already checked in today at <time>" for a repeat; red "Couldn't record attendance. Reload the page and try again." for the error case.

### Verification
- Fake-camera QR scans as the trainer on the live project: already-marked member scanned twice → "Already checked in today at 01:00 pm" both times; new member → "Attendance Marked ✓" then "Already checked in today at 02:19 pm"; one DB row per member for the day; list unchanged after reload; no errors. `npm run build` passes, lint clean on changed files.
- Test attendance row left for Akki on 2026-12-13.
- The `error` path was not exercised in the app (needs a trainer account with no trainer record).

## 10. Trainer QA — T5 attendance calendar wrong (2026-12-13)

Branch: `Trainer_enhancements` (created from `origin/main`; all trainer work now goes here). Source: `Forge QA task list.xlsx`, row T5.

### Done
- **My Attendance calendar** (`TrainerDashboard.jsx`): replaced the fixed 28-day grid with the current month's real day count and Monday-first leading blanks, matching `MiniCalendar` in `SessionBookingModal.jsx`.

### Verification
- Assert check of blanks/day count for Dec 2026, Feb 2026, Feb 2024 (leap) and Jun 2026. `npm run build` passes; lint clean apart from the existing `AppContext.jsx` error.
- Demo-mode browser check: December 2026 shows one blank, then 1–31 with the 1st under Tuesday. Highlighting an attended day was not seen in the browser (the code for it is unchanged).

### Pending
- **QA sheet status**: `Forge QA task list.xlsx` still says "To do" for T5; update it by hand.
- **M8 (member calendar)** needs the same fix in `src/pages/member/MemberDashboard.jsx`, switched to a Monday start to match the trainer calendar. Do it on a member branch, not `Trainer_enhancements`.

## 11. Trainer QA — T6 session attendance + PT Sessions pages (2026-12-14)

Branch: `Trainer_enhancements` (member page changes included here at the user's request, since it is one T6 feature). Source: `Forge QA task list.xlsx`, row T6, plus the user's extra requests.

### Done
- **DB** (`supabase/schema.sql`, already run by the user on the live project): `sessions.check_in`, `sessions.check_out` (text), and the status check now allows `Completed` and `No-show`.
- **Persistence**: new `UPDATE_SESSION_ATTENDANCE` action `{ id, status?, checkIn?, checkOut? }`, with a reducer case in `AppContext.jsx` and `db.updateSessionAttendance` in `supabaseService.js`. `fromDbSession` maps `checkIn`/`checkOut`.
- **Status display** (`helpers.js`): `sessionDisplay()` puts each session in a tab group (upcoming / history / cancelled) and gives it a label (Completed shows as "Attended"; past Confirmed shows as "Not marked"). `sortSessionsNewestFirst()` sorts by date, then time.
- **Session check-in**: the member taps a confirmed upcoming session (PT Sessions page) to show a QR code containing `session:<id>`. The trainer scans it once in Mark Attendance → Client Attendance. That one scan marks the session Completed with `check_in` set **and** records the client's gym attendance for the day. It is blocked if the session isn't the trainer's, isn't today, isn't Confirmed, is already checked in, or the membership has expired.
- **Trainer dashboard, Today's Sessions**: buttons Check in / No-show on Confirmed sessions; Check out once checked in. Check in by button works the same way as a scan.
- **Member PT Sessions** (`BookSessions.jsx`): nav label "Book" → "PT Sessions" (Sidebar + TopBar search); title "PT Sessions"; tabs Upcoming / History / Cancelled with counts. The header and tabs stay fixed and the list scrolls (`PageContainer variant="fullHeight"`). The "Request a Session" card shows only when the member has no sessions at all. Cancel appears only on upcoming sessions that aren't checked in.
- **Trainer My Clients** (`Clients.jsx`): PT client cards have a "Sessions" button. It opens a scrollable popup listing all of that client's sessions, newest first, with status and in/out times, plus Attended / No-show buttons on past unmarked sessions. Chat button removed from all cards; the buttons now sit in an even grid.

### Verification
- Assert check of `sessionDisplay` grouping/labels and newest-first sort (including mixed "07:00" / "06:30 PM" time formats).
- `npm run build` passes. Lint shows only the existing `AppContext.jsx` error.
- Demo-mode browser check: member nav shows "PT Sessions", and the empty page shows the header and the Request card; no page errors.
- **Live test (Supabase mode, test trainer + member accounts, fake-camera scan):** the member's tabs showed Upcoming 4 / History 4 / Cancelled 2. Tapping Arun's 2026-12-14 06:00 session showed the `session:<id>` QR. The trainer's scan gave "PT session checked in ✓" and added Arun to "Marked today" (gym attendance). A second scan gave amber "Session already checked in at 07:00 pm". Check out recorded the out time. The member's History tab then showed the session as Attended with In/Out times. No-show on Akki's 08:00 session (dashboard) and Attended on Arun's 2026-12-13 07:00 session (popup) both persisted after a fresh login. No page errors.
- Found during the live test and fixed: the Program button overflowed PT client cards, so Sessions | Edit are now on one row with the Program button full-width below.
- Not exercised: "Check in" by button (same handler as the scan), and the expired-membership and not-today scan refusals.
- **Test data left on the live project (2026-12-14):** Arun's 06:00 session is Completed (in/out 07:00 pm) and Arun has a gym attendance row for today; Akki's 08:00 session is No-show; Arun's 2026-12-13 07:00 "Upper Body" session is Completed.

### Pending
- **Owner Schedule** (`src/pages/owner/Schedule.jsx`): Completed / No-show tags show in red (anything not Confirmed/Pending = danger). Add proper colours later (user asked not to change it now).
- **Owner Analytics** counts only `Confirmed` sessions; decide whether `Completed` should count too.
- **Member BookSessions** used to tag everything not Confirmed as warning; now handled by `sessionDisplay`. Check that the owner and member dashboards don't need the same change.
- QA sheet status for T6: update by hand.

### Follow-up (2026-12-14, same section)
- **Check in opens the scanner**: the Check in button on Today's Sessions no longer checks in directly. It opens Mark Attendance on the Client Attendance tab with the camera already on (`AttendanceModal` `autoScan` prop; the modal is remounted per open via `key`). The scan checks in whichever session's QR it reads. The Mark Attendance button still opens on My Attendance. A stale camera stream from React StrictMode's double effect is stopped.
- **"11:NaN AM" fixed**: `fmt12` in `TrainerDashboard.jsx` reads both "07:00" and "07:00 AM" via `timeToMinutes`, and shows unreadable values as saved.
- **Custom time slot**: trainer Book Session (step 3) has a "Custom time" / "Use time list" toggle with free From/To time inputs; the existing clash check still runs on confirm. Member Book PT Session has a "Custom time" option below the fixed slots, saved as "07:15 AM" like the fixed slots. Both block an end time that isn't after the start time.
- **Live test**: member booked a custom 2026-12-15 07:15–08:00 request (Pending); the error and disabled button showed for 08:00→07:30. Trainer booked custom 21:15–21:45 and 21:50–22:20 sessions for Arun today (the error showed for 21:15→20:00). Today's Sessions showed no "NaN". Check in on the 9:15 PM card opened the scanner already scanning and checked the session in from the member's QR. Check in on the 9:50 PM card, scanning the same QR, showed "Session already checked in". No console errors after the camera fix.
- **More test data on the live project**: the sessions above (9:15 PM is Attended with a check-in time; 9:50 PM is still Confirmed; the 15 Dec 07:15 request is Pending).
- **Session history popup is read-only** (user decision): the Attended / No-show buttons on past unmarked sessions were removed from the My Clients → Sessions popup. Unmarked past sessions just show "Not marked". Trainers mark attendance only on the day, via the scanner (Check in / Mark Attendance), Check out, or No-show on Today's Sessions.
- **No reschedule exists** for members, trainers or owners. A session can only be cancelled (member, owner), confirmed or declined (trainer, owner), and booked again.

### Pending (later): reschedule PT sessions
- User wants to look at adding a reschedule option later. Not started.
- Decisions needed first: who can reschedule (member, trainer, or both), and whether a member's reschedule goes back to the trainer as Pending or is confirmed straight away.
- Likely touch points: a new session action (reducer case + `persistActionToDb` mapping) updating `date`/`time_from`/`time_to`; the Upcoming tab in `src/pages/member/BookSessions.jsx`; Today's Sessions and pending requests in `src/pages/trainer/TrainerDashboard.jsx`; reuse the clash check (`findSessionClashes`) and the custom time inputs.

### Remaining checks run (2026-12-14)
- **Scan refusals** (fake camera via Mark Attendance → Client Attendance; QR codes rendered with the app's own `QRCode` component): Arun's Pending 11:30 AM session → "Session is Pending, not confirmed"; the 15 Dec session → "This session is on 15 Dec 2026, not today"; an unknown session id → "Not one of your sessions". Nothing saved, no console errors.
- **Read-only history popup**: no Attended/No-show buttons on the page; the two unmarked 13 Dec sessions show the "Not marked" tag.
- **Member Cancel**: cancelling the 15 Dec 07:15 AM request moved it to Cancelled (2 → 3) and it stayed there after a reload; no Cancel button in the Cancelled tab.
- **Phone (390px) and light mode**: trainer dashboard Today's Sessions, My Clients cards, Sessions popup, and the member's PT Sessions tabs, History, QR window and custom-time booking form all lay out correctly.
- **Expired membership**: the user set Akki's expiry to 2026-12-13 (original 2026-12-31). The trainer booked Akki a 22:30–23:00 session today; Check in → scan showed "Membership expired on 13 Dec 2026. Not checked in." The session stayed Confirmed with no check-in and no gym attendance row was added. The user restores the expiry and cancels the test session (`9cf83796-dbb6-4def-8ab3-3907ff1f38fc`) by SQL.
- Test data change: Arun's 15 Dec 07:15 AM request is now Cancelled.

### Only trainers book PT sessions (user decision, 2026-12-14)
- Two-way booking (member requests + trainer bookings) made clashes hard to prevent: members can't see the trainer's other sessions under RLS. Decision: **only trainers book**.
- **Member PT Sessions** (`BookSessions.jsx`): removed the Book Session button, the booking form (fixed slots and custom time) and the Request card. Kept: Upcoming / History / Cancelled tabs, tap-to-show session QR, and Cancel on upcoming sessions. Empty page now says the trainer will book sessions.
- **Clash rules** (`findSessionClashes` in `helpers.js`): checked-in (`Completed`) sessions now block a time slot as well as Pending/Confirmed; Cancelled and No-show free it. The dashboard's Confirm-request check also counts `Completed`. Asserts cover the reported case (7–8 over 6:30–7:30 refused), back-to-back sessions allowed, mixed "07:00" / "07:00 AM" formats, and another trainer's sessions ignored.
- **Live check**: member page has no booking controls; tabs, QR and Cancel still there. Trainer booking for Arun on 15 Dec: 6:30, 7:00 and 7:30 AM shown as "booked" (6:30–7:30 Confirmed + the member's 7:00–8:00 Pending request); custom 07:00–08:00 refused with "Clashes with Arun (06:30–07:30, Confirmed)".
- **Not changed (backend)**: the `sessions` RLS still lets a member insert a session or change its status through the API directly. Restricting that is a later security task if wanted. No busy-slots RPC was added.
- **All member-booking leftovers removed** (user: "whatever is related to PT clients booking sessions remove all of it"): the trainer dashboard's "Session Requests" card (Confirm/Decline of member requests, with its clash check) is gone, and the owner "PT Check-in" notification template now says "Ask your trainer to book a slot." instead of pointing to Book Sessions. The member custom-time option went with the booking form.
- **Data cleanup for the user**: old member requests are still `Pending` in the database. Cancel them with `update public.sessions set status = 'Cancelled' where status = 'Pending';`. Until then they still block those times in the trainer's booking form. **Done by the user on 2026-12-14.**
- **Kept on purpose**: the `CONFIRM_SESSION` action (owner Schedule still uses it), and the member's Cancel on upcoming sessions (cancelling isn't booking).

## 12. Trainer QA — T7 past time slots bookable today (2026-12-14)

**Done** (`src/pages/trainer/SessionBookingModal.jsx`, the only booking form now that only trainers book):
- When the date is today, the **From** list hides slots that start before the current time. Other dates keep the full 6:00 AM–9:00 PM list.
- **Custom time**: a start time already past today shows "Start time has already passed." and Confirm stays disabled.
- **Confirm** checks the time again, so a form left open past the start time is refused with the same message.
- If no slots are left today, the form says "No slots left today, pick another date."
- No Supabase changes.

**Verification**: lint (file) and build pass. Live, as the trainer, with the clock faked where needed: at 21:01 today's list was empty; 15 Dec showed all 31 slots; custom 20:00 today was refused and Confirm disabled, custom 23:00 was allowed; at 10:10 the list started at 10:30 AM; picking 10:30 and moving the clock to 10:40 before Confirm was refused; at 21:45 the "No slots left today" message showed. No page errors. Nothing was booked.

**Follow-up (user request, same day):**
- **Preset slots now follow gym hours 5:00 AM–10:00 PM**: From offers 5:00 AM–9:30 PM, To runs up to 10:00 PM (30-minute steps). The hours are two constants (`GYM_OPEN_HOUR`, `GYM_CLOSE_HOUR`) at the top of `SessionBookingModal.jsx`.
- **Custom time: typed hour and minute plus an AM/PM dropdown** for each of From and To (user asked to type only hour and minute, not the colon or AM/PM). The boxes take digits only (max 2); the ":" is shown between them. After the hour is complete (two digits, or one digit 2–9) the cursor jumps to the minute box and selects it, so typing "730" gives 7:30; after a single "1" it waits for 10/11/12. Hour and minute always show two digits: a single 2–9 hour becomes "02"–"09" when the cursor jumps, and any single digit is padded when the trainer leaves the box ("1" → "01", "7" → "07"). Clicking a box selects its digits so typing replaces them. The "Custom time" / "Use time list" toggle is now a grey `btn-secondary` button (same as Back). Live check: hour "2" → "02" with the cursor in minutes; minute "5" → "05"; hour "1" + Tab → "01"; retyping "11" over "02" → "11"; no page errors. Hour must be 1–12 and minute 0–59 (blank minute = :00), otherwise "Hour must be 1–12 and minutes 0–59." shows and Confirm stays disabled; AM/PM must be picked. Any minute is allowed. This replaced the browser's time box, which showed 24-hour time on some devices.
- Confirm now also looks dimmed when the times are invalid (it was already disabled, but looked active).
- **Verification**: lint (file) and build pass. Live on 16 Dec: From list 34 slots (5:00 AM … 9:30 PM); after 9:30 PM the To list is just 10:00 PM. Converter self-check passes (7:15 PM → 19:15, 12:00 AM → 00:00, 12:30 PM → 12:30, blank minute → :00; hour 21 or 0, minute 60, missing AM/PM refused). Live: typing "7:a1" into the hour box leaves "71" (digits only, then flagged); hour 21 and minute 75 show the error and keep Confirm disabled; 7:15 PM–8 PM (blank minute) → "7:15 PM – 8:00 PM (45 min)"; 12:00 AM–1:30 AM → 90 min; 9 PM–8 PM refused; today ~21:00: 8 PM refused as past, 11:10 PM–11:50 PM allowed. Phone (390px): From and To stack and fit. No page errors; nothing booked.
- **Planned (later)**: gym open/close time in owner Settings; the preset slots should then come from those settings instead of the constants.

## 13. Trainer QA — T8 placeholder figures and labels (2026-12-15)

**Done** (rule from the user: show real gym data, or "—" when there is none yet; never a default value):
- **Trainer dashboard** (`TrainerDashboard.jsx`):
  - Removed the "Today's Assignments" and "Diet Chart Builder" cards (with their "AI Suggested" / "AI Generated" badges and the fixed "2,500 kcal · High Protein" line). The user said they aren't needed.
  - Removed the "On Track" and "Top Trainer" tags.
  - Avg Client Rating shows "—" / "No ratings yet" (see Ratings below).
  - Client Retention "Gym avg" is now real: share of all gym members whose membership hasn't expired; "—" with no members. Shared as `retentionPct()` in `helpers.js`. The trainer's own retention also shows "—" with no clients (was 0%).
  - Roster **Attendance** = days the client checked in at the gym (`client_attendance`) in the last 30 days, shown as a bar and "N/30 days"; "—" if the client has never checked in. (Was `totalWorkouts / 2.5`.)
  - Roster **Status** = "Active" if checked in during the last 7 days, "At Risk" if not (user-approved rule), "—" with no check-ins ever. "On Fire" (from the untracked streak field) was dropped.
- **Rating 4.8**: `trainers.rating` only ever held the 4.8 database default, so the app no longer reads or writes it (`fromDbTrainer` → `rating: null`; removed from `toDbTrainer` and the trainer patch). It shows "—" in the trainer top bar, trainer dashboard, member dashboard trainer card, owner Trainers page, owner Members trainer picker and owner dashboard trainer list. Real ratings come from members (separate task below).
- **Owner dashboard** trainer list: retention was `85 + rating × 2` (fake); it's now the real retention of that trainer's clients via `retentionPct()`; sort puts unrated trainers last.
- No Supabase changes.

**Verification**: lint (changed files) and build pass. Live as the trainer: pill "Rated —", rating card "—" / "No ratings yet", retention 100% / Gym avg 100%, roster Attendance 2/30, 1/30, 1/30 days and Status Active from real check-ins, no AI badges, no "On Track", no "4.8". Live as the member: trainer line "Muscle Training · ★ —". No page errors. Owner pages not checked live (no owner test login); build/lint only.

**Side effects to note**: owner **Analytics** "trainer performance" score is `rating / 5 × 100`, so it's 0 for every trainer until ratings exist. CSV import still accepts a `rating` column but it's now ignored.

## 14. Member ratings of trainers (2026-12-15, built on `trainer-ratings`, merged into `Trainer_enhancements`)

Separate task requested after T8 (user: "keep T8 to showing '—' and build ratings as a separate task"). Built on branch `trainer-ratings`, created from `Trainer_enhancements` (it relies on T8 no longer reading `trainers.rating`).

**How it works**
- **Member** (member dashboard, "Your Trainer" card): shows the trainer's average and count ("★ 4.5 (3 ratings)"), the member's own rating ("Your rating: ★★★★☆") and a **Rate trainer** / **Edit rating** button. The popup has 1–5 stars and an optional comment (max 500 chars); Save is disabled until a star is picked. One rating per member per trainer; editing overwrites it.
- **Who can rate**: only a member, only for their current trainer (enforced by RLS, not just the UI). A member who switches trainer keeps their old rating with the old trainer but can't edit it.
- **Average**: plain average of all ratings, rounded to 1 decimal, with the count; "—" until there's at least one rating.
- **Trainer**: sees only the average and count (dashboard "Avg Client Rating" card, "From N ratings"; top bar "Rated X"). No access to individual rows.
- **Owner** (Trainers page): rating tile shows "4.5 (3)"; **View ratings** opens every member's stars, comment and date.

**Code**
- `supabase/schema.sql`: `trainer_ratings` table (unique trainer+member, rating 1–5 check), `get_trainer_ratings()` (security definer; average + count per trainer for any signed-in user), RLS (owner select all; member select own; member insert/update own only for their current trainer; no delete), realtime publication. **Run by the user on 2026-12-15.**
- `supabaseService.js`: `fetchAllData` loads the averages (merged into `trainer.rating` / `trainer.ratingCount`) and the visible rows (`state.trainerRatings`); `upsertTrainerRating`; `trainer_ratings` added to realtime.
- `AppContext.jsx`: `RATE_TRAINER` reducer (`applyTrainerRating` updates the member's row and the trainer's average/count optimistically) + `persistActionToDb` mapping. Demo mode: reducer only.
- `MemberDashboard.jsx` (rate button + popup), `owner/Trainers.jsx` (rating tile + ratings popup).

**Verification** (live, Supabase mode)
- Average math self-check passes (first rating, second member, changed rating, rounding).
- Member Arun → trainer Arjun: card "★ —, Not rated yet"; Save disabled with no stars; rated 4 + comment → "★ 4 (1 rating)", "Your rating: ★★★★☆", row in DB; survives reload; Edit opens with 4 stars and the comment; changed to 2 → "★ 2 (1 rating)", still one row; survives reload.
- Refused through the API as the member: rating the other trainer (RLS), rating 6 (check constraint), moving own rating to another trainer (RLS), inserting/upserting as another member (RLS), deleting own rating (no grant).
- Trainer: card "2 / From 1 rating", pill "Rated 2"; reading `trainer_ratings` returns 0 rows; `get_trainer_ratings()` returns the average; inserting a rating refused.
- Phone (390px): card and popup fit. No page errors (console only shows the deliberately refused requests).
- **Not checked live**: the owner's View ratings popup (no owner test login); build/lint only.

**Test data left (kept on purpose, user decision)**: Arun's rating of Arjun (2 stars, "Good sessions, clear form cues.").

**Limits**: other users' screens pick up a changed average on the next data refresh (focus/poll), not instantly for trainers (they have no row access, so no realtime events). Owner Analytics "trainer performance" score (`rating / 5 × 100`) now uses the real average.

## 15. Trainer QA — T9 request list capped at 4 (2026-12-15)

**No change needed.** T9 was about the trainer dashboard's "Session Requests" card showing only 4 pending member requests. That card was removed in T6 when the user decided only trainers book PT sessions (section 11), so there is no request list any more. Checked: no capped (`slice(0, 4)`) or request lists remain in `src/pages/trainer/`.

## 16. Trainer QA — T10 blank booking pop-up with no clients (2026-12-15)

**Done** (`SessionBookingModal.jsx`): with no PT clients, step 1 of "Book a Session" shows "No PT clients assigned yet." instead of an empty list. Next stays disabled as before.

**Verification**: lint (file) and build pass. Live as the trainer with the members list blanked in the test browser only (no data changed): message shown, no client rows, Next disabled. With the real data: no message, 2 PT clients listed. No page errors.

## 17. Member QA — M1 to M5 (2026-12-16 – 2026-12-17, branch `member_enhancements`)

**M1 — join a gym by code at sign-up: on hold (user decision).** Needs O1 (gym join code) and gym tenancy, both deferred in CLAUDE.md. In the current single-gym app the `handle_new_user` trigger already creates a member record for every member sign-up, so members who were not pre-added can already get in.

**M2 — bookings visible to members with the same name: done.** `BookSessions.jsx` and the dashboard's "Next session" tile (`MemberDashboard.jsx`) now match sessions by `memberId` only (the name fallback is gone). Every booking saves `memberId` (the trainer must pick a client). Supabase RLS already limited members to their own sessions, so the leak was demo/local only. Verified live in demo mode with two members named "Arjun Mehta": each sees only their own session; with the old code restored, the other member's session showed. Sessions in the database with no `member_id` would no longer show for members (not checked).

**M3 — double-booking: no change needed.** Members no longer book (T6). The trainer booking form already greys out taken slots and checks clashes with `findSessionClashes` (T2).

**M4 — anyone can book PT sessions: mostly covered by T6; message added.** Only trainers book, only for their own PT clients; there is no fallback to the first trainer. Added: on PT Sessions, Regular members with no sessions see "PT sessions are included with a PT membership. Contact your trainer or the gym to upgrade." PT members see the old messages. Verified live for Regular/PT with and without a trainer.

**M5 — no confirm/decline notification: reworked for the new flow.** Members no longer send requests, so the alerts are now for sessions booked or cancelled by someone else. The member's bell (`TopBar.jsx`) builds them from the member's own sessions dated today or later. There is no notification row, schema change or RLS change (the `notifications` table is broadcast-only and owner-insert only).
- "Session booked": each upcoming session. "Session cancelled": each cancelled future session, except ones the member cancelled themselves (`BookSessions.jsx` saves those IDs in `forge_self_cancelled_<userId>`).
- Clicking opens PT Sessions; read/cleared use the bell's existing per-device store.
- Verified live in demo mode: trainer-booked and owner-cancelled alerts shown; member's own cancellation, a past session and another member's session not shown; unread dot clears on open and returns on a new booking.

**Pending — known limits of M5, accepted for beta (user decision, not fixed):**
- **Per-device state.** Read alerts and own cancellations are stored on each device, like chat alerts. On a second device the member sees each current alert once more, and a session they cancelled on another device shows as "cancelled". A proper fix needs a `cancelled_by` column on `sessions` (who cancelled) and/or a server-side read-state table plus RLS. Consider it for production.
- **Alerts only for today onwards.** Intentional: alerts for past sessions drop off; the sessions stay on PT Sessions under History/Cancelled.
- **No booking time on the alert.** The message carries the session date and time. To show when it was booked, map `sessions.created_at` (column exists) in the session mapper in `supabaseService.js`; no schema change.

**M6 — "Confirm Request" fails silently: no change needed.** The button was in the member booking flow removed in T6; no member-side request or trainer picker remains.

**M7 — QR pass never changes: deferred to production (user decision).** The member check-in QR (`Attendance.jsx`) is the plain member ID (also printed as text), so a screenshot works as a pass indefinitely. Risk is low in beta: a trainer scans in person and sees the member's name; expired members (T3) and repeat scans the same day (T4) are already blocked; the PT-session QR (`session:<id>`) only works for that member's confirmed session that day. Planned fix: short-lived codes signed on the server (an RPC issues an HMAC of member ID + time window using a secret held only in the database; the scanner verifies through a second RPC), keeping the plain-ID fallback in demo mode. Needs schema/RPC approval. A browser-only rotating code was considered and rejected: it stops old screenshots but anyone reading the app's JavaScript can forge it.

## 18. Owner — editing a member's/trainer's email desynced it from their login (2026-12-20, branch `Arj_Forge_V1.2_Enhancements`)

**Done** (commits `112e9e2`, `8a3636a`, pushed). Editing the email on owner Members/Trainers now changes it everywhere through the new Edge Function `supabase/functions/change-account-email` (deployed to the live project, v1, token checking on): the login (`auth.users`, plus the `user_metadata.email` copy), `profiles.email` and the member/trainer record. Account and all data stay the same. Owner-only, own gym, active gym; refuses an email already in use; undoes earlier steps if a later one fails. Both old and new addresses get a notice through Resend. Demo/local mode moves the local login to the new email.

**Verification**: build passes; demo mode tested (member and trainer email change, sign-in with the new email). Live function: deployed source matches the commit, unauthenticated call refused (401), CORS preflight OK. The real Supabase path has **not** been run yet.

**Pending — to do (user will run it later):**
- **Throwaway-member test on the live app** (after Vercel deploys this branch): add a test member with an email you control, change it to a second address you control, see "Email Changed", sign in as the member with the new email. Then check with a read-only query that the record, profile, `auth.users.email`, `raw_user_meta_data.email` and `auth.identities` all show the new address. `auth.identities` is the one not yet confirmed; fix the function if it kept the old email.
- **Notice emails**: they only reach real members once `FROM_EMAIL` is set to a Resend-verified domain; the `onboarding@resend.dev` default only delivers to the Resend account's own address. Check whether both notices arrived during the test.
