# Calendaby

A Huckleberry-style baby tracker built for dads and co-parents. Before you plan or change anything, read:

1. `docs/SPEC.md`: what the product must do
2. `docs/TECH_STACK.md`: the tech choices
3. `docs/CODE_STANDARDS.md`: how to write the code
4. `docs/PROCESS.md`: how to plan, build and check the work
5. `docs/STATUS.md`: what is built and how to run it

Follow the nine working rules in `docs/CODE_STANDARDS.md` on every change.

For any HTML, CSS or browser-side JavaScript work (forms, dialogs, dates, accessibility, performance, WebMCP), run the `modern-web-guidance` skill first (`.agents/skills/modern-web-guidance`, locked in `skills-lock.json`) and follow the guides it returns. Features that are not Baseline widely available need the fallback the guide gives. It is not for backend, tooling or tests.

Never run `git commit` or `git push`. Give the owner the exact commands and he runs them himself, after testing locally. Staging with `git add` is also his call unless he asks. Commit messages carry no `Co-Authored-By` line.

**Goals run through orchestration.** The single source of truth for agent orchestration is `packs/calendaby-dev/pack.json`, compiled by `tools/orchestration/` (`node tools/orchestration/cli.ts compile`) to both Claude Code (`.claude/skills/orchestrate/SKILL.md`, `.claude/agents/`) and Antigravity (`.agents/skills/orchestrate/SKILL.md`, `.agents/agents/`), with `check-drift` verifying parity. Each specialist agent has an independent evaluator (including `quality-reviewer` for Fallow/SonarQube and `hardcoded-data-migrator` for rule 9), nobody reviews their own plan or code, fixed recurring findings are stored as cross-goal `lesson` entries in shared memory, tasks over 5 minutes are aborted, and master control cleans up after each step.

## Cursor Cloud specific instructions

The app is one Node 26 process. `npm ci` installs it (Husky's `prepare` script runs). The dev server is `npx vite --host 0.0.0.0 --port 5173 --strictPort`; that same process serves the PWA, `/api/backend`, and `/api/agent`. `npm run dev` does not pass `--host`.

Logging and `npm run check` need no secrets. Without `OPEN_ROUTER_API`, `/api/agent` returns 503 and the assistant stays offline. Without `VITE_CLERK_PUBLISHABLE_KEY` the app runs signed out. Turso and Clerk are only for sharing and sign-in.

`npm run check` is lint, the production build, and Vitest, including a smoke test that boots Vite and calls `listAppointments` signed out. Node prints an experimental warning for `node:sqlite`; the suite still passes. Playwright uses the installed Chrome (`npx playwright test`). The case "agent answers a baby question" calls the live model and needs `OPEN_ROUTER_API`. The case "Analytics opens" looks for a nav button the default tab bar does not have (the bar is Today, Timeline, Activity, Visits, Agent; the Visits tab opens the Appointments screen and keeps the internal id `calendar`).

There is no Android SDK or phone here. Skip the post-commit APK hook with `SKIP_ANDROID_INSTALL=1`. The old Python agent under `agent/*.py` is unused.

## Shared agent memory

Development agents share specs, plans, decisions, cross-goal lessons, findings and handoffs through `tools/orchestration/` (`node tools/orchestration/cli.ts memory ...`, backed by Postgres with pgvector and Ollama in `tools/orchestration/compose.yaml`). Never store family data or secrets in it. It is not part of the app, and app code must not import it.
