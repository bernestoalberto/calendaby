# Plan: Custom Tracker Timers (Like Sleep)

Add live **Start / Stop** timer tracking to duration-based custom trackers (`measure === 'minutes'`), matching how Sleep and Nursing timers work: persistent across app restarts, live-ticking on **Today** and **Activity**, and logging a completed entry with Undo when stopped.

## Design Choices

- **Persistence:** Store active timers in on-device SQLite `settings` (`trackerTimers`, Zod-validated JSON keyed by `childId:trackerId` → `{ startedAt }`), matching how `nursing` timer state survives restarts without requiring a schema migration.
- **Completed log:** Stopping a timer logs an `activity` event (`at: startedAt`, `type: tracker.id`, `durationMin: Math.max(1, Math.round((now - startedAt) / 60_000))`) through `quickLog` (which triggers duplicate guard, Undo toast, and household sync).
- **Clock tick:** Reuse `fastTick` in `src/App.tsx` whenever any tracker timer is running on `today` or `activity` so the elapsed `MM:SS` readout updates every second.

## Phases

### Phase 1 — Pure Timer Domain & Persistence
- **Files:** `src/domain/trackerTimers.model.ts`, `src/domain/trackerTimers.ts`, `src/domain/trackerTimers.test.ts`
- **Scope:**
  - Zod-validated `parseTrackerTimers(raw)` with safe fallback to `{}`.
  - Pure functions `startTrackerTimer(timers, key, now)`, `stopTrackerTimer(timers, tracker, key, now)` (returns `{ nextTimers, draft }`, clamping `durationMin` to `1..1440`), and `trackerElapsedMs(timers, key, now)`.
  - `hasRunningTrackerTimer(timers)` for `fastTick` in `App.tsx`.
- **Success criteria:**
  - Unit tests cover start, stop, elapsed calculation, corrupt JSON fallback, child scoping, and minimum 1-minute rounding.
  - `npm run check` passes.

### Phase 2 — Live Timer UI on Today & Activity
- **Files:** `src/ui/TrackersCard.tsx`, `src/ui/Activity.tsx`, `src/ui/today.model.ts`, `src/ui/activity.model.ts`, `src/App.tsx`, `src/App.css`
- **Scope:**
  - Run `modern-web-guidance` before updating UI/CSS.
  - On `TrackersCard` (Today) and `Activity` for `measure === 'minutes'` trackers:
    - Idle: show **Start** button alongside quick-minute chips.
    - Running: show a live-ticking elapsed badge (`12:34`) and **Stop** button (plus **Cancel** to discard without logging).
  - Clear any running timers on **Delete all my data** (`wipe.ts`) and when a tracker is deleted/hidden (`Trackers.tsx`).
- **Success criteria:**
  - Reloading the app while a timer is running preserves the start time and elapsed readout.
  - Stopping logs the event with Undo and clears the active timer.
  - `npm run check` passes.

### Phase 3 — Verification & E2E
- **Files:** `e2e/tracker-timers.spec.ts`, `docs/STATUS.md`
- **Scope:**
  - Playwright E2E test: create/pin a `minutes` custom tracker, start timer, reload page to verify persistence, stop timer, and confirm the entry appears in Timeline.
  - Update `docs/STATUS.md`.
- **Success criteria:**
  - `npm run check` passes.
  - `npx playwright test e2e/tracker-timers.spec.ts` passes.
