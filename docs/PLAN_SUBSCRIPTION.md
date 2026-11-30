# Plan: subscription with a 3-day trial

Status: phase 1 (server entitlement) built 2026-11-30; phases 0 and 2 to 5 not started. Decisions below were made by the owner on 2026-11-30.

## Decisions

1. **Google Play owns the trial.** The 3 days are a free-trial offer on the subscription in Play Console, with eligibility "New customer acquisition". Google then refuses the trial to any Google account that already had this subscription, so "one trial per account" needs no ledger of ours. The server only reads state from the Play Developer API.
2. **When it ends, logging stays free and the extras lock.** Logging, Timeline, the handoff and the Today screen always work and nothing is ever deleted (SPEC: never lose data, work offline). Locked: see "What is paid" below.
3. Terms: Play's own "grace period" is the retry window after a failed renewal. It is not the 3-day trial. In this plan "trial" means the free-trial offer and "grace" means Play's payment retry.

## What is paid (default, change in the `features` table, rule 9)

Paid: family sharing and sync, the assistant (Ask and Agent), insights, Gmail and Calendar import. Free: logging, Timeline, Today, handoff, growth and milestone screens, vaccine record, notifications on the phone. The owner can change this list; it is a `paid` flag per feature in the on-device `features` table, not a constant.

## How entitlement works

- The phone buys through Google Play Billing and sends the `purchaseToken` to `POST /api/backend/verifySubscription` (Clerk session required).
- The server asks Google (`purchases.subscriptionsv2.get`), then stores `entitlement(user_id, product_id, state, expires_at, auto_renewing, updated_at)` plus the token in Turso. The token is a secret and never goes back to the phone. The server acknowledges the purchase (Play refunds unacknowledged purchases after 3 days).
- The buyer's Clerk user id goes to Play as a hashed `obfuscatedExternalAccountId`, so a token cannot be replayed from another Calendaby account.
- States that unlock the extras: trial, active, canceled-but-not-yet-expired, in grace period. Locked: on hold, paused, expired, none.
- Real-time developer notifications (Pub/Sub push to a backend route) keep the row current between app opens. The route checks Google's signed token and still re-reads the subscription from the API rather than trusting the message.
- The phone caches `{state, expiresAt}` and trusts it until `expiresAt` plus a short offline margin, so a parent without signal is not locked out. Gating applies only to the paid features above, never to logging.
- Family: a household is entitled when any member has an entitled subscription (default; owner can change). The server answers `getEntitlement` for the caller's household.
- **The restrictions apply to Android and the web app (decided 2026-11-30).** iOS is not in scope yet. Enforcement is on the server, not in the screens: `/api/agent`, the sync routes (`backend/sharing.ts`, `backend/household.ts`) and the Gmail and Calendar routes check entitlement for the Clerk user and answer 402 with `{error: 'Subscription required'}` when it is missing. The browser, the PWA and the Android shell all hit the same routes, so a locked feature cannot be reached by editing client code. The screens only explain the lock. Free logging stays on the device and needs no check.
- **Subscribing happens in the Android app only (decided 2026-11-30).** Play Billing does not run in a browser. The entitlement is keyed to the Clerk user, so a subscription bought on Android unlocks the same account on the web. The web shows "Subscribe in the Android app" with the Play link instead of a buy button. A web-only parent therefore needs an Android phone to subscribe.
- iOS needs its own plan (StoreKit) before it ships.
- Signed out or no Clerk key (local dev, tests): nothing is gated, as with `CLERK_SECRET_KEY` today.

## Honest limits

- Google decides eligibility per Google account. Someone who makes a new Google account can get another trial. Play also applies its own abuse checks. We do not try to out-guess that with device ids.
- "Delete all my data" erases our copy only. It cannot cancel a Play subscription; the screen must say so and link to Play's subscription settings. Google still remembers the trial, so the ledger problem does not come back.

## Phases

### 0. Play Console (owner, by hand)

- [ ] Create the subscription product and a base plan (monthly, auto-renew). Add a free-trial offer, 3 days, eligibility "New customer acquisition".
- [ ] Link a Google Cloud service account with Android Publisher access; add license testers.
- [ ] Set up Pub/Sub for real-time notifications (can wait until phase 4).
- Success: a license tester sees the trial price line on a test build.

### 1. Server entitlement (no model, no network in tests)

- [x] Turso `entitlement` table in `backend/` with its SQL in named constants; Zod schemas for the request and for the Play response (rule 4).
- [x] `verifySubscription` and `getEntitlement` routes behind a `PlayClient` seam with a stub for tests (rule 3).
- [x] Env: `PLAY_SERVICE_ACCOUNT_JSON`, `PLAY_PACKAGE_NAME`, `PLAY_PRODUCT_ID` in `.env.example`; none in git.
- [x] A shared `requireEntitlement` check in front of the paid routes, so web, PWA and phone are held to the same rule.
- Built: `backend/entitlement.ts` (routes, gate), `entitlementState.ts` (rules), `entitlementTypes.ts` and `playTypes.ts` (interfaces), `play.ts` (Google client), `sharedStore.ts`. Gate is on only when all three `PLAY_*` are set, so deploying this locks nobody until Play exists. Paid routes: importAppointments, listCalendar, createInvite, pushChanges, pullChanges, syncSettings and `/api/agent`. Not verified against real Play: the acknowledge URL and the trial state (a trial reads as `active`).
- Success: tests cover trial, active, canceled, grace, hold, expired, a token for another user rejected, a replayed token, and "household entitled when one member is".

### 2. Gating in the app

- [ ] `paid` column on `features` (schema bump, seed that never overwrites a stored choice), read by Profile, tabs and Ask buttons.
- [ ] One `useEntitlement()` hook with the cached state; locked features show a short card with the terms, not a dead button.
- Success: unit tests for every state; signed-out and no-Clerk-key still ungated; logging works in every state, offline included.

### 3. Purchase flow on Android

- [ ] Choose the Billing plugin (rule 8: maintained, size, licence, Capacitor 8 on Android). Candidates to check, not chosen yet.
- [ ] Subscribe, restore purchases and "Manage subscription" (link to Play) in Profile.
- [ ] Before the buy button: price, trial length, automatic renewal, when billing starts, what the trial includes and how to cancel, localized, plus a dismiss button (see "Play policy checklist"). The Android app has no link or button to a web checkout.
- Success: with a license tester on the Play test track, trial starts, the extras unlock, and cancelling in Play locks them after expiry.

### 4. Real-time notifications

- [ ] Pub/Sub push route with token check; each message triggers a re-read from the API.
- Success: tests for renewal, cancel, hold, recover, refund; unknown package or token ignored without error output.

### 5. Wrap-up

- [ ] Privacy policy lines (purchase token, subscription state, hashed account id kept on the server).
- [ ] `STATUS.md`, `ARCHITECTURE.md` and `.env.example` updated; `npm run check` green.
- Changing the Android build (billing library, permissions, versionCode) affects the live Play test track, so flag it in the commit message.

## Open

- Web checkout is deferred. A processor such as Stripe would let a web-only parent pay, but its trial would need our own ledger of who already had one (Google cannot see it), which the Play-owned decision above avoids. Revisit if web-only parents turn out to matter. The Android app must never show a web checkout for a digital feature (Play payments policy; check the current wording).

## Play policy checklist (read 2026-11-30)

Sources: Subscriptions (answer/9900533), the Payments policy (answer/9858738, section 2 and 4) and the policy announcement of 2026-10-29 (answer/18100766).

- Digital features sold inside a Play app must use Play Billing (Payments, section 2). A web checkout therefore cannot be linked from the Android app: section 4 bars buttons, links, messaging or sign-up flows that lead users to another payment method. The web page that says "Subscribe in the Android app" points to Play, which is the allowed direction.
- Before the user enrols, the screen must state the trial length, the paid price and billing period, that it renews automatically, how and when the trial turns into a paid plan, what the trial includes, and how to cancel. All of it localized (language and currency), with no extra tap needed to see it.
- Do not give the product a name like "Free Trial" or "Try Premium - 3 days for free"; the policy lists such names as misleading. Do not show the trial more prominently than the price that follows.
- Show a clear dismiss button so the parent can keep using the free parts without subscribing (matches the free-logging decision).
- Profile must have a way to cancel: a link to Google Play's Subscription Center. Missing it is a listed violation.
- After cancelling, access stays until the end of the paid period (our "canceled but not yet expired" state).
- Not found on these pages: whether a trial can repeat (decided by Play's offer eligibility, see Decisions), expiry and retry timing, and whether a subscription bought on the web may unlock the Android app. We do not do the last one, so the question does not arise. Trial and retry behaviour is in the Play Billing developer docs; read them in phase 1.
- Not read: the AI/agentic-purchase guidance (answer/10281818). We have no purchases made by the assistant, and the plan keeps it that way.

## Not done / not verified yet

Nothing here has been tried against Play. Phase 3 wording still needs a final check against the live policy before release.
