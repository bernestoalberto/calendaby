# Plan: better logging flows and your own day

Owner's 13 notes on the Log screen and Today, plus teaching the existing agent the new logs. Five phases; each is handed over uncommitted, the owner tests and commits before the next starts. Every phase passes `npm run check`, adds a `whatsNew-vN` entry and updates `docs/STATUS.md`.

Revised 2026-12-21 against what phase 1 actually built. Changes to the original plan are marked **Revised**.

## Decisions (open questions answered by default)

- Night feeds do not wake the baby: the auto-wake skips the night hours (night start to day start).
- Last sleep and Next nap merge into one Sleep card.
- The custom 24-hour day is per phone first; sharing it needs a server deploy and comes after.
- Phases run in order, 1 to 5.

## Phase 1: quick fixes (built, not committed)

| Item | Status | Where |
| --- | --- | --- |
| 1 Solids example text, "Tags & notes" title | Done | `src/ui/LogCards.tsx` |
| 2 Bottle maximum 12 oz / 360 mL | Done, **revised**: the maximum is a per-phone setting (Profile > Quick picks & goals, keys `feedMaxOz` and `feedMaxMl`, seed `feedMax-v1`), default 12 oz / 360 mL, at most 13 oz / 400 mL because a saved entry stops at 400 mL | `src/domain/feedMax.ts`, `src/ui/feedMaxContext.ts` |
| 3 Diaper colour and consistency | Done, **revised**: the two lists (`stoolColors`, `stoolTextures`) are per phone, not shared like the other Quick picks lists, because sharing a new list needs the server to know it. Barrier cream and Blowout are no longer seeded; existing phones keep them (a seed cannot tell them from tags a parent typed) | `src/domain/options.ts`, `src/ui/logDrafts.ts` |
| 3 Red-flag note for black, red or white stool | Done, **revised**: the existing blood/mucus flag did not match colours, so a new cited flag `stool-colour` was added (seed `redFlags-v2`, also in the backend seed) | `src/knowledge/red-flags.seed.ts`, `src/ui/stoolFlag.ts` |

Done-when check:

- Stepper reaches 12 oz / 360 mL: unit tests only (`feedGuidance.test.ts`, `editDrafts.test.ts`); not tried in the browser.
- A dirty diaper offers colour and consistency and saves them in the note ("Yellow, Seedy, Rash. …"): unit test (`logDrafts.test.ts`); the chips were not tried in the browser.
- Barrier cream and Blowout kept on an existing install: store test (`store.test.ts`).

Found while checking the plan against the code: the jaundice flag matches the word "yellow", so the first version showed "call the pediatrician" for yellow seedy poop in babies under 2 months. Fixed (the diaper form looks only at the stool flag) with a test first (`src/ui/stoolFlag.test.ts`).

Known limit: if a household already shares an edited diaper tag list, a sync can bring the two retired tags back on a phone.

Not followed: the work ran on `main`, not branch `claude/project-thread-xfj4fq`, and without the orchestration plan and code review (`packs/calendaby-dev`). Run `code-reviewer` and `quality-reviewer` over the phase 1 diff before committing.

## Phase 2: feeding flow (built)

Status 2026-12-21: item 6 (feed wakes baby, `feedWake.ts`), 5 (Breastfeeding tab with Nursing | Pumping, pump timer, typed nursing minutes), 9 (Activity timer; `logTimers` setting, its own map beside the tracker timers rather than reusing them) and 10 (Last pump card, `todayCards-v9`) are built. Item 11, the Sleep card (`todayCards-v11`), is built: last sleep, the running sleep, the Sleep or Wake button and the predicted nap in one full-width card. The Next nap card is gone from Today, and the widget keeps its Next nap tile when there is room. Browser tests: `e2e/breastfeeding.spec.ts` and `e2e/today-cards.spec.ts` (320 px).

Items 5 Breastfeeding with a pumping timer, 6 feeding wakes the baby, 9 Activity timer and manual entry, 10 Pump card, 11 Sleep card merge.

- The Log tab `breast` is relabelled Breastfeeding with a new `uiChoice` label-rename seed (like `appointmentsName-v1`); the `pump` tab row is disabled by a seed, never deleted.
- The pump and activity timers reuse the custom-tracker timers (`src/domain/trackerTimers.ts`) so they survive leaving the screen.
- **Revised:** the auto-wake writes a sleep `end` at the feed's start only when that time is in the day hours of `src/domain/schedule.ts`; a test covers a 2 AM feed, which does not wake the baby.
- The Pump card and the merged Sleep card are new `today_card` rows in a new seed; the 4-card limit (`MAX_DASHBOARD_CARDS`) stays.

Done when: a bottle saved while asleep in the day ends the sleep, and one at night does not; pump and activity timers survive leaving the screen; an earlier nursing session can be typed in; a browser test covers the Breastfeeding switch at 320px.

## Phase 3: health (built)

Temperature used option A (the `track` kind, no server change): seed `temperatureTracker-v1`, fever note from `feverNote`. The prescription course is per phone (setting `medCourses`, `src/domain/medCourse.ts`) and its reminders are one-off alerts for every dose left, up to the last day, for every baby (at most 120 at a time, the soonest first). This replaces the repeating reminders below: an Android repeating alarm has no end date, so it would go on asking for doses after the course unless the app was opened. No new column and no 20-reminder cap problem. A course said in Say it opens a "Start this course?" sheet and starts only when the parent confirms (`e2e/course-confirm.spec.ts`). Only the quick-log path shows the fever note.

Item 4 temperature and a prescription course.

- **Revised, temperature storage:** the original plan said "a number entry, no server change". A new event kind would be refused by the current server (`BabyEvent` schema) and stay held back on the phone. Use an existing kind instead (a built-in number tracker, `track`, seeded as Temperature), or, if a new kind is chosen, deploy the server before the APK. Decide before building.
- A logged temperature is checked with the existing fever flags (the pattern already reads "100.4 F" and "38.5 C") against the baby's age.
- **Revised, prescription reminders:** the Routines reminders are capped at 20 per phone, and a 10-day course at 4 a day would need 40. Schedule one daily reminder per time of day (at most 4) and cancel them when the course ends, which needs an end date on reminders (a new column).
- Today shows "Day 3 of 10, next dose 2:00 PM, with food" until the course ends.

Done when: a temperature shows in the Timeline in °F or °C; a 10-day course logs dose 1 and schedules a reminder for each dose left, none after day 10; Today shows the day and the next dose.

## Phase 4: your day and photos (built, not tried on a phone)

Items 7 custom 24-hour day and 8 photos on notes.

- The day boundary ("Count the day from") is a per-phone setting read by Today's totals, the handoff brief and the widget totals.
- **Revised, photo storage:** a photo inside the event body (up to 400 KB) would be downloaded again on every pull and sent with the latest 500 events to the agent. Store note photos in their own server table, referenced by id from the event (like `household_photo`), fetched only when shown, and never sent to the model. Server deploys before the APK.

Done when: with the day set to 7 to 7, a 6 AM feed counts in yesterday's totals; a note photo reaches the second phone in `backend/sync.test.ts`; an agent request built from events with photos contains no image data.

## Phase 5: the agent (built, not tried on a phone; the model-driven WebMCP eval was not run)

Item 12: teach the existing agent the new logs.

- Offline parser: "temp 100.4", "yellow seedy poop", "pumped 15 min", a past nursing session, and a medicine course.
- **Revised:** the red-flag screen must not treat "yellow" poop as jaundice (the lesson from phase 1); the capture eval gets that case.
- New tools `getMedCourses` and `getTemperatures`; photos on notes are never sent to the model.

Done when: "temp 100.4" and "yellow seedy poop" log offline with no jaundice note; the stub-model test answers "what day of the antibiotic are we on" from `getMedCourses`; the capture and WebMCP evals stay at or above their baseline.

## Other work done alongside phase 1 (not part of this plan)

- Feedback form in Profile > Help improve Calendaby (`sendFeedback`, Turso `feedback` table, `npm run feedback`).
- Shared store setup no longer fails when two server instances start together (`migrate()` in `backend/household.ts`), seen 3 times in production. Sync on the owner's phones is still reported as not working; waiting on the Family card's sync line from both phones.
- Plan for opt-in new-feature push notifications, never on iPhone browsers (`docs/PLAN_REMINDERS_BACKGROUND.md`).
