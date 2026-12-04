# Next work: plans

Written 2026-12-03. Order agreed with the owner: sleep alert fix, comma decimal fix, `App.tsx` split, notifications. Each plan below includes the changes its reviewer asked for. Findings marked "from reading the code" have not been reproduced.

## 1. Sleep alert lost at app open

**Status:** being built.

**Bug (from reading the code):** the sleep problem check in `src/App.tsx` runs before reminders, notification permission and feature switches have loaded. A problem already there at open is marked as announced and never notified.

**Fix:**

- A browser test in `e2e/sleep-checks.spec.ts` reproduces the bug first.
- The decision moves to a pure function in `src/domain/sleepAnnounce.ts`, with unit tests. It does nothing until the three settings have loaded.
- `NotificationAccess` moves to `src/notifications.model.ts`.

**Unchanged:** with reminders off, permission not granted or the feature off, a problem is still marked without a notification. Switching reminders on later does not announce old problems. Problems already marked by the bug stay marked.

## 2. Comma decimals

**Status:** reviewed, waiting for fix 1 to finish.

**Bug:** `6,2 kg` records 2 kg, because the comma splits the text into two entries.

**Fix** (`src/agents/capture.ts`): before splitting, turn a decimal comma into a dot, only when all of these hold:

- the whole number is `digits,1-2 digits` (a leading list comma is allowed, as in `cm,6,2 kg`);
- a measure unit follows (ml, oz, kg, lb, cm, inch and their spellings);
- the number does not follow `at`.

The reviewer's change: the first draft would have broken `fed at 3:30,90 ml`, `6.5,2 oz`, `at 3,5,90 ml` and `1,2,3 oz`, which must keep today's result.

**Known limits:**

- `weighed at 6,2 kg` still records 2 kg, because `at` marks a time.
- `fed twice 2,3 ml` will read as 2.3 ml.
- `1,000 ml` is not converted.
- `1.5 hours` and `1,5 hours` are still read wrongly (older bug, separate fix).

**Second part, a safety gap:** a temperature typed as `38,5 C` raises no fever warning. `src/knowledge/red-flags.ts` will accept the comma.

## 3. Split App.tsx

**Status:** planned and reviewed. The planner still has to revise the slices before building starts.

**Store:** our own, on React's `useSyncExternalStore`. No new dependency. SQLite stays the source of truth, and the store is a read cache seeded from it at start.

**Layout:**

- `src/state/`: store, loading, settings, logging, calendar, insights, assistant, alerts and derived values.
- `src/shell/`: effects, top bar, navigation, one container per screen, overlays.
- `App.tsx`: opens the database and puts the parts together.

**Order:**

1. Browser tests that capture today's behaviour.
2. Navigation and overlay components, derived values and alert decisions.
3. The store itself.
4. One state area at a time, moving its state, loading and actions together.
5. One screen at a time, with Today and Profile each on their own.
6. Docs.

**Reviewer's conditions:**

- Write down which imports `state/` may use, and move shared types out of `ui/` first.
- The move must not allow a sync to start while data is being deleted; add a test.
- Selectors return stored values, never new objects.
- Name the new store so it is not confused with the database store.
- List each effect's dependencies and compare them by hand.

**Not covered by browser tests:** calendar and Gmail, sync, notifications, widget actions and delete-all. These need unit tests and a check on a phone.

**Later, as separate goals:** `domain/store.ts`, `ui/Profile.tsx`, `ui/LogCards.tsx`, `ui/Timeline.tsx`.

## 4. Notifications

**Status:** planned and reviewed ("approve with changes"). Plugs into the alerts module from plan 3.

**Owner decisions:**

- The lock screen shows baby details by default. On Android each phone can change it (Profile > Smart Reminders > On the lock screen: Show details, Hide details, Keep off the lock screen), stored in `lock_screen_choice` and the per-phone `lockScreen` setting.
- The baby's night hours silence notifications, except visit "leave now" and "in 2 hours".
- No daily limit.
- No alerts for the other parent's entries while the app is closed.

**Reviewer's conditions:**

- Keep the fixed ids 101 to 108; hash only appointments into a safe range and clean up the old 1000 to 1059 ids.
- Do not reschedule notifications that have not changed, and drop times in the past.
- Set quiet-hours rules per kind of notification.
- Keep a sent record only for immediate alerts.
- Delete-all also removes delivered notifications.

## Found along the way, not yet scheduled

- At app open the AI insights check runs before the feature switches load, so it could call the AI or notify with the feature off (from reading the code).
- New appointment alerts have a similar, narrower timing problem (from reading the code).
- Tuning values (3 and 7 day spans, minimum counts) still need to move into the database with a seed.
