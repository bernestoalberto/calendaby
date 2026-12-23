# Plan: wider Gmail search for health appointments

Approved by the owner on 2026-12-22: the wider search itself, the consent text and the privacy policy wording below.

**Goal:** Gmail import can also find therapy, pharmacy, dental and caregiver health appointments, only for people who turn it on. Everyone else keeps today's import.

**Already done:** email text is escaped, AI providers that collect data are refused, and logs hold no private text.

## Rules

- **Who it is for:** each appointment gets an optional `who`: `baby`, `caregiver` or `unknown`. Missing means baby (rows from the old search). A value outside the list becomes `unknown`. The model must never guess.
- **Old app versions** drop `who` and would show a caregiver's visit as the baby's. `listAppointments` returns caregiver and unknown rows only when the client sends `?everyone=1`. The filter sits in the route loop in `backend/app.ts`, not in the operation, because the assistant calls the operation directly and needs every row.
- **Caregiver and unknown visits are private to the person:**
  - Alert titles are "Appointment tomorrow", "Appointment in 2 hours" and "Time to leave for an appointment". The body has the time and, if there is one, the clash line. No title, provider, location, baby name or last feed.
  - If any newly found item is caregiver or unknown, the notification says "Found appointments in your email" and "Open Visits to review them."
  - No "Add note" button, because notes are shared with the household.
  - Visit prep shows the leave-by line only.
- **Badges:** Baby, Caregiver or Health (unknown).
- **Assistant:** never records a caregiver's or unknown appointment, or email or calendar content, as a baby event. This is a prompt rule, not a guarantee.

## Search (only with consent)

- Query A is today's query, unchanged, up to 20 messages. Query B's new ids follow, up to 30 in total. Ids are merged before any message body is fetched.
- Query B: `newer_than:90d`, without promotions, social, forums and veterinary mail, and with one word from each group:
  - appt, booking, booked, session, visit, consultation, reminder, confirmed
  - "physical therapy", "occupational therapy", "speech therapy", therapist, pharmacy, vaccine, vaccination, immunization, doctor, dentist, dental, obgyn, prenatal, postpartum, lactation, midwife, ultrasound, "urgent care"
- The words are data: a `gmail_query_term` table in the health-term files.
- **Prompt:** health appointments for the baby or a caregiver, with `who`. A pediatric, well-child or child vaccination appointment is `baby`. Skip promotions, receipts, refill and shipping notices, veterinary mail and pharmacy pickups with no time.
- **Duplicates:** a new item is dropped only when `startsAt`, `who` and the title are equal, and the providers are equal or at least one is empty. Twins at one clinic and time with different titles are both kept. This also applies within one batch. Items without a time are never merged.
- Messages already stored are skipped where possible. This is not a promise: the server database on Vercel is temporary.

## Consent

- Stored in the shared database: `gmail_consent(user_id, version, agreed_at)`. Deleting the account removes it.
- The server checks it on every import, manual or automatic. No row, an older version or an unreachable store means query A and today's prompt.
- A "Wider health search" switch on Visits turns it on, after the text below, and off. Nothing is selected in advance, and "Not now" keeps it off.

Approved text:

> **Find more health appointments?**
>
> Calendaby can also search your Gmail for therapy, pharmacy, dental and other health appointments, for your baby and for you or another caregiver.
>
> Calendaby searches when you connect Gmail, when you tap Sync Gmail, and automatically when you open or return to the app (about every 30 minutes at most while it stays open). Our server sends the sender, subject, date and text of matching emails to OpenRouter and its AI model provider to find appointments. Some matches will not be appointments. They can contain health information, yours or someone else's, and can be sent again on later checks.
>
> We keep the appointment details, not the email. We only allow AI providers that do not collect your data. You can turn this off at any time. Turning it off stops new wider searches. Items already found are kept until you delete your data.
>
> [Privacy Policy] [Turn on] [Not now]

## Privacy policy (step 4)

Approved wording. In `public/privacy.html` it replaces the "Google Calendar & Gmail (Optional)" item. Publish it only once the block on data-collecting AI providers is deployed, and set the effective date to the day it is published.

> **Google Calendar & Gmail (Optional):** Only if you connect your Google account. Access is read-only. We may store a Google refresh token on our server so we can read your Gmail and Calendar for you.
>
> **Gmail appointments:** Calendaby searches when you connect Gmail, when you tap Sync Gmail, and automatically when you open or return to the app (about every 30 minutes at most while it stays open). It searches the last 90 days of mail for appointments. The sender, subject, date and up to 4,000 characters of each matching message are sent to OpenRouter and its AI model provider. Messages that are not health appointments can match, and messages can be sent again on later checks. If you turn on Wider health search, the search also covers therapy, pharmacy, dental and other health appointments for your baby or a caregiver, up to 30 messages. If you turn on Wider health search, we store that choice, the version of the text you agreed to and the time, under your account. We do not keep the message. We store the appointment's title, provider, location, time, who it is for and its status, on our server and your device.
>
> **Calendar:** We read all events on your primary Google Calendar for the period shown, including their locations, to pick out health appointments and check for nap clashes. We do not store them.
>
> **Assistant:** To answer your questions it can run any search of your Gmail, read your Calendar and see your imported appointments. What it retrieves is sent to OpenRouter and its AI model provider.
>
> Calendaby's use and transfer of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements. We do not sell it, use it for advertising or use it to train general AI models.

In the "AI Assistant & Insights" item, the sentence about stripping becomes:

> From your vaccination record, lot numbers, clinic locations and vaccine notes are stripped before any request is sent to the AI model.

## Steps

| # | Step | Commit |
|---|---|---|
| 1 | `who`, and the `?everyone=1` filter with the client that sends it (built) | 1 |
| 2 | Alert, notification and visit prep wording (built) | 1 |
| 3 | Badges, and no "Add note" for caregiver or unknown (built) | 1 |
| 4 | Privacy policy wording, approved by the owner (built) | 2, live before step 7 |
| 5 | Consent storage and routes on the server (built) | 2 |
| 6 | Wider search, prompt, duplicates and assistant rule (built) | 2 |
| 7 | Consent text and switch in the app, what's new, docs (built) | 2 |

Step 6 must also:

- reword the `listAppointments` tool description in `agent/google.ts` to mention `who` (it still says "the baby's doctor appointments")
- add the assistant's prompt rule, with a test
- add the app-guide text (the what's-new entry comes with the switch in step 7)

Nothing can produce a caregiver or unknown visit until step 6, so commit 1 changes no wording for anyone today except the badge.

## Done when

1. Someone who has not turned it on gets exactly today's search and prompt.
2. Old app versions never receive caregiver or unknown visits.
3. No caregiver or unknown detail appears in an alert, a notification or a shared note.
4. Every message today's query finds is still read.
5. `npm run check` passes, and the owner has tried it with a real Google account.

## Known limits

- Pharmacy pickups without a time do not appear.
- A partner's appointment emailed to you is imported as yours.
- Today's basic import has no in-app notice that emails go to an AI model. Pausing it until each person accepts one is the owner's open decision.
- Gmail access is a restricted scope, so a public launch needs Google's verification.
