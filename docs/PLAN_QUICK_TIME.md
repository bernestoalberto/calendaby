# Plan: fewer taps to set a time, and standard Today cards

Checked against the code on 2026-12-02. Commit 1 is built with the default for each open decision and is in. Commit 2 is built; unit tests and the build pass, but the full browser run has not been confirmed yet. The owner has not committed it yet, and neither has been tried on a phone.

## Why
Setting a time takes too many taps. On Log it is "Adjust Time", the field, a date and a time. Most corrections are "a few minutes ago" or "earlier today", so the date should not need picking.

Separately, the quick-button row repeats what the Today cards show. `PLAN_FEEDBACK.md` already says cards replace it; commit 2 finishes that.

| Case | Before | After |
|---|---|---|
| Log, "15 min ago" | Adjust Time, field, date, time | one chip |
| Log, exact time today | Adjust Time, field, date, time | time field, pick |
| Edit an entry's time | field, date, time | time field, pick |

## Open decisions
Each has the default the build uses unless changed.

| # | Question | Default |
|---|---|---|
| 1 | Where the Log time control sits. The first draft kept it in the sticky save bar; `PLAN_FEEDBACK.md` phase 3 moves the time to the top of the form ("pick the time up front"). | Top of the form. It satisfies both, and chips in the sticky bar would cover about a third of an 800 px screen with the nav. The save bar keeps only the Save button. |
| 2 | "Ago" chips on the Edit sheet. | None. "5 min ago" counts from now and would move an old entry to the present. |
| 3 | A time-only edit keeps the entry's day, so changing a start from 11:50 PM to 12:10 AM can leave a wake-up before its sleep. The Edit sheet checks neither today. | Refuse end at or before start when the sheet holds both halves, reusing `sleepTimeProblem`. The one-half case and the 13 h warning stay in `PLAN_FEEDBACK.md` phase 3. |

## Commit 1: set a time

### Step 1: `src/domain/when.ts`
The tests are written; they fail only because the module is missing.

- `type When = { ago: number } | { clock: string } | { at: number }`. Null means now.
- `resolveWhen(when, now, { day?, notAfter? })` returns a timestamp, or undefined for an empty or impossible clock time.
  - `ago`: `minutesAgo` from `sleepWhen.ts`.
  - `clock` ("HH:MM"): that time on `day` (default today). Later than `notAfter` (default now) plus 1 minute means the day before. Step back with `setDate`, not 24 h, for clock changes.
  - `at`: unchanged.
- Add a test for the 1-minute slack, which the file does not cover yet.

### Step 2: `src/ui/WhenField.tsx`
- Optional chips (`Now`, then "N min ago") in a labelled group, `type="button"`, `aria-pressed`.
- `<input type="time">` with "today", "yesterday" or the date beside it, so a guessed day is visible.
- The input shows the typed text while a clock time is chosen, and the resolved time otherwise. A half-cleared field must stay empty, not jump back on the next clock tick.
- "Another day" swaps in the `datetime-local` field.
- An unreadable time disables Save and shows an error (`role="alert"`). It never falls back to now, which `Logger.tsx` does today (`|| nowMs()`).
- Chips wrap and are at least 48 px tall. Use a modifier class: `.presets` is also the bottle amounts and activity durations, which stay as they are.

### Step 3: the four screens
- **Log** (`Logger.tsx`): remove `adjust`, `time` and "Adjust Time". Chips come from `lists.sleepAgo`. "Ago" is resolved when Save is pressed. `reset()` returns to Now.
- **Nursing**: a picked time overrides `nursing.at`. Today the field is shown but ignored. Untouched, it shows and saves the stopwatch's start.
- **Add a past sleep**: "Woke up" has chips and a time field. "Fell asleep" is a time field only, resolved with `{ day: wake, notAfter: wake }`, so an overnight sleep needs no date. It starts empty, so Save stays off until it is picked.
- **Sleep/Wake sheet** (`SleepWhen.tsx`): the one-tap chips still save at once. Only "Or pick the time" becomes `WhenField`, without chips. The Save button says "yesterday" when it applies. `sleepTimeProblem` still validates.
- **Edit sheet** (`EditSheet.tsx`): time field on the entry's own day, with "Another day". An untouched time is `{ at: e.at }`, so it keeps its seconds (today they are dropped on save). Decision 3 applies here.

### Step 4: wording and docs
- `options.ts`: label `sleepAgo` "Minutes ago", with a hint covering both uses. Id and stored values do not change, so no migration or seed.
- `STATUS.md`: the new time control and why.

### Done when
- `when.test.ts` passes.
- New `e2e/when.spec.ts`, on a fixed page clock so it does not depend on the time of day: log a diaper 15 minutes ago with one chip and see that time in the Timeline; change it with the time field; add an overnight sleep with times only; pick a time on nursing and see it saved; an edit that puts wake-up before sleep is refused.
- At 400 px nothing scrolls sideways, on Log and in both sheets.

## Commit 2: standard Today cards, no quick row

### Card shell: `src/ui/TodayCard.tsx`
Four parts in this order: logo (`.round-icon` in the card's tone), title (one `h3` size, optional badge), body, actions (buttons at least 48 px, wrapping, pinned to the bottom; no footer when there are none). It passes through the section look, `role` and `aria-label`.

| Card | Actions |
|---|---|
| Last Feed | Bottle, Breast |
| Last Diaper | Log diaper |
| Last Sleep | Sleep or Wake (opens the "when" sheet) |
| Last Medicine | Log medicine |
| Next Nap (all four states) | Sleep or Wake |
| Log reminder | Log a feed, Log a diaper, All quiet |
| Sleep log needs a look | Review |
| Growth | Growth & milestones |
| Vaccines | Vaccination record |
| Today's Totals | Full stats (when Analytics is on) |
| Coming up | Ask the coach (when the agent is on) |
| Handoff | Share handoff, Ask the agent (when on) |
| Insight (`InsightCards.tsx`, also on the Growth screen) | Got it |

The Say-it box stays as it is: it is an input bar. The four "Last" cards stay two to a row. Pump, Play and Note are logged from the Log tab.

### Removal
- `QuickRow`, the `quick` card and their CSS, including the section-look rules near the end of `App.css`. `QuickKind` loses `pump` and `activity`.
- `quick` in `cardOrder.ts`, `Rearrange.tsx` and `SECTIONS` in `theme.ts`. A saved order or style that mentions it is already ignored. `theme.test.ts` uses `quick` as its example section; move it to another.
- The `lastCards` switch: these cards are now the way to log, so they cannot be hidden. A parent who had turned it off will see them again.
  - Schema v16 deletes the stored row, with the SQL in a named constant.
  - Also remove it from `DEFAULT_FEATURES`. This edits a shipped seed, which `seeds.ts` forbids for additions; here the migration covers phones that already ran it.

### What this replaces in `PLAN_FEEDBACK.md`
- Cards are not themselves buttons; their action buttons log. This replaces phase 2's "tap a card to log".
- Last Feed has both Bottle and Breast, which replaces decision 7.
- Its progress table still calls the agent-events and appointments fixes uncommitted; `7890622` looks to cover them.

Gingham and the feed, diaper and sleep colours stay in its phase 1.

### Done when
- Written first and seen failing: a stored `quick` is dropped from the card order; a v15 database loses its `lastCards` row on opening.
- New `e2e/today-cards.spec.ts`: no quick row; each logging action opens the right logger or sheet; no sideways scroll at 400 px. The existing specs still pass.
- Install screenshots retaken (`npm run screenshots`).
- `PLAN_FEEDBACK.md` progress and `STATUS.md` updated.

## Every commit
- Run `modern-web-guidance` before the HTML, CSS and browser work. The first draft used `forms` and `accessibility`: nothing needed a fallback.
- No new dependency.
- `npm run check`, run from PowerShell. Baseline on 2026-12-02 (Vitest only): 449 tests pass in 57 files, and `when.test.ts` fails to load until `when.ts` exists. The "reading 'config'" failure in `STATUS.md` did not happen; correct that line.
- `npx playwright test`. The two known limits are in `AGENTS.md`.
- Not covered by any of this: the Android time picker and TalkBack on a real phone. Try those by hand.
- The owner tests and runs `git commit`; commit 2 starts after commit 1 is in.
