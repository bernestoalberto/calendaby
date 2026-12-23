# Plan: hands-free logging with Gemini and Alexa

Full plan and research: https://claude.ai/artifact/M9E4EFSvBWo1U8ujZVxDYd

Decisions (owner, 2026-12-22): Gemini first, Alexa later. A premium feature in the end, not gated while testing. Spoken name "Calendaby". Testing on Google devices (no Echo).

**The Gemini connection works** (owner, 2026-12-23). Steps for parents, troubleshooting and how to disconnect: [GUIDE_GEMINI.md](GUIDE_GEMINI.md).

Each phase is approved and tested on its own.

| Phase | Builds | Done when |
| --- | --- | --- |
| 0 | Accounts: Gemini "Add a custom app", Clerk OAuth applications | Both available |
| 1 | `backend/voice.ts`: sentence in, household entries stored, spoken reply out; shared `timeZone` setting | "fed 4 oz at 3" for a New York household stores 3 PM New York; said twice, stored once |
| 2 | Undo the last voice entry; answers for last feed, today's totals, next nap | Tests for undo, "when did she last eat", no data |
| 2b | Private Google Home cloud-to-cloud integration (scenes for diapers, sleep, fixed bottles) for the Nest speakers, never published | "Hey Google, activate wet diaper" logs one |
| 3 | `api/mcp.ts`: MCP over streamable HTTP with `log_baby_event`, `undo_last_entry`, `get_today_summary`, `get_upcoming_predictions` | MCP Inspector on localhost logs an entry the app then shows |
| 4 | Clerk as OAuth provider for the MCP endpoint | Inspector's OAuth flow signs in and calls a tool |
| 5 | Connect Gemini. Connection working (owner, 2026-12-23) | In the Gemini web or mobile app, `@Calendaby she had a wet diaper` shows on both phones within 30 s. Not "Hey Google": Google documents custom apps only for the Gemini web and mobile apps |
| 6 | Customize > Voice assistants: URL, steps, Unlink, `whatsNew` entry, premium check switched off | A new parent connects without help |

Alexa follows phase 6: a classic skill on `/api/voice/alexa`, then the Alexa+ MCP add-on.

## Testing phase 3 locally

1. Put your Clerk user id in `.env.local` as `VOICE_DEV_USER_ID=user_...` (Clerk dashboard > Users). With `TURSO_*` set there, entries land in your real household and reach the phones.
2. `npx vite --host`
3. `npx @modelcontextprotocol/inspector`, transport Streamable HTTP, URL `http://localhost:5173/api/mcp`, Connect, then List Tools and call `log_baby_event` with `{"text": "wet diaper"}`.

Library check (rule 8): `@modelcontextprotocol/sdk` is the official MCP SDK, MIT, maintained by the MCP project, pure TypeScript (runs on Windows, macOS and Linux), and needs `hono`, which the app already uses. Version 1.x is the established line; the newer 2.x splits it into separate packages and can come later.

## Setting up phase 2b (Nest speaker commands)

Moved to the owner-only section of [GUIDE_GEMINI.md](GUIDE_GEMINI.md#owner-only-private-nest-speaker-setup).

## Setting up phase 4 (Gemini signs in)

1. Clerk dashboard > OAuth applications > Settings: turn on Dynamic client registration and Include Audience. If the dashboard has Agents > MCP servers, add `https://<host>/api/mcp` there and allow public clients instead; Clerk then sets both.
2. Leave `VOICE_DEV_USER_ID` empty, run `npx vite --host`, and in MCP Inspector connect to `http://localhost:5173/api/mcp` with OAuth (Open Auth Settings > Quick OAuth Flow). It reads `/.well-known/oauth-protected-resource/api/mcp`, registers with Clerk, signs you in, and List Tools then works.
3. `curl -i -X POST http://localhost:5173/api/mcp` shows the 401 and its `WWW-Authenticate` line.

Tokens must name this endpoint as their audience, so a token for one address (a preview) does not work on another (production).

## Privacy policy line (draft, not published)

`public/privacy.html` does not mention Gemini. For the owner to approve or change before it is added:

> If you connect Calendaby to Gemini, what you ask Gemini to log passes through Google, and Calendaby sends Google the answers, which can include your baby's name, feeds, sleep, diapers, medicines and expected times. This happens only after you connect it, and Google handles that information under its own privacy policy. You can disconnect Calendaby in Gemini's settings at any time.
