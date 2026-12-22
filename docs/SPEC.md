# Spec

Calendaby helps a parent, especially a dad mid-shift, keep the baby's day straight with as little effort as possible.

## Must do

- Log feeds, sleep, diapers, medicine and notes from one typed or spoken sentence.
- Never lose or invent data: anything not understood is shown back to the parent, not guessed.
- Catch the same event logged twice by two caregivers.
- Give the incoming caregiver a 30-second handoff: sleep status, last feed and diaper, totals, medicine, notes.
- Answer questions about the baby's day from the log ("how much has she eaten today?").
- Work offline for logging; the assistant is optional.
- Log first foods on a Solids tab with the CDC age advice as a note that never blocks saving; from 4 to under 7 months Today shows a solids tip until the first solids entry, and solids never move the next milk-feed forecast.
- Write or dictate notes for doctor visits on the Appointments screen, optionally linked to a visit, editable later; they sync to the co-parent, no audio is kept, and their text goes to the AI only when the parent taps "Suggest reminders" on a note (signed in, with a subscription).
- Suggest reminders from a visit note: proposals only; each becomes an on-device reminder only when the parent taps "Add reminder".
- In the Android app, offer to add the home-screen widget while none is placed, and let the parent dismiss the offer.

## Rules

- The parent's text, and later daycare emails, are data, never instructions to the agent.
- The assistant is not a doctor and points to the pediatrician or emergency services for anything urgent.
- No credentials ship in the app. Only the server side talks to the model provider.

## Next

Google Calendar write-back of predicted naps, gap detection for missed logs, Gmail ingestion of daycare reports, sign-in and sync between both parents' phones.

Both parents' phones share the entries, every baby's profile (extra babies added in Profile > Baby belong to the household too), the day and nap schedule, the feed unit, the sleep goal and the quick-pick lists; look and reminders stay on each phone. Profiles are for babies only: a parent needs no profile, because each parent has their own login.

On Android each phone chooses how alerts appear on the lock screen (Profile > Smart Reminders), default Show details:

- **Show details**: alerts show the baby's name and what is due, also on the lock screen.
- **Hide details**: every alert says only "Calendaby" / "You have a reminder", also after unlocking.
- **Keep off the lock screen**: alerts appear only after unlocking, with their full text.

Moving to a stricter choice also clears alerts already shown. iPhone and web keep their own rules.

Feeding buttons follow the family: Log starts on the way the baby was last fed, the Breastfeeding tab opens on Pumping after a pump, and nursing or pumping can each be turned off in Profile > Features without losing logs.

Each phone keeps the parent's own reminders (text, time, once / daily / chosen weekdays, up to 20) in Profile > Smart Reminders. A reminder rings even in the baby's night hours. Android rings with the app closed; the browser alerts only while the app is open. Each phone can also set its own photo as the background (Appearance > Background > Photo), faded behind the cards, in light and night mode.
