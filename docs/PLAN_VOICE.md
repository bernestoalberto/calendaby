# Plan: hands-free logging with Gemini and Alexa

Full plan and research: https://claude.ai/artifact/M9E4EFSvBWo1U8ujZVxDYd

Decisions (owner, 2026-12-22): Gemini first, Alexa later. A premium feature in the end, not gated while testing. Spoken name "Calendaby". Testing on Google devices (no Echo).

Each phase is approved and tested on its own.

| Phase | Builds | Done when |
| --- | --- | --- |
| 0 | Accounts: Gemini "Add a custom app", Clerk OAuth applications | Both available |
| 1 | `backend/voice.ts`: sentence in, household entries stored, spoken reply out; shared `timeZone` setting | "fed 4 oz at 3" for a New York household stores 3 PM New York; said twice, stored once |
| 2 | Undo the last voice entry; answers for last feed, today's totals, next nap | Tests for undo, "when did she last eat", no data |
| 2b | Private Google Home cloud-to-cloud integration (scenes for diapers, sleep, fixed bottles) for the Nest speakers, never published | "Hey Google, activate wet diaper" logs one |
| 3 | `api/mcp.ts`: MCP over streamable HTTP with `log_baby_event`, `undo_last_entry`, `get_today_summary`, `get_upcoming_predictions` | MCP Inspector on localhost logs an entry the app then shows |
| 4 | Clerk as OAuth provider for the MCP endpoint | Inspector's OAuth flow signs in and calls a tool |
| 5 | Connect Gemini to a Vercel preview | "Hey Google, tell Calendaby she had a wet diaper" shows on both phones within 30 s |
| 6 | Customize > Voice assistants: URL, steps, Unlink, `whatsNew` entry, premium check switched off | A new parent connects without help |

Alexa follows phase 6: a classic skill on `/api/voice/alexa`, then the Alexa+ MCP add-on.

## Testing phase 3 locally

1. Put your Clerk user id in `.env.local` as `VOICE_DEV_USER_ID=user_...` (Clerk dashboard > Users). With `TURSO_*` set there, entries land in your real household and reach the phones.
2. `npx vite --host`
3. `npx @modelcontextprotocol/inspector`, transport Streamable HTTP, URL `http://localhost:5173/api/mcp`, Connect, then List Tools and call `log_baby_event` with `{"text": "wet diaper"}`.

Library check (rule 8): `@modelcontextprotocol/sdk` is the official MCP SDK, MIT, maintained by the MCP project, pure TypeScript (runs on Windows, macOS and Linux), and needs `hono`, which the app already uses. Version 1.x is the established line; the newer 2.x splits it into separate packages and can come later.

## Setting up phase 2b (Nest speaker commands)

Google calls `/api/home` from the internet, so this needs a public HTTPS address: a Vercel preview, or a tunnel to `npx vite --host`. Vercel deployment protection must let Google's requests through.

1. Clerk dashboard > OAuth applications > Add: name Calendaby Home, scope `profile`. Keep the client id and secret.
2. https://console.home.google.com > Create project > Cloud-to-cloud > Add integration. Fulfillment URL `https://<host>/api/home`. Account linking: OAuth, authorization code flow, the client id and secret from step 1, authorization URL `https://<clerk frontend api>/oauth/authorize`, token URL `https://<clerk frontend api>/oauth/token`, scope `profile`.
3. In Clerk, add Google's redirect URL `https://oauth-redirect.googleusercontent.com/r/<google project id>` to the OAuth application.
4. Google Home app > Devices > Add > Works with Google Home > `[test] Calendaby Home`, sign in with the same account as the app.
5. Say "Hey Google, activate wet diaper". The entry shows on the phones within 30 s as "<name> via Google Home".

Scenes: Wet diaper, Dirty diaper, Wet and dirty diaper, Baby asleep, Baby awake, Same bottle (repeats the last bottle amount from the past 14 days), Undo baby log. Google answers with its own "Activating ..." line; scenes cannot speak a custom reply or carry amounts, which is why the MCP route stays the main one. Never submit this integration for certification: scenes that log baby events are not accurate device types.

## Setting up phase 4 (Gemini signs in)

1. Clerk dashboard > OAuth applications > Settings: turn on Dynamic client registration and Include Audience. If the dashboard has Agents > MCP servers, add `https://<host>/api/mcp` there and allow public clients instead; Clerk then sets both.
2. Leave `VOICE_DEV_USER_ID` empty, run `npx vite --host`, and in MCP Inspector connect to `http://localhost:5173/api/mcp` with OAuth (Open Auth Settings > Quick OAuth Flow). It reads `/.well-known/oauth-protected-resource/api/mcp`, registers with Clerk, signs you in, and List Tools then works.
3. `curl -i -X POST http://localhost:5173/api/mcp` shows the 401 and its `WWW-Authenticate` line.

Tokens must name this endpoint as their audience, so a token for one address (a preview) does not work on another (production).
