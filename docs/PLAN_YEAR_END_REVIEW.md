# Plan: Year-End Review

An offline-first, celebratory **Year in Review** recap built from the baby's on-device SQLite log—no server call or model required—with a shareable summary.

## Goals & Principles

- **Offline-first & private:** Everything is computed on-device in TypeScript from `childEvents`; nothing leaves the phone unless the parent taps **Share**.
- **Works with any amount of data:** Handles a full year of logs, a partial year (e.g., newborn born mid-year), or an empty state gracefully.
- **Follows Calendaby standards:** Types in `*.model.ts`, pure domain logic in `src/domain/`, `modern-web-guidance` checked before UI work, and `npm run check` green after every phase.

## What the Review Covers

For a selected calendar year (defaulting to the current year, or the most recent year with events):

1. **Year at a Glance:** Total entries logged, active days tracked, first & latest log dates in the year, and top caregivers (`loggedBy`).
2. **Sleep:** Total sleep hours, daytime naps count, longest single sleep stretch (duration + date), and daily average.
3. **Feeding & Pumping:** Total feeds, total bottle volume (`oz` or `mL` matching `unit`), total nursing minutes, and total pumped volume.
4. **Diapers:** Total changes with wet / dirty / both counts.
5. **Activities & Custom Trackers:** Total active minutes, top activity type, and totals for active custom trackers.
6. **Growth, Milestones & Vaccines:** Weight/length/head change from first to latest measurement in that year, milestones marked **Yes**, and vaccines recorded.
7. **Highlights:** Longest consecutive logging streak (days), busiest month, and a formatted plain-text **Share** summary (`src/share.ts`).

## Phases

### Phase 1 — Domain Aggregation & Share Text
- **Files:** `src/domain/yearReview.model.ts`, `src/domain/yearReview.ts`, `src/domain/yearReview.test.ts`
- **Scope:**
  - `availableReviewYears(events, now)`: returns years that have at least one event, newest first.
  - `buildYearReview(input)`: pure aggregation for a single calendar year (respecting local timezone boundaries, open sleep sessions, `schedule` day/night split, `unit`, and `activityTypes`).
  - `formatYearReviewText(review, baby, unit)`: concise shareable recap text.
- **Success criteria:**
  - Unit tests cover empty events, year-boundary sleep sessions (Dec 31 23:00 → Jan 1 06:00), `oz`/`ml` conversion, growth delta, streak calculation, and share text.
  - `npm run check` passes.

### Phase 2 — Interactive Year-in-Review UI
- **Files:** `src/ui/yearReview.model.ts`, `src/ui/YearReview.tsx`, `src/App.css`, `src/ui/YearReview.test.tsx`
- **Scope:**
  - Run `modern-web-guidance` before writing UI/CSS.
  - Render inside a `Sheet` (or dedicated view) with:
    - Year selector (when multiple years have data).
    - Story-card deck with **Prev / Next** controls and **"View all"** toggle so parents can either step through cards or read everything on one scrollable page.
    - **Share recap** button wired to `src/share.ts`.
  - Respects `prefers-reduced-motion`, dark/light palettes, and `320px`/`360px` mobile viewports.
- **Success criteria:**
  - Component tests verify card rendering, empty-year fallback, and year switching.
  - `npm run check` passes with 0 lint/quality warnings.

### Phase 3 — App Wiring, Discovery & E2E
- **Files:** `src/App.tsx`, `src/ui/Analytics.tsx`, `src/ui/Profile.tsx` (optional shortcut), `e2e/year-review.spec.ts`, `docs/STATUS.md`
- **Scope:**
  - Add a **"Year in Review"** button/card in [src/ui/Analytics.tsx](file:///c:/store_work/calenbaby/src/ui/Analytics.tsx) (and optionally a seasonal December/January Today banner when logs exist).
  - Wire the `yearReview` sheet in [src/App.tsx](file:///c:/store_work/calenbaby/src/App.tsx) passing `childEvents`, `schedule`, `unit`, `activityTypes`, `trackers`, `growthRef`, and `share`.
  - Add Playwright test `e2e/year-review.spec.ts` covering opening the review, stepping through cards, and closing.
  - Update `docs/STATUS.md`.
- **Success criteria:**
  - `npm run check` passes.
  - `npx playwright test e2e/year-review.spec.ts` passes at mobile viewport (`360px`).
