# Process

`npm run check` runs lint, typecheck and build, and Vitest. Run it before handing work over.

- Plan larger work in `docs/PLAN_<NAME>.md` with phases and checkable success criteria, then build phase by phase.
- Add tests with each change. Never lower a threshold or skip a test to get green.
- The capture eval (`evals/capture.json`) has a baseline for the rules parser in `evals/capture.eval.test.ts`; raise it when the rules improve.
- The WebMCP evals (`evals/webmcp/`, run with Google's `webmcp-evals`, pinned in the scripts) check that an assistant picks the right tool with the right arguments. `npm test` keeps `schema.json` identical to the tools the app registers and checks every case against it. `npm run evals:webmcp:smoke` calls each expected tool on the live page (no model, no key; needs Chrome Canary with WebMCP on, and the dev server started signed out: `VITE_CLERK_PUBLISHABLE_KEY= npx vite --host`). `npm run evals:webmcp` has a model choose the tools (needs `GOOGLE_AI`, `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` in `.env`; costs tokens, not part of `npm run check`). Reports go to `.evals/`.
- Front-end work starts with the `modern-web-guidance` skill (Chrome's expert-vetted web guides for coding agents, https://developer.chrome.com/docs/modern-web-guidance/guides), kept in `.agents/skills/` and pinned in `skills-lock.json`. Say in the commit which guides shaped the change. To update it, run `npx skills update` and review the diff like any dependency (rule 8).
- Keep `docs/STATUS.md` current.
- Every new user-facing feature must add a `whatsNew-vN` seed entry in `src/domain/seeds.ts` (with `tab`, `where_path`, and a matching `data-tour` target where it is configured) so users are notified on rollout and can jump straight to it.
- The agent never runs `git commit` or `git push`. It hands the owner the commands (and a commit message) to run himself. No `Co-Authored-By` trailers in commit messages.
