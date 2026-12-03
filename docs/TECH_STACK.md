# Tech stack

| Part | Choice |
| --- | --- |
| App | React 19, TypeScript (strict), Vite, PWA via `vite-plugin-pwa` |
| Native shells | Capacitor 8 (iOS, Android) wrapping the same `dist/` build |
| Device storage | SQLite: WASM on the web, Capacitor plugin on native |
| Backend | Hono on SQLite (`node:sqlite`) |
| Agent | Vercel AI SDK tool loop in TypeScript |
| Models | OpenRouter, chosen by `MODEL_NAME` |
| Validation | Zod everywhere |
| Hosting | Vercel: static app plus `api/` functions |
| Tests | Vitest, Playwright; Husky runs `npm run check` before commits |

Development only, not part of the app: `tools/orchestration/` (standalone harness- and domain-agnostic orchestration framework: Node 22.18+, Zod, `pg`, Postgres with pgvector and Ollama in Docker, compilers for Claude Code / Antigravity / generic Markdown, programmatic runtime engine, and Postgres RLS SQL generator), with its own `package.json`.

How the pieces fit is in [ARCHITECTURE.md](ARCHITECTURE.md).
