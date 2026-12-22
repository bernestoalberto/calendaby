# Plan: ask how the baby is fed

Status: proposed and refined on 2026-12-22, not built.

## Goal

Ask once how the family feeds the baby, and in which order of use, then put the matching buttons first. Nothing is locked away: every way of logging stays reachable.

## Decided

- One answer per family for now. One per baby can follow if families with differently fed children ask for it.
- The ticked methods are ranked, most used first.

## The question

1. **How is your baby fed?** Tick all that apply: Nursing, Pumped milk, Formula. Two or more is a mix ("hybrid"), so there is no separate choice for it.
2. **Which do you use most?** Only when two or more are ticked.
3. **And next?** Only when all three are ticked.

Plain radio buttons, no dragging. **Skip** keeps the app as it is today. Answering logs nothing and gives no feeding advice.

## When it is asked

| Who | Where |
|---|---|
| New install | A sheet before the "What's new" tour |
| Existing users | A card on Today with **Answer** and **Not now**; never a pop-up |
| Parent joining with an invite | Not asked: the answer arrives with sync |
| Changing it later | Profile > Baby > Feeding |

## What the answer changes

The first in the ranking decides where logging starts. The rest decide which other buttons show, in order.

| First | Last Feed card | Log screen starts on | Bottle amounts start on |
|---|---|---|---|
| Nursing | **Breast** before **Bottle**, showing which side is next | Breastfeeding, nursing timer | The next ranked milk |
| Pumped milk | **Bottle** before **Breast**; pump button added | Bottle | Breastmilk |
| Formula | **Bottle** before **Breast** | Bottle | Formula |

| Only these ticked | What is left out of the card (still reachable from Log) |
|---|---|
| Nursing | Bottle amounts and the milk type switch |
| Formula | **Breast** button and the milk type switch |
| Pumped milk | **Breast** button and the milk type switch |

Examples of a mix:

- **Nursing, then formula:** Breast first, with bottle amounts below starting on Formula.
- **Pumped milk, then nursing:** Bottle amounts on Breastmilk, pump button, then Breast.

Rules:

- A parent's own choices win: a rearranged or switched-off card, or a fixed milk type in quick-amount settings, is never changed.
- After the first logged bottle, the milk type follows the last one, as today.
- The Last Pump card already appears once something is pumped, so it needs no change.
- Turning Pumping off in Features still hides everything about pumping.
- Totals, predictions, reminders, solids and the home-screen widget (which follows the last feed) do not change.
- The assistant is told the ranking, so its answers fit.

## Data

- One shared setting, `feedingMethods`: the ranked list, for example `nursing,formula`. Empty means not answered. It goes in `SHARED_KEYS` (`src/domain/sharedSettings.ts`) with one validator used by phone and server.
- "Not now" is a setting that stays on the phone.
- A new seed `feedingMethod-v1` adds a `feeding_method` table: id, label, hint, Log tab, milk type, card buttons. Screens read it, so no list is written into them (rule 9). Shipped seeds are not edited.
- A `whatsNew` seed announces it, with a `data-tour` target on the Profile field.

## Phases

Each is built tests first and ends with `npm run check` passing.

1. **Store it.** Seed, setting, validator, sync.
   Files: `src/domain/seeds.ts`, `sharedSettings.ts`, `store.ts`, `backend/sharing.ts`.
   Done when: a phone upgraded from the current build keeps its data and has no answer; an answer set on one phone appears on the other; unknown or repeated values are refused; an older app still syncs.
2. **Ask it.** Sheet, Today card, Profile field. Start with `modern-web-guidance` for the form.
   Done when: a new install is asked once; Skip and Not now do not ask again; a joining parent is not asked; it works by keyboard and screen reader at 320 px in light and night.
3. **Use it.** Last Feed card, Log starting tab, assistant context.
   Files: `src/ui/LastCards.tsx`, `src/ui/Logger.tsx`, `src/App.tsx`, `src/agents/remote.ts`.
   Done when: every table row and both examples have a test, and a skipped answer looks exactly as today.
4. **Tell people.** `whatsNew` entry, `docs/SPEC.md`, `docs/STATUS.md`, app guide.
   Done when: a browser test goes from a fresh install through a single method and a mix.

## Release order

Deploy the server before the app update reaches phones, or it will refuse the new setting.

## Risk

The browser tests start from a fresh install, so the new sheet would cover them like the welcome tour did. `e2e/fixtures.ts` must skip it in the same change.
