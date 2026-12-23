# Plan: subscription with a 3-day trial (Monthly & Annual, Play + PWA Stripe)

Status: phase 1 (Play server entitlement) built 2026-11-30; phase 1b (Stripe backend) built 2026-12-07. Phases 0 and 2 to 5 not started.

## Decisions

1. **Plans & trial:** Monthly (`$7.99/mo`) and Annual (`$59.99/yr`), both with a **3-day free trial**.
2. **Google Play owns Android trials; we track Stripe trials.**
   - On Android, the 3 days are a free-trial offer on the subscription in Play Console, with eligibility "New customer acquisition". Google refuses repeat trials per Google account, and one `PLAY_PRODUCT_ID` holds both `monthly` and `annual` base plans.
   - On the PWA (Stripe), `trial_period_days: 3` is granted on Checkout only if `stripe_trial_used` is false for the caller's Clerk `user_id` in Turso.
3. **When it ends, logging stays free and the extras lock.** Logging, Timeline, the handoff, Today, Activity, Custom Trackers, Growth, Milestones, Vaccine record, on-device Smart Rhythm nap predictions, and on-device notifications always work and nothing is ever deleted (SPEC: never lose data, work offline). Locked: see "What is paid" below.
4. **Strict platform separation (Play policy compliance):**
   - Inside the Android Play Store app (`Capacitor.isNativePlatform()`), show **Google Play Billing only** — never link to or mention Stripe or web checkout.
   - On the PWA / web, show **Stripe Checkout** (Monthly / Annual) and **Manage subscription** (Stripe Customer Portal).
   - Both write to the same Turso `entitlement` table keyed by Clerk `user_id` / household, so a subscription bought on either platform unlocks both Android and the PWA for the whole household.
5. Terms: Play's own "grace period" is the retry window after a failed renewal. It is not the 3-day trial. In this plan "trial" means the free-trial offer and "grace" means payment retry.

## Confirmed and decided (owner, 2026-12-23)

- **Confirmed:** 3-day trial with a card first, $7.99 monthly and $59.99 yearly, Stripe on the web.
- **New decision:** when web payment goes live, only the web app is locked. Android stays free until Play Billing is built. This replaces "The restrictions apply to Android and the web app" below for that period.
- The server can tell the two apart by the Android sign-in token (`isOAuthAccessToken` and `clerkVerifier` in `backend/auth.ts`). Not built: the check returns only the user id, so `requireEntitlement` and `api/agent.ts` cannot see which app is calling yet.

**Warning:** do not set all four `STRIPE_*` values in Production before the screens exist. Doing so locks sync and the assistant for every signed-in parent without a subscription in their household, Android included. `DISABLE_PAYWALL=1` does not help there: it is ignored in Vercel production.

### Must fix before launch

Each was checked by reading the code on 2026-12-23. None was tried against Stripe.

- [ ] `backend/entitlement.ts` reads `current_period_end` from the subscription, but Stripe moved it to the subscription items in version 2025-03-31. On a newer Stripe account the end date is stored as 0, so paying parents would stay locked.
- [ ] Webhook fields that Stripe sends as `null` would be refused as "Invalid signature". `backend/stripe.model.ts` accepts `null` only for `trial_end`; `customer`, `subscription` and `client_reference_id` must accept it too, and a payload that does not parse needs its own error.
- [ ] Webhook events can arrive out of order, so an older one could undo a newer one. The event's `created` time is not read, and `updated_at` is the time of arrival.
- [ ] `getEntitlement` reports the lock as active even with `DISABLE_PAYWALL=1`, while the paid routes are open. This affects local dev and previews only.
- [ ] Delete my data also erases the record that a trial was used (`stripe_customer`, in `FORGET_USER_SQL` of `backend/household.ts`), so the same person could get another. It erases the Stripe customer id too, and does not cancel the Stripe subscription.

## What is paid (default, change in the `features` table, rule 9)

Paid: family sharing and sync, the assistant (Ask and Agent), insights, Gmail and Calendar import. Free: logging, Timeline, Today, handoff, Activity, Custom Trackers, growth and milestone screens, vaccine record, on-device Smart Rhythm nap predictions, and notifications on the phone. The owner can change this list; it is a `paid` flag per feature in the on-device `features` table, not a constant.

## How entitlement works

- **Android purchase:** The phone buys through Google Play Billing (Monthly or Annual base plan) and sends the `purchaseToken` to `POST /api/backend/verifySubscription` (Clerk session required).
- **PWA purchase:** The browser/PWA calls `POST /api/backend/createCheckoutSession` (`{ plan: 'monthly' | 'annual' }`, Clerk session required) to open Stripe Checkout, and `POST /api/backend/createPortalSession` to manage or cancel. Stripe webhooks (`POST /api/stripe/webhook`, verified with `STRIPE_WEBHOOK_SECRET`) keep Turso current.
- **Play verification:** The server asks Google (`purchases.subscriptionsv2.get`), then stores `entitlement(user_id, product_id, state, expires_at, auto_renewing, updated_at, source)` plus the token in Turso. The token is a secret and never goes back to the phone. The server acknowledges the purchase (Play refunds unacknowledged purchases after 3 days).
- The buyer's Clerk user id goes to Play as a hashed `obfuscatedExternalAccountId` (and to Stripe as `client_reference_id` / customer metadata), so a token or session cannot be replayed from another Calendaby account.
- States that unlock the extras: trial, active, canceled-but-not-yet-expired, in grace period. Locked: on hold, paused, expired, none.
- Real-time developer notifications (Play Pub/Sub push to a backend route) and Stripe webhooks keep the row current between app opens. The Play route checks Google's signed token and still re-reads the subscription from the API rather than trusting the message.
- The phone caches `{state, expiresAt}` and trusts it until `expiresAt` plus a short offline margin, so a parent without signal is not locked out. Gating applies only to the paid features above, never to logging.
- Family: a household is entitled when any member has an entitled subscription (Play or Stripe; default, owner can change). The server answers `getEntitlement` for the caller's household.
- **The restrictions apply to Android and the web app.** iOS is not in scope yet. Enforcement is on the server, not in the screens: `/api/agent`, the sync routes (`backend/sharing.ts`, `backend/household.ts`) and the Gmail and Calendar routes check entitlement for the Clerk user and answer 402 with `{error: 'Subscription required'}` when it is missing. The browser, the PWA and the Android shell all hit the same routes, so a locked feature cannot be reached by editing client code. The screens only explain the lock. Free logging stays on the device and needs no check.
- iOS needs its own plan (StoreKit) before it ships.
- Signed out or no Clerk key (local dev, tests): nothing is gated, as with `CLERK_SECRET_KEY` today.

## Honest limits

- Google decides eligibility per Google account. Someone who makes a new Google account can get another trial. Play also applies its own abuse checks. We do not try to out-guess that with device ids.
- "Delete all my data" erases our copy only. It cannot cancel a Play subscription; the screen must say so and link to Play's subscription settings. Google still remembers a Play trial. A Stripe trial is remembered only by us, so deleting forgets it (see Must fix before launch).

## Phases

### 0. Play Console & Stripe Dashboard (owner, by hand)

- [ ] Play Console: Create one subscription product (`PLAY_PRODUCT_ID`) with two base plans: Monthly (`$7.99/mo`, auto-renew) and Annual (`$59.99/yr`, auto-renew). Add a 3-day free-trial offer ("New customer acquisition").
- [ ] Play Console: Link a Google Cloud service account with Android Publisher access; add license testers.
- [ ] Play Console: Set up Pub/Sub for real-time notifications (can wait until phase 4).
- [ ] Stripe Dashboard: Create product with Monthly (`$7.99/mo`) and Annual (`$59.99/yr`) recurring prices, enable Customer Portal, and set up the webhook endpoint (`/api/stripe/webhook`).
- Success: a license tester sees both Monthly and Annual trial price lines on Android, and Stripe test checkout shows the 3-day trial on web.

### 1. Server entitlement (no model, no network in tests)

- [x] Turso `entitlement` table in `backend/` with its SQL in named constants; Zod schemas for the request and for the Play response (rule 4).
- [x] `verifySubscription` and `getEntitlement` routes behind a `PlayClient` seam with a stub for tests (rule 3).
- [x] Env: `PLAY_SERVICE_ACCOUNT_JSON`, `PLAY_PACKAGE_NAME`, `PLAY_PRODUCT_ID` in `.env.example`; none in git.
- [x] A shared `requireEntitlement` check in front of the paid routes, so web, PWA and phone are held to the same rule.
- Built: `backend/entitlement.ts` (routes, gate), `entitlementState.ts` (rules), `entitlementTypes.ts` and `playTypes.ts` (interfaces), `play.ts` (Google client), `sharedStore.ts`. Gate is on only when all three `PLAY_*` are set, so deploying this locks nobody until Play exists. Paid routes: importAppointments, listCalendar, createInvite, pushChanges, pullChanges, syncSettings and `/api/agent`. Not verified against real Play: the acknowledge URL and the trial state (a trial reads as `active`).
- Success: tests cover trial, active, canceled, grace, hold, expired, a token for another user rejected, a replayed token, and "household entitled when one member is".

### 1b. Stripe backend for PWA (no network in tests)

- [x] **Turso schema (`backend/household.ts`):** Add a new migration for `source TEXT NOT NULL DEFAULT 'play'` on `entitlement` (or a `stripe_customer(user_id TEXT PRIMARY KEY, customer_id TEXT UNIQUE, trial_used INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)` table so Play and Stripe records never overwrite each other when a household has both).
- [x] **Stripe seam (`backend/stripe.model.ts`, `backend/stripe.ts`):** Mirror `PlayClient` with a `StripeClient` interface + stub for unit tests. Env vars in `.env.example` (none in git): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_ANNUAL`.
- [x] **Checkout & Portal routes (`backend/entitlement.ts`):**
  - `POST /createCheckoutSession` (Clerk session required): Zod-validated `{ plan: 'monthly' | 'annual' }`; checks `trial_used` for `userId`; creates a Stripe Checkout Session with `client_reference_id: userId`, `subscription_data.trial_period_days: 3` (only if `!trial_used`), `success_url` (`/?checkout=success`), and `cancel_url` (`/?checkout=cancel`); returns `{ url }`.
  - `POST /createPortalSession` (Clerk session required): looks up `customer_id` for `userId`, creates a Stripe Billing Portal session, returns `{ url }`.
- [x] **Webhook route (`backend/entitlement.ts` + `api/stripe/webhook.ts`):**
  - `POST /api/stripe/webhook` (no Clerk auth; verifies `stripe-signature` against raw body using `STRIPE_WEBHOOK_SECRET`).
  - Maps `checkout.session.completed` (always marks `trial_used = 1`) and `customer.subscription.created/updated/deleted` to `EntitlementState` (`active`, `canceled`, `grace`, `expired`) and writes to Turso `entitlement` with `source = 'stripe'`. `invoice.payment_failed` is not handled; a failed renewal arrives as a subscription update with status `past_due`, which maps to `grace`.
- [x] **Unified `getEntitlement` & `requireEntitlement` (`backend/entitlement.ts`, `backend/app.ts`):**
  - Gate (`requireEntitlement`) and `getEntitlement` enforce when *either* Play or Stripe is configured (`enforced: true`).
  - `getEntitlement` returns `source` (`'play' | 'stripe'`) alongside `entitled`, `state`, `expiresAt`, and `autoRenewing`.
- Success: unit tests in `backend/entitlement.test.ts` with a stub `StripeClient` cover monthly/annual checkout, one-trial-per-user guard, webhook signature rejection and state transitions, and household entitlement across Play + Stripe.

### 2. Gating in the app

- [ ] **Local `features` table (`src/domain/store.ts`, `src/domain/seeds.ts`):** Bump schema (next version after v28) to add `paid INTEGER NOT NULL DEFAULT 0` to `features`; add a new seed setting `paid = 1` for paid feature ids (Rule 9, never overwriting existing `enabled` choices).
- [ ] **Entitlement state (`src/state/entitlement.ts`):** `useEntitlement()` hook calling `getEntitlement`, caching `{ enforced, entitled, state, expiresAt, autoRenewing, source }` in SQLite `settings` with a short offline grace margin, and refreshing on sign-in, app focus, and `?checkout=success`.
- [ ] **Locked UI & Upgrade sheet (`src/ui/UpgradeSheet.tsx`, `src/ui/Profile.tsx`, `src/App.tsx`):**
  - Locked features (Agent/Ask, Family Invite/Sync, Insights, Gmail/Calendar) show a clear upgrade prompt instead of a dead button or raw `402` error.
  - Upgrade sheet: Monthly (`$7.99/mo`) vs. Annual (`$59.99/yr`, pre-selected) toggle, 3-day free trial disclosure, what's included, and a clear Dismiss button so free logging is never blocked.
  - Follow `modern-web-guidance` for the `<dialog>` Upgrade sheet and form controls.
- Success: unit tests cover every entitlement state and offline grace; signed-out and no-Clerk-key remain ungated; logging, Today, Timeline, handoff, predictions, and local reminders work in every state, offline included.

### 3. Purchase flows (Android Play Billing & PWA Stripe)

- [ ] **Android (`Capacitor.isNativePlatform()`):** Choose a Capacitor 8–compatible Google Play Billing plugin (rule 8: maintained, size, licence). Wire Monthly & Annual purchase, Restore purchases, and "Manage subscription" (deep link to Play Subscription Center) in `Profile.tsx` / `UpgradeSheet.tsx`, calling `verifySubscription`. Ensure zero links or mentions of Stripe/web checkout exist in the native Android build.
- [ ] **PWA / Web (`!Capacitor.isNativePlatform()`):** Wire Upgrade sheet CTA to `createCheckoutSession` (redirects to Stripe Checkout) and Profile "Manage subscription" to `createPortalSession` (Stripe Customer Portal).
- [ ] **Policy disclosure:** Before the buy button, display localized price, 3-day trial length, automatic renewal, when billing starts, what the trial includes, and how to cancel, plus a dismiss button (see "Play policy checklist").
- Success: on Android with a Play license tester, trial starts, extras unlock, and cancelling in Play locks them after expiry; on PWA with Stripe test mode, checkout unlocks both PWA and Android for the household.

### 4. Real-time notifications

- [ ] Pub/Sub push route with token check; each message triggers a re-read from the API.
- Success: tests for renewal, cancel, hold, recover, refund; unknown package or token ignored without error output.

### 5. Wrap-up

- [ ] Privacy policy lines (purchase token, subscription state, hashed account id kept on the server).
- [ ] `STATUS.md`, `ARCHITECTURE.md` and `.env.example` updated; `npm run check` green.
- Changing the Android build (billing library, permissions, versionCode) affects the live Play test track, so flag it in the commit message.

## Open

- iOS StoreKit checkout is deferred until iOS ships; household entitlement already unlocks an iOS user if a household member subscribes on Android or PWA.
- Re-check Play Payments policy wording before Phase 3 release.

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
