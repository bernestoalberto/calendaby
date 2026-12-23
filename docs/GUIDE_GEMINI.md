# Use Calendaby from Gemini

Tell Gemini what happened, and it goes into your family's Calendaby log. You connect it once.

## Before you start

- Sign in to Calendaby on your phone first, so your family log is ready.
- Google requires a personal Google account, 18 or over, in the US, in English, with History on.
- You can connect only from a computer. After that, Gemini works on the web and on your phone.

## Connect

1. In Calendaby, open **Profile > Gemini** and tap **Copy address**. The address is `https://calendaby.vercel.app/api/mcp`.
2. On a computer, open gemini.google.com > **Settings > Connected Apps > Add a custom app**. If Connected Apps is missing, look under **Personal Intelligence**.
3. Paste the address, choose **Next**, and sign in with the same account as Calendaby.
4. In Gemini on the web or phone, type `@`, choose **Calendaby**, and say what happened.

Gemini asks you to confirm before saving.

## What Gemini can do

| You want to | Say something like |
| --- | --- |
| Log a feed, diaper, sleep, wake-up, medicine or pumping | "she drank 4 ounces", "wet diaper", "she fell asleep at 2" |
| Hear about today: last feed, asleep or awake, totals so far | "when did she last eat?" |
| Hear what comes next: nap, wake-up, feed, bedtime | "when is the next nap?" |
| Remove the last entry you logged with Gemini | "undo" |

- Entries show your name and the assistant, such as "Sam via Gemini".
- Undo reaches entries timed in the last 10 minutes. If you said "fed at 3" at 5 o'clock, delete that entry in the app.
- The same entry said twice, at about the same time, is saved once.
- Start medicine courses in the app. Gemini cannot start one.
- Calendaby is a tracker, not a doctor. For anything worrying, call your pediatrician.

## If something is wrong

| What you see | Why | What to do |
| --- | --- | --- |
| No Gemini card in Profile | You are signed out, or the Gemini switch is off | Sign in, then check **Profile > Features > Gemini** |
| No Connected Apps in Gemini's settings | Google may list it elsewhere, or your account does not meet the requirements above | Look under **Personal Intelligence**, on a computer, then check the requirements |
| Calendaby cannot be used in Gemini | History is off | Turn History on in your Google account |
| "Open Calendaby on your phone and sign in first, so your family log is ready." | The account you connected has no family log yet, or it is a different account from the one in the app | Sign in to Calendaby on your phone. If you already are, disconnect and connect again with that account |
| Gemini says it logged, but the entry is not in your app | You may have connected with a different Calendaby account | Disconnect, then connect again with the account you use in the app |
| "I didn't understand ..." | Calendaby could not read that part, so it was not saved | Say it more simply, or add it in the app |

## What the Gemini switch does

**Profile > Features > Gemini** shows or hides the Gemini card on this phone. That is all it does.

It does **not** stop access. If Gemini is connected, it can still log and read until you disconnect it in Gemini.

## Disconnect

In Gemini, open **Settings > Connected Apps > Calendaby** and turn it off or choose **Disconnect**. Entries already saved stay in your log.

---

# Owner only: private Nest speaker setup

Parents do not need this section. It is phase 2b of [PLAN_VOICE.md](PLAN_VOICE.md): a private Google Home integration, separate from the Gemini connection above, and never published.

Google calls `/api/home` from the internet, so this needs a public HTTPS address: a Vercel preview, or a tunnel to `npx vite --host`. Vercel deployment protection must let Google's requests through.

1. Clerk dashboard > OAuth applications > Add: name Calendaby Home, scope `profile`. Keep the client id and secret.
2. https://console.home.google.com > Create project > Cloud-to-cloud > Add integration. Fulfillment URL `https://<host>/api/home`. Account linking: OAuth, authorization code flow, the client id and secret from step 1, authorization URL `https://<clerk frontend api>/oauth/authorize`, token URL `https://<clerk frontend api>/oauth/token`, scope `profile`.
3. In Clerk, add Google's redirect URL `https://oauth-redirect.googleusercontent.com/r/<google project id>` to the OAuth application.
4. Google Home app > Devices > Add > Works with Google Home > `[test] Calendaby Home`, sign in with the same account as the app.
5. Say "Hey Google, activate wet diaper". The entry should show on the phones within 30 s as "<name> via Google Home".

This phrase runs a Google Home scene. It does not reach the Gemini custom app.

Scenes: Wet diaper, Dirty diaper, Wet and dirty diaper, Baby asleep, Baby awake, Same bottle (repeats the last bottle amount from the past 14 days), Undo baby log. Google answers with its own "Activating ..." line; scenes cannot speak a custom reply or carry amounts, which is why the MCP route stays the main one. Never submit this integration for certification: scenes that log baby events are not accurate device types.
