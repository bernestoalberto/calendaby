# Plan: feeding buttons that fit the family

Status: built on 2026-12-22. Replaces the earlier "ask how the baby is fed" plan, which was dropped: no setup question and no ranking.

## Goal

The feeding buttons a parent uses come first, and a parent can hide nursing if their family never nurses.

## Change 1: follow the last feed

- When the app opens, the Log screen starts on **Breastfeeding** if the last milk feed was nursing, and on **Bottle** otherwise. Solids are ignored. After that it keeps the tab you pick, as today.
- On the Last Feed card, **Breast** comes before **Bottle** when the last milk feed was nursing.
- With no feed logged, everything looks as it does today.

No new data and no setting: it reuses `lastMilkFeedMethod` (`src/domain/solids.ts`), which the widget already follows.

## Change 2: pumping opens on pumping

Nursing and pumping share the Breastfeeding tab, and tapping it always shows Nursing, so a parent who pumps has to switch every time.

- The Breastfeeding tab shows **Pumping** when something has been pumped and that is newer than the last nursing feed. Otherwise it shows Nursing, as today.
- A running pump or nursing timer wins: the app opens Log on it. If both run, the one started last.
- A pump is not a feed. It does not change which tab the app opens on (unless its timer is running), the button order on Last Feed, or the next-feed prediction. So a parent who only pumps opens Log on Bottle, and one tap on Breastfeeding lands on Pumping.
- With Pumping turned off, everything is as today, except that a running pump timer stays visible until it is saved or cleared.
- The Last Pump card does not change: its button already opens Pumping.

## Change 3: a Nursing switch

A **Nursing** switch in Profile > Features, listed with Pumping, on by default.

| Nursing | Pumping | Breastfeeding tab | Breast button on Last Feed |
|---|---|---|---|
| On | On | Nursing and Pumping (as today) | Shown |
| On | Off | Nursing only (as today) | Shown |
| Off | On | Pumping only | Hidden |
| Off | Off | Hidden; Log starts on Bottle | Hidden |

- Turning it off hides buttons only. Past nursing entries stay in the Timeline, stats and edit screens, and the Say it box and assistant still log nursing if asked.
- With Nursing off, the home-screen widget's feed button opens Bottle.
- A nursing timer already running keeps the tab visible until it is saved or cleared, so it is not lost.
- The switch is per phone, like every Features switch. It is not shared, so no server change or deploy is needed.

## Data

New seeds in `src/domain/seeds.ts`; shipped seeds are not edited.

- `nursing-switch-v1`: the `nursing` row in `features`.
- The same seed sets the `breast` Log tab's `features` to `nursing,pumping`, so it shows when either is on (the existing "any of" rule in `src/domain/choices.ts`).
- A `whatsNew` entry announcing the switch (`docs/PROCESS.md`).

## Phases

Each is built tests first and ends with `npm run check` passing.

1. **Follow the last feed.** `src/App.tsx`, `src/ui/LastCards.tsx`.
   Done when: after a nursing feed, a reopened app starts Log on Breastfeeding and lists Breast first; after a bottle, Bottle; a later solids entry changes nothing; with no feeds it matches today.
2. **Pumping first.** `src/ui/Logger.tsx`, `src/ui/LogCards.tsx`, `src/App.tsx`.
   Done when: after a pump, tapping Breastfeeding shows Pumping; after a later nursing feed, Nursing; with a pump only ever logged, Pumping; a running timer is where Log opens after a restart; a pump changes neither the button order nor the prediction.
3. **Nursing switch.** `src/domain/seeds.ts`, `src/ui/LastCards.tsx`, `src/ui/LogCards.tsx`, `src/ui/Logger.tsx`, `src/App.tsx`. Start with `modern-web-guidance`.
   Done when: each row of the table has a test; a phone upgraded from the current build has Nursing on and looks unchanged; a running nursing timer is never hidden.
4. **Tell people.** `whatsNew` entry, `docs/SPEC.md`, `docs/STATUS.md`, app guide.
   Done when: a browser test turns Nursing off and checks the Log tabs and the Last Feed card.

## Check afterwards

Ask Play testers: "Did the app put the wrong feeding button first?" If they say yes, or the first day feels cluttered, revisit.
