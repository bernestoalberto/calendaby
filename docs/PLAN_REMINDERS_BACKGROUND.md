# Plan: my own reminders, nap/feed alerts easier to find, own background photo

Owner request: "receive push notifications for naps, feeding and general reminders, and ability to change app background image".

Nap and feed alerts already existed as on-device notifications (`src/domain/notifications.ts`), with `alertFeed`, `alertNapDue`, `alertWake` and `alertDiaper` off by default. Missing were the parent's own reminders and a photo background.

## Owner decisions

- On-device alerts only. No server in this goal.
- General reminders are the parent's own (text, time, once / daily / chosen weekdays), per phone.
- Background is the parent's own photo, behind the cards with a fade, per phone; night stays plain.
- Android works with the app closed; the browser alerts only while open. Web Push is a later phase (below, not built).

## Defaults

1. A reminder you set for a time rings even in the baby's night hours.
2. The "Smart Reminders" master switch also controls your reminders.
3. The plugin re-arms repeats with an alarm that does not wake the phone, so the plugin patch (`scripts/patch-local-notifications.mjs`) makes repeats use allow-while-idle.
4. No exact-alarm permission, so times are approximate.
5. At most 20 reminders, 80 characters each. A one-off that has fired stays listed as "Done" (still counts toward 20) until you delete it.
6. Nap and feed toggles stay off by default; they only get easier to find.
7. Android backup stays as is (it may include the photo and reminders).

## Slices

- S1 explicit alert kind (`reminder` bypasses night hours).
- S2 reminder domain: Zod schema, weekdays 1=Sunday..7=Saturday, ids `300000 + slot*8 + weekday`, past times rejected only on save.
- S3 storage: schema 20, `reminder` table in `src/domain/reminderStore.ts`, not shared.
- S4 alert effect moved to `src/state`, no sync until settings load.
- S5a-c native repeat mapping, cold start and overdue handling, plugin patch for `TimedNotificationPublisher.kt`.
- S6 cancel paths; S7 web re-arm timer; S8 reminder state; S9 reminder UI (`src/ui/Reminders.tsx`).
- S10 photo processing (long edge 1280 px, JPEG, at most 400,000 characters); S11 `theme.background = 'photo'` with its own `backgroundPhoto` setting, not shared; S12 CSS fixed pseudo-element with a fade, hidden in night; Upload and Remove photo, Reset all clears it.
- S13 docs and Playwright (`e2e/reminders-background.spec.ts`).

## Later: Web Push (not built)

Browser reminders today ring only while the app is open. To ring with the browser closed:

- Service worker `push` handler that shows the notification (and `notificationclick` to open the app).
- VAPID key pair; the public key in the client, the private key only on the server as a secret.
- Server storage of push subscriptions per phone, tied to the signed-in user.
- Server scheduler that sends each reminder at its time (and repeats), honouring the lock screen and night rules.
- Opt-in: the parent turns it on per browser; nothing is sent without it.
- Deletion: turning it off removes the subscription; delete-all removes every subscription and scheduled send for that user.

None of this exists yet.
