# Timeline day view and custom trackers

## Context

The owner wants to view any day on the Timeline, with a color per day, and custom tracking that goes beyond "a named activity in minutes". The Timeline today only steps one day at a time. Custom activities can only be added, stay on one phone, and only tummy time has a goal.

Owner decisions:

- Pick any date. Colors by weekday, on the date bar, the 24-hour map card and the timeline line.
- Measure types, per-tracker goals and history, rename/hide/reorder, one-tap on Today.
- Customize name, icon, color, units and quick values, built-ins included.
- Trackers are shared between both parents.

**Defaults I chose (say if any is wrong):**

- A tracker's measure type (minutes, count, number, done) is fixed once created. Built-ins stay minutes.
- Which trackers are pinned to Today is per phone. Definitions are shared.
- Goals apply to minutes and count. "Done" is a daily yes/no. "Number" (e.g. temperature) shows the latest reading, no goal.
- Removing a tracker only hides it for good. Past entries keep their names.
- The tummy goal stays in the existing shared `tummyGoal` setting.

## How we work

Run each phase through `/orchestrate` (AGENTS.md): tests first, `modern-web-guidance` before UI work, `npm run check` at the end. Write `docs/PLAN_TRACKERS.md` first, keep `docs/STATUS.md` current, record the sync decision in `docs/ARCHITECTURE.md`. No commits or pushes: the owner gets the commands.

## Step 0: clear the editor warnings (behaviour unchanged)

- `src/ui/Activity.tsx:28`: `days.at(-1)`, handling `undefined`.
- `src/ui/Activity.tsx:42`: make the spacing after the icon span explicit.
- `src/ui/Activity.tsx:52`: native `<progress className="progress">` as in `src/ui/TotalsCard.tsx:50`; `max={Math.max(1, goalMin)}`, keep an accessible name.
- `src/domain/store.ts:714`: fallow false positive (`src/state/reminders.ts:72` calls it). Move `ReminderWriter` from `src/state/reminders.model.ts` to a domain `.model.ts` and declare `SqliteEventStore implements` it. If still flagged, a one-line `fallow-ignore-next-line` with the reason.

## Phase 1: day picker and weekday colors (app only)

- **Existing bug to fix:** past days show zero totals. `Timeline.tsx` passes `Math.min(next, now)` to `summarizeDay` (`summary.ts:39`), which takes that midnight as the day's start. Use `Math.min(next - 1, now)`; failing test first.
- `src/domain/dayPick.ts`: parse `YYYY-MM-DD` as a local date; empty input ignored; future clamped to today.
- `Timeline.tsx`: tapping the date pill opens a native date input (`max` today, `showPicker()` with fallback); a 48px "Today" button on other days; state is `picked | null` so "today" follows midnight. Reuse `startOfDay`, `addDays`, `localDay`.
- `src/index.css`: seven `--day-N` / `--on-day-N` tokens for light and night, selected by `data-weekday`, away from the feed/diaper/sleep hues and not repainted by the accent. Contrast cases in `src/palette.test.ts`.
- `src/App.css`: apply to `.date-pill`, the map card border and `.thread::before`.
- New `e2e/timeline.spec.ts`.

## Phase 1b: every component's option lists come from the database

Owner request: the Timeline filter options, and the same kind of list in every component, come from the on-device database (rule 9). Covers the bottom bar, Log tabs, Timeline filters, logging and edit choices, Appearance choices and Analytics ranges. Built after Phase 1 is verified and before phase 2; details come from the planner and its reviewer.

Also in scope (owner, same day): `MAP_SCALE` in `src/ui/Timeline.tsx`, the 24-hour map labels, stored by hour so each keeps its position. A named constant is not enough for configuration: re-check every "stays in code" item against that.

Standards review of Phase 1 added these to the re-check: `WAKE_WINDOW_MAX_MS` (`timelineItems.ts`, and the 8 h limits in `outlook.ts` and `predictions.ts`, via `timingConfig.ts`); the Timeline filter-to-kind mapping and its feature gate; the stat tiles and map legend; `RECENT` and `HISTORY_DAYS` in `Activity.tsx`; whether the weekday colours stay theme tokens.

**Goal (owner, 2026-12-05): all configuration in the components and the app comes from the database**, not only option lists: thresholds, timings, defaults, limits and labels too. Starting values exist once, in seeds. Every exception is listed with its reason for the owner to accept.

### Phase 1b, first batch: Timeline filters and 24-hour map labels

Table `ui_choice(grp, value, label, hint, icon, features, sort, enabled, PK(grp, value))`, schema 20 to 21. `features` is comma-joined and any-of. Files: `choiceStore.ts` (SQL, load, Zod parse), `choices.model.ts`, `choices.ts` (rules), `choices.seed.ts`, `useChoices`, `choiceIcons.ts`.

- Seed `uiChoices-v1` holds only `timelineFilter` and `mapScale` and is frozen once built. Each later batch gets a new seed id.
- `timelineFilter` values are validated against `TimelineFilter`; `mapScale` values are integer hours 0 to 24 (empty and non-numbers dropped). Test both.
- `all` is restored from the seed row if its row is disabled or invalid. A group with no enabled valid row uses the seed rows in memory.
- Map labels are positioned at hour / 24 in CSS (0 anchored left, 24 anchored right), checked at 320px.
- Steps: A model, migration, seed (update `CURRENT_VERSION` in `reminderStore.test.ts`, add a 20 to 21 test); B rules, load, wipe; C1 hook, icons, App wiring and a test that a database label reaches the UI; C2 Timeline filters; C3 map labels; C4 browser tests and full checks.
- Filter-to-event-kind matching stays in code: it is behaviour.

### Configuration batches after the first one (from the inventory, not yet reviewed)

1. Wire up seeded timing keys that nothing reads: `napWindDownMin`, `visitLeaveLeadMin`, `calendarMarginMin`, `predictionLookbackDays`, `predictionMinSamples`, `insightsMinGapHours`, `insightsDailyHours`. Calendar margin differs: code 20, seed 30 (default: keep 20).
2. `predictionRules-v1`, `alertRules-v1`, `sleepRules-v1`: thresholds in predictions, outlook, analytics, reminders and sleep checks, each key with a validated range.
3. `dayDefaults-v1`, `viewWindows-v1`, `logInput-v1`, `themeDefaults-v1`.
4. `adviceCopy-v1`, `knowledge-v2`, `parserWords-v1`.
5. The remaining option lists.

Stays in code (owner may overrule): secrets and server settings, protocol and safety limits, notification ids, network retry mechanics, safety filters on model text, unit conversions, SQL, and interface copy such as error messages.

## Shared tracker design (phases 2 to 7)

- **Events:** minutes trackers keep writing today's `activity` event unchanged. Count, number and done write a **new kind** `track {trackerId, label, measure, value, unit?}`. Do not add a field to `activity`: older apps strip unknown fields, and their edits would erase the value for both parents. A new kind is skipped by older apps and re-fetched after they update.
- **Definitions:** a new `syncTrackers` route and a Turso table with one row per (household, tracker, field), so one parent's rename and the other's color change both survive. Older apps never call it.
- **Rule 9:** icons, colors and measure types are seeded database tables; code only keeps the id-to-SVG map and validation.

## Phase 2: server only

- `src/domain/trackerSync.ts` (+ `.model.ts`): Zod rules for fields `label, measure, unit, icon, color, quick, goal, state, sort`.
- `backend/household.ts`: new migration `household_tracker_field(household_id, tracker_id, field, value, updated_at, PK(household_id, tracker_id, field))`; add to account deletion; cap per household; `measure` insert-only.
- `backend/sharing.ts`: `syncTrackers`; add to `PAID_ROUTES` in `backend/entitlement.ts`.
- Tests: concurrent edits, wrong household, deletion, 402 gate.

## Phase 3: device model, sync, manage screen

- Schema 22: add `measure, unit, icon, color, quick, goal, state, pinned` to `activity_types`; tables `tracker_icon`, `tracker_color`, `measure_type`, `tracker_sync`. Seed `trackers-v1` never overwrites a choice and never marks anything to upload. Logic in new `src/domain/trackerStore.ts` (pattern: `reminderStore.ts`).
- `src/domain/sync.ts`: run tracker sync last; never overwrite an unsent field; handle household moves and account deletion; `App.tsx` reloads trackers after a sync.
- Existing custom activities are offered to the family without overriding it.
- `src/ui/Trackers.tsx` in the existing `Sheet`, opened from Activity: rename, icon, color, unit, quick values, reorder, hide/remove/restore.
- Replace hardcoded "Tummy time" and `DEFAULT_ACTIVITY_TYPES` defaults (`Activity.tsx`, `TotalsCard.tsx`, `handoff.ts`, `webmcp.ts`, `kinds.tsx`).

## Phase 4: measure types (deploy server before the APK)

- Add `track` to `src/domain/events.ts`.
- Update `kinds.tsx`, `duplicateEvents.ts` (two quick "+1" counts must not be refused), `logDrafts.ts`, `LogCards.tsx` (type asked when adding), `Activity.tsx`, `editDrafts.ts`, `EditFields.tsx`, `Timeline.tsx` (filter, icon, color), `handoff.ts`, `analytics.ts` (kind only, never values).
- Compatibility tests: an old schema skips and later re-fetches; an old server leaves it queued.

## Phase 5: goals and 7-day history

Generalise `activityDays` (`src/domain/activity.ts`) and the tummy card per tracker. Chart values readable as text; load `dataviz` first. Test day boundaries, DST, changed units.

## Phase 6: pinned trackers on Today

New card id `trackers` with seed `todayCards-v3`, shown only when something is pinned; `TrackersCard.tsx` on the `TodayCard` shell, using `quickLog` (has Undo). Check at 320 and 360px.

## Phase 7: capture and assistant

`parseLog` matches custom names only when no built-in rule did; `AgentRequest` carries a capped tracker list, treated as data; replaces the hardcoded types in `record_events`.

## Deploy order and risks

- Phase 1 any time. Phase 2 server first. Phase 4 web and server before the APK. Phase 7 server before the APK.
- Use `SKIP_ANDROID_INSTALL=1` on commits that need a deploy first: the post-commit hook installs the APK.
- Preview and Production share one Turso database; the migration only adds.
- Older apps do not show count, number or done entries until updated.
- Number readings such as temperature are sent to the assistant like other entries.

## Verification

Per phase, from PowerShell: `npm run check`, then `npx playwright test` (`-c playwright.tmp.config.ts` if port 5173 is taken). "Analytics opens" and "agent answers a baby question" already fail. The Android date dialog, two real phones and TalkBack need testing by the owner.
