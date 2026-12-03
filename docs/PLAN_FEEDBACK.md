# Plan: parent feedback round

## Context
Feedback (three screenshots in `C:\Users\berne\Downloads\calendaby feedback` plus notes): the Today screen is busy, cards need clearer separation, colours that identify Sleep/Diaper/Feed, a user-chosen order, sleep entry that catches wrong times, parent-set wake windows and day/night times, and a home-screen widget.

Decisions already made: cards replace the quick-button row; the "TIMR" note means pick the time up front; over 13 h warns but allows saving; wake windows are per nap; Android widget last, iOS later.

First step of the build: save this as `docs/PLAN_FEEDBACK.md` with the success criteria below. One phase per commit; the owner commits.

## Phase 1: Look
- Light gray and white gingham page background, CSS gradients only, in `src/index.css`. Dark mode stays plain.
- New theme field `background: 'gingham' | 'plain'` (default gingham) in `src/domain/theme.ts`, with a control in `src/ui/Appearance.tsx`.
- New colour tokens for feed (pastel green), diaper (light gray) and sleep (pastel blue) in all three palette blocks of `index.css` (the dark palette is duplicated). Replace the current sage diaper and lilac sleep use on Today, Timeline icons and Log, so a colour means one thing everywhere. A user's section colour still must not change these three.
- Card separation: thin border plus the existing `--shadow`, so the gray diaper card reads against the gingham.

Done when: the three cards show their colours in light and night modes, text contrast is at least 4.5:1, and "plain" restores a flat background.

## Phase 2: Today layout, tap to add, rearrange
- Remove the status pill and the quick-button row (`Today.tsx:101-167`, `QuickRow`), their CSS, and the `status` and `quick` entries in `SECTIONS` (stale saved styles are already dropped safely).
- The Say-it box goes to the top.
- Feed, Diaper, Sleep and Medicine cards are always shown and are buttons: tap opens that logger (`onQuick`), Sleep opens the existing `SleepWhen` sheet (`onToggleSleep`). Each shows a "+" and has a clear accessible name. The Sleep card carries the status that the pill showed ("Awake 2h" / "Asleep 40m"). Pump, Play and Note are reached from the Log button.
- Default order: Say-it, log reminder, Feed, Diaper, Sleep, Medicine, Next Nap, then the rest as today.
- Rearrange: a "Rearrange cards" button turns on a mode with a drag handle (Pointer Events, `touch-action: none` on the handle only) and Move up / Move down buttons for keyboard and TalkBack. No new package.
  - One 2-column grid: small cards take one column, others two, so a single ordered list covers everything.
  - New `src/domain/cardOrder.ts`: parse the stored value with Zod, merge with the defaults (new cards appear, unknown ids are dropped), move. Stored in `settings.todayOrder`, on this phone only, with "Reset order".
  - Feature switches still decide what shows; hidden cards keep their place.

Done when: order survives a restart; works by touch, mouse and keyboard; each card logs on tap; no sideways page scroll at 400 px.

## Phase 3: Sleep entry checks and time up front
- One rule in `src/domain/sleepWhen.ts`: a sleep over the limit (setting `longestSleepHours`, seeded 13) returns a warning, separate from the blocking errors. The screens show it with "Save anyway".
- Apply it in:
  - `SleepWhen.tsx`, including "Just now", which skips all checks today.
  - Logger "Add a past sleep".
  - `EditSheet.tsx`: it has no sleep checks at all. Pass in the paired start/end, block future times and end before start, warn over 13 h.
- `sleepIssues.ts`: flag completed or still-open sleeps over the same limit (now 18 h and 14 h). Entries from voice, the assistant or the other phone are flagged, never changed.
- Logger: move "Logged at … / Adjust Time" from the bottom bar to the top of the form, so the time is chosen first (all tabs that use it).

Done when: a failing test for the EditSheet and "Just now" gaps is written first, then passes; 13 h exactly is silent, 13 h 1 min warns.

## Phase 4: Day/night times and wake windows
- Shared settings (both caregivers see them), edited in the Profile > Baby card:
  - `dayStart`, `nightStart` (`<input type="time">`, defaults 07:00 and 19:00, day must be before night).
  - `wakeWindows`: minutes before nap 1, nap 2, nap 3 and bedtime; blank means automatic.
  - `napLength`: usual nap minutes; blank means automatic.
- New `src/domain/schedule.ts`: parse these, `isDaytime`, and which window applies. Bedtime window applies when the next nap-slot time would fall at or after night start minus one nap length; otherwise the window for the count of day naps so far.
- Pass the schedule into every current user of the fixed hours: `analytics.ts` (`dailyStats`, `napForecast`), `outlook.ts`, `predictions.ts`, `notifications.ts`, `logReminder.ts`, `sleepIssues.ts`, and the hardcoded 19/5 label in `Timeline.tsx:209`. Remove the three copies of `isDaytime`. Parent-set values win over the log and age norms, and the Next Nap card says "Your window".
- Totals show day sleep and night sleep separately, and `summarizeDay` counts only daytime sleeps as naps.
- Agent: send the schedule with the `/api/agent` request (Zod-validated) so `getPredictions` and `getOutlook` use it.
- Compatibility: the current app rejects a settings reply containing an unknown key. The new app sends the keys it understands in `syncSettings`; the server returns only those (the original four if none are sent). The new app ignores unknown keys. **Deploy the server before the apps.**

Done when: changing night start moves a sleep between day and night totals; a set window moves the predicted nap and its notification; two phone databases sync the schedule (`backend/sync.test.ts`); an old-style request gets only the old keys.

## Phase 5: Android home-screen widget
- Resizable widget (Android handles dragging and placing it): last feed, diaper and sleep as clock times, in the card colours; tapping one opens the app at that logger.
- A small in-repo Capacitor plugin in `android/`: the app writes a snapshot to SharedPreferences after each change and refreshes the widget; the plugin hands the tapped action to the web app, checked against a fixed list. No new package.
- Times only update when the app writes (an entry from the other phone appears after the app next syncs). iOS is a later plan.

Done when: the debug APK builds, and on a real phone the widget adds, updates after logging, and each tap lands on the right logger.

## Every phase
- Run the `modern-web-guidance` skill before HTML/CSS/browser work (drag and drop, buttons as cards, time inputs).
- Keep e2e selectors working or update them with the change (specs that use the quick buttons or status pill). Add an e2e for tap-to-log and rearrange.
- Update `docs/STATUS.md`; SQL in named constants; defaults seeded, never overwriting a stored choice.
- `npm run check`, then check Today by hand at phone width in light and night. STATUS notes `npm test` has failed to load files here; confirm it runs before relying on it, and report if it does not.

## Found along the way, not in this plan
- `api/agent.ts` writes every request's events into one server database with no user column, so a warm server could mix different families' events in answers. Worth fixing soon, separately.
- The server computes day/night in its own time zone (probably UTC), so assistant answers about night sleep may be off even with the new schedule.

---

# Build detail (checked against the code, 2026-12-02)

Where this section and the text above differ, the difference is listed under "Open decisions".

## Progress
| Step | State |
|---|---|
| Decision 5: agent events | Done, in `7890622`. |
| Decision 8: appointments | Done, in `7890622`. |
| Phase 2 | Built 2026-12-02: Say-it on top, status pill gone, rearranging, and (through `PLAN_QUICK_TIME.md` commit 2) the quick row removed, `lastCards` retired (schema v16), new screenshots. Cards are not buttons: their own buttons log, which replaces "tap a card to log", and Last Feed has Bottle and Breast, which replaces decision 7. Unit tests and the build pass; the full browser run has not been confirmed yet. Committed in `cac531c` and `de5066c`; not tried on a phone or with TalkBack. |
| Phase 1 | Done, in `721cc1a`. Not tried on a phone. |
| Phase 3 | Built 2026-12-02: the over-limit warning with "Save anyway", the `longestSleepHours` setting and its field, and the same limit in the data checks. The time-up-front part and the paired-edit refusal were already done by the quick-time work. Committed in `fca90c4`; not tried on a phone. |
| Phase 4a | Built 2026-12-03: `dayStart`, `nightStart`, `wakeWindows` and `napLength` added to `SHARED_KEYS` with Zod rules, `schedule-v1` seed (`settings` only), and server-first `keys` filtering in `syncSettings` (`LEGACY_SHARED_KEYS` default for old clients; client sends `SHARED_KEYS`, ignores unknown keys, fails fast on malformed known keys). Unit and two-phone sync tests pass. Committed in `82fc98d`; deploy server before apps; not tried on two real phones. |
| Phase 4b | Built 2026-12-03: `src/domain/schedule.ts` (single `isDaytime`, wake window & bedtime selection), wired as a required `schedule` argument through `analytics.ts`, `outlook.ts`, `predictions.ts`, `notifications.ts`, `logReminder.ts`, `sleepIssues.ts`, `summary.ts`, `Timeline.tsx`, `Today.tsx` (`NapCard`, `TotalsCard`, `ComingUpCard`) and `App.tsx`, plus Profile > Baby schedule editor and day/night totals split. Committed in `82fc98d`; not tried on a phone. |
| Phase 4c | Built 2026-12-03: optional Zod-validated `schedule` (`ScheduleInput`) on `AgentRequest`, sent from chat and insights calls (`src/App.tsx`), and Decision 1 timezone shift in `agent/agent.ts` so `getPredictions` and `getOutlook` use the parent's schedule and wall-clock offset regardless of server timezone (plus `Z` offset fix in `localTime`). Unit and stub-model tests pass. Committed in `82fc98d`; deploy server before apps; not tried with a live model. |
| Phase 5 | Built 2026-12-03: `src/domain/widgetSnapshot.ts`, `src/widget.ts`, `App.tsx` & `wipe.ts` wiring, plus native Android `WidgetPlugin.java`, `CalendabyWidgetProvider.java`, `MainActivity.java`, light/night XML resources (parity-tested in `src/palette.test.ts`), manifest receiver, and `versionCode 2`. Unit tests, `npm run check`, `cap:sync`, and Gradle debug APK build pass. Committed in `82fc98d`; not tried on a real phone or with TalkBack. |

## Baseline
- `npx vitest run` passed before any change (56 files, 431 tests) when run from `C:\store_work\calenbaby`. The "reading 'config'" failure STATUS mentions reproduced from a Git Bash `cd /c/store_work/calenbaby` and not from PowerShell, so it looks tied to how the folder path is entered. Correct the STATUS line in phase 1.
- Playwright was not run while planning. `e2e/app.spec.ts` "Analytics opens" and "agent answers a baby question" have the known limits in `AGENTS.md`.
- No current e2e spec uses the quick buttons or the status pill, so phase 2 only adds specs.

## Open decisions
Each has the default the build will use unless changed.

| # | Question | Default |
|---|---|---|
| 1 | Phase 4 sends the schedule to the server, but `dailyStats`, `outlook` and the forecasts read hours in the server's zone. A 19:00 night start would be applied as 19:00 UTC. | Fix inside phase 4: in `agent/agent.ts`, shift event times by the difference between the parent's offset (in `now`) and the server's before computing, and shift results back. DST changes inside the window are ignored. |
| 2 | Cards become the way to log, but the `lastCards` switch can hide them, and the `last` section style (own colour, solid fill) can repaint them. | Retire the `lastCards` switch. The `last` section keeps corners only; fills come from feed, diaper and sleep. Medicine uses the neutral surface. |
| 3 | The bedtime rule needs a nap length when `napLength` is blank and there is no history. | 60 minutes. |
| 4 | The three `isDaytime` copies disagree: `notifications.ts` counts all of 19:00 to 19:59 as day, the others do not. | Day ends at night start. Feed and diaper alerts stop being sent in the 7 pm hour. |
| 5 | `api/agent.ts` can mix families' events (see above). | Fix first, as its own commit, before phase 4 adds more family data to that request. |
| 6 | Where the parent edits `longestSleepHours`. | Profile > Quick picks & goals, kept on the phone. |
| 7 | Bottle and Breast are separate Log tabs, but Today gets one Feed card. | It opens the tab matching the last feed (breast opens Breast, otherwise Bottle). The Log tabs switch between them. |
| 8 | Imported appointments have no user column either: `/api/backend/listAppointments`, `setAppointmentStatus` and the assistant's `listAppointments` tool reach every user's rows on the same server instance. | Fix now, as its own commit after decision 5. |

## Appointments fix (decision 8)
- Failing test first in `backend/appointments.test.ts`: user B can neither list nor change user A's imported appointment. A matching case in `agent/agent.test.ts` or `agent/google.ts` tests for the assistant tool.
- New table keyed by user and id (the old `appointments` table has no owner, so it is left unread; the next Gmail sync imports again). Same rule in the in-memory fallback in `backend/db.ts`. SQL in named constants.
- Import, list and status require a signed-in user and use that user's id. `googleTools` gets the user id with the Google access.
- "Delete all my data" also removes that user's appointment rows.
- The `recordEvents` and `listEvents` routes still read one unowned table. The app calls neither; remove them from the HTTP routes unless something outside the app uses them (the dev-server smoke test calls `listEvents` and would move to another route).

Done when: the new tests fail before the change and pass after, `npm run check` passes, and STATUS drops "not user-scoped".

## Phase 1: Look
1. Tokens `--feed`, `--on-feed`, `--diaper`, `--on-diaper`, `--sleep`, `--on-sleep` in the light block and both dark blocks of `src/index.css`. `[data-accent]` must not redefine them.
2. `--sage` also means success and awake (badges, progress, "Live"). Change only the places that mean diaper or sleep: `.round-icon` on Today and Log, Timeline `.thread-dot`, the 24-hour map segments, ticks and legend.
3. `background` in the `Theme` schema with `.catch('gingham')`. `themeVars` adds `data-bg="plain"` only for plain, so the default theme still yields nothing.
4. Gingham on `body`, switched off for plain, `data-theme='dark'` and system dark.
5. Tests: `theme.test.ts` for the new field; a test that reads `index.css` and checks 4.5:1 for each token pair in all three palette blocks (this also catches the two dark blocks drifting apart).

## Phase 2: Today layout
1. `src/domain/cardOrder.ts` and its test first. Ids: `sayIt, logGap, feed, diaper, sleep, med, nap, insights, sleepIssues, growth, vaccines, totals, comingUp, handoff`. Small: `feed, diaper, sleep, med`.
2. Move up and down act on the visible neighbour. A hidden or empty card keeps its stored place, otherwise a press would appear to do nothing.
3. `Today.tsx`: split the cards into components and render from the ordered list. Reorder the DOM, not CSS `order`, so Tab and TalkBack follow what is seen. Keep focus on the pressed button after a move.
4. A card button holds only spans (no headings or nested buttons). In rearrange mode it is not clickable.
5. Medicine card shows even with no medicine logged.
6. Remove `QuickRow`, the pill, `status` and `quick` in `SECTIONS`, and their rules in `App.css` (including the section-look rules near the end of the file).
7. `e2e`: tap each card, rearrange by keyboard, reload and check the order, check width at 400 px.
8. Retake the install screenshots (`npm run screenshots`); the manifest shows the old Today.
9. Retiring `lastCards` (decision 2) needs more than removing it from `features.ts`: phones already have the row, so a migration deletes it, or Profile keeps showing a switch that does nothing.
10. An odd number of small cards between wide ones leaves a half-width gap. Accept it; the parent chose the order.

## Phase 3: Sleep entry
1. `sleepWhen.ts` returns errors and the warning separately. Compare whole minutes, so "Just now" does not warn at 13 h and a few seconds.
2. The tests run without a DOM. So the failing tests come in two layers: Vitest for the rule, Playwright for the "Just now" and EditSheet wiring. Both fail before the change.
3. EditSheet can be opened with only one half of a sleep. Pass the partner time in from `App.tsx` using `sleepSessions`.
4. Seed `sleepLimit-v1` (`since: Infinity`, `INSERT OR IGNORE`). Pass the limit into `sleepIssues`, replacing `LONGEST_STRETCH_H` and `OPEN_TOO_LONG_H`. `DAY_TOTAL_H` stays.
5. "Save anyway" resets whenever the time changes.
6. The "N min ago" chips in `SleepWhen.tsx` save straight away, like "Just now". All of them go through the warning; the chosen time then waits for "Save anyway".
7. The length checked is end minus start. For a new fell-asleep with no wake-up yet, it is now minus start, so picking yesterday by mistake also warns.

## Phase 4: Schedule and wake windows
Split into three commits: 4a settings and sync, 4b predictions and totals, 4c assistant.

**4a. Settings and sync**
- Add `dayStart`, `nightStart`, `wakeWindows`, `napLength` to `SHARED_KEYS` with rules in `sharedSettings.ts`. Values stay within the 60-character cap, and 8 keys fit the 10-change cap.
- `syncSettings` input is a `strictObject`, so an old server refuses the new `keys` field and the whole sync fails. This is why the server goes first.
- Seeds write `settings` only, never `shared_setting`, so a phone's defaults cannot overwrite the family's values.
- Preview and Production share one Turso database, so values saved while testing a preview reach real households that match.

**4b. Predictions and totals**
- `schedule` is a required argument, so the type check finds every caller. Also covered, beyond the list above: `outlook.ts` `tonight` and the bedtime window (18:00 to 22:59 becomes night start minus 1 h to plus 4 h), the same window in `predictions.ts`, `sleepCheckAlert`, and the 4 pm "Tonight" line in `Today.tsx`. Defaults must give today's results, apart from decision 4.
- A set window must predict with no history: `napForecast` currently returns nothing under 3 gaps.
- Outlook gets a basis `set` (note "Your window", one time rather than a range) and it must not trigger the "Typical ranges for age" line.
- When the bedtime window applies, the card and outlook say Bedtime, not Next Nap, and only one bedtime item is listed. Naps after the third use the automatic window.
- A set `napLength` also drives the expected wake-up and the "still asleep?" check.
- Add the schedule to the memo and notification effect dependencies in `App.tsx`, or a change will not reschedule alerts.
- `summarizeDay` returns day and night minutes; show them on Today totals and the Timeline stat row.

**4c. Assistant**
- Optional `schedule` on `AgentRequest`, sent from both the chat and insights calls. An old server ignores it.
- Decision 1, with a test that sets a non-UTC offset.

## Phase 5: Widget
- Register the plugin in `MainActivity` before `super.onCreate`. Handle a tap both on cold start (held until the web app asks) and in `onNewIntent` (the activity is `singleTask`).
- Immutable `PendingIntent`s; the action is checked against `feed`, `diaper`, `sleep` on both sides.
- "Delete all my data" must also clear the widget snapshot. Today's wipe would leave it on the home screen.
- A bare clock time from yesterday reads as today. Add the weekday when it is not today, and let the widget redraw periodically so this changes after midnight.
- Light and night colours in `res/values` and `res/values-night`.
- Raise `versionCode` before the next Play testing upload.

## Order and release
One commit per row. Each ends with `npm run check` and STATUS updated; the owner tests and commits before the next starts.

| # | Commit | Deploy | Check by hand |
|---|---|---|---|
| 1 | Agent events per request (decision 5) | Server | none |
| 2 | Appointments per user (decision 8) | Server | Gmail sync, confirm one |
| 3 | Phase 1: look | App | Light, night, plain |
| 4 | Phase 2: Today layout | App | 400 px, touch drag, TalkBack, restart |
| 5 | Phase 3: sleep entry | App | "Just now" and edit past 13 h |
| 6 | Phase 4a: settings and sync | Server first, then app | Two phones |
| 7 | Phase 4b: predictions and totals | App | Move night start, set a window |
| 8 | Phase 4c: assistant | Server, then app | Ask about tonight |
| 9 | Phase 5: widget | App (raise `versionCode`) | Real phone |

STATUS lines that go out of date: Feature switches and "Feed, diaper, sleep first" (phase 2), the sage and lilac colours under Appearance (phase 1), the sleep limits in Known gaps (phases 3 and 4).
