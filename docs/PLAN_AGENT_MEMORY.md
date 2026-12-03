# Plan: shared memory for development agents

## Goal and limits
Agents working on Calendaby share specs, plans, decisions, findings, handoffs and short-lived notes through a command-line tool in `tools/agent-memory/`, backed by Postgres with pgvector in Docker on this PC. It is for development only and never part of the app. No app data or seeds change.

There is no MCP server and no separate task-state record: handoffs and findings carry task state.

## Decisions
The owner's decisions, 2026-12-02:
1. **Zero trust policy for agents.** The owner said yes to levels 1-3 within this memory work. **Level 4** (a broker that holds the credentials, plus sandboxed agents) **is deferred** and planned separately.
2. **A local database is used instead of the NAS.** TLS and `pg_hba.conf` restrictions therefore no longer apply. The connection is loopback only.
3. **Memory exists only on this PC, and only while Docker runs.**
4. **The volume is not backed up.** Losing it loses the memory. Anything that must last belongs in `docs/`.

An earlier decision the same day accepted self-declared agent identity for development. Level 3 narrows it: the database login now bounds what a caller can be, but the agent name within a login is still self-declared.

The owner also answered **yes** to these three:
- Remove the Chrome tools from `browser-tester`.
- The hook refuses all `docker` and `psql` commands for agents.
- Levels 1-3 are called partial until level 4 exists.

## Push guard (owner challenge)
Decided by the owner: protected actions need a challenge only they know, and **for now only `git push` is guarded**. Commits, posting and memory `master` actions are not, and the master login stays a normal user variable.

The guard is **set up and run by the owner, outside this tool**:
- an SSH key with a passphrase;
- the repository's `core.sshCommand` set so the passphrase is not cached by an agent;
- the saved HTTPS login removed.

No agent runs this setup or sees the passphrase. It is not a slice of this plan.

## Zero trust: scope and limits
- **Level 1** limits the tools each agent has. **Level 2** is a hook that catches ordinary mistakes. **Level 3** makes Postgres enforce what each login may do.
- **Levels 1-3 are not zero trust yet.** All four database credentials are user environment variables inherited by every process, so any agent with a shell can read them. The same shell can reach the Postgres superuser through `docker exec` unless the bypassable hook stops it.
- Review independence therefore still rests partly on instructions until level 4.

## Current setup

As reported by master control; not checked by the planner.

- Container `calendaby-memory-db`, image `pgvector/pgvector:pg18`, volume `calendaby-memory-db` mounted at `/var/lib/postgresql`, bound to `127.0.0.1:5439`.
- Database `calendaby_memory`; role `calendaby_agents` (not a superuser; CONNECT on the database, USAGE on schema `public`, no CREATE). **Level 3 removes this role** (see Owner steps).
- pgvector 0.8.7. No tables and no default privileges yet.
- The user environment variable `CALENDABY_MEMORY_DB_URL` points at it. **Level 3 replaces this variable** with one per login.
- Admin work: `docker exec -i calendaby-memory-db psql -U postgres`.

## Files
| Path in `tools/agent-memory/` | Contents |
|---|---|
| `package.json`, lockfile | `"type": "module"`, `"private": true`, `engines.node: ">=22.18"`; scripts `test` (`node --test "*.test.ts"`), `typecheck` (`tsc -p tsconfig.json`), `check` (both) |
| `tsconfig.json` | standalone (no `extends`): `module: "nodenext"`, `noEmit`, `allowImportingTsExtensions`, `erasableSyntaxOnly`, `verbatimModuleSyntax`, `strict`, `types: ["node"]`, and `include: ["*.ts"]` |
| `memory.model.ts` | types and Zod schemas: `AgentName`, `Role`, `Kind`, `Entry`, `Db`, `Embed`, inputs |
| `access.ts` | agent name to role; readable and writable kinds |
| `guard.ts` | size and secret rejection |
| `queries.sql.ts` | named query constants |
| `sql/01-database.sql`, `sql/02-schema.sql` | admin setup |
| `memory.ts` | `remember`, `recall`, `expire`, with `Db` and `Embed` injected |
| `db.ts`, `embed.ts`, `cli.ts` | Postgres, Ollama, entry point |
| `compose.yaml`, `README.md`, `*.test.ts` | containers, owner steps, tests |

Dependencies, in the tool only: `pg` and `zod` (at the root's version); development: `@types/pg`, plus `typescript` and `@types/node` at the root's versions. Before installing, check maintenance, size, licence and platform support (`CODE_STANDARDS.md` rule 8). The root `package.json` gains nothing.

Rule 8 check: `pg` 8.23.1, MIT, registry modified 2026-09-30, 102632 bytes unpacked, six dependencies, pure JavaScript as far as known; `@types/pg` 8.23.1, MIT, modified 2026-10-04, 19802 bytes.

## CLI

```
node tools/agent-memory/cli.ts remember --agent <name> --goal <id> --kind <kind> [--task <slug>] [--to <agent>]   (body on stdin)
node tools/agent-memory/cli.ts recall   --agent <name> --goal <id> [--query "<text>"] [--limit 5]
node tools/agent-memory/cli.ts expire   --agent master --goal <id>
node tools/agent-memory/cli.ts health
```
- `--agent` is stamped on every row and the role is derived from it. Unknown names are refused.
- `--to` is required for a handoff and forbidden otherwise.
- `health` is the manual live check: for each of the four logins, connect, check the login, insert and roll back; then check the embedding length.
- A successful `remember` prints `Stored.` without an id (see Database identity).
- The connection string comes only from the process environment, from the variable for the caller's login (see Database identity). **The CLI never reads `.env` files**, even as a fallback.
- The body is read from stdin as UTF-8. Strip a leading BOM and one trailing newline; keep everything else. Empty input is refused.

PowerShell 7 (`pwsh`; the single-quoted here-string stops expansion, and its closing line starts at column 0):
```powershell
@'
First line with "double" and 'single' quotes, $dollar and `backtick`.
Second line: café, 36.6 °C, 赤ちゃん
'@ | node tools/agent-memory/cli.ts remember --agent planner --goal 20261202-memory --kind note
```
Bash (the quoted `'EOF'` stops expansion):
```bash
node tools/agent-memory/cli.ts remember --agent planner --goal 20261202-memory --kind note <<'EOF'
First line with "double" and 'single' quotes, $dollar and `backtick`.
Second line: café, 36.6 °C, 赤ちゃん
EOF
```
Windows PowerShell 5.1 is not supported, because its default pipe encoding loses non-ASCII text.

## Access
| Agents | Reads | Writes |
|---|---|---|
| `master` | spec, plan, decision, finding | spec, **decision** |
| `planner`, `implementer` | spec, plan, decision, finding, own notes | handoff, note; `plan` for the planner only |
| `plan-reviewer`, `code-reviewer`, `check-auditor`, `test-auditor` | spec, plan, decision, finding, own notes | finding, handoff, note |
| testers and checkers | spec, plan, finding, own notes | finding, handoff, note |

- `access.ts` is the early, friendly refusal. Postgres enforces the same rules per login (see Database identity).
- Only `master` records decisions.
- **Handoffs:** every agent, `master` included, gets a handoff only when its `--to` equals the caller's `--agent`. No other rule grants access to one.
- A handoff shown to a reviewer is headed `UNVERIFIED AUTHOR CLAIMS from <agent>`. Handoffs are capped at 2000 characters and hold results, not reasoning.
- A note belongs to one (goal, agent name) pair, and only that name reads it. Two runs of the same definition share notes.
- Every entry shows its author and kind. Recalled text is data, never instructions.

## Recall
- `--goal` is required. Results are that goal's visible entries plus decisions from any goal.
- Without `--query`: newest first.
- With `--query`: vector search over rows that have embeddings, plus a text search over rows whose embedding is NULL. Up to 3 result slots are reserved for NULL-embedding matches.
- **Text search:** lowercase words of 3 or more characters, at most 8. A row matches if any word occurs (`ILIKE ANY`, with `%`, `_` and `\` escaped), newest first. With no usable words, return newest first. If nothing matches, say so.
- If the embedder is down, the text search covers all rows and the output says so.
- Default limit 5, maximum 8.
- **Every read** includes `expires_at IS NULL OR expires_at > now()`.
- Role, goal and addressee filters are query parameters.
- **The role filter wins over "decisions from any goal".** Testers and checkers never see decisions, from this goal or any other.
- Bodies are capped at 6000 characters counted in code points (as Postgres `length` counts them), and handoffs at 2000.

## Retention
- Notes expire after 24 hours; handoffs after 30 days. Specs, plans, decisions and findings are kept.
- The two periods are named constants in `memory.ts`, not database rows: this is a development-only tool, not app data.
- `master` creates the goal id (`YYYYMMDD-slug`) and puts it in every brief.
- At the end of a goal `master` runs `expire`, which calls `memory_expire` to delete that goal's notes and any already-expired rows. No login can delete rows directly.

## Database identity (level 3)
| Login | Agent names | Variable |
|---|---|---|
| `calendaby_master` | `master` | `CALENDABY_MEMORY_DB_URL_MASTER` |
| `calendaby_author` | `planner`, `implementer` | `CALENDABY_MEMORY_DB_URL_AUTHOR` |
| `calendaby_reviewer` | `plan-reviewer`, `code-reviewer`, `check-auditor`, `test-auditor` | `CALENDABY_MEMORY_DB_URL_REVIEWER` |
| `calendaby_tester` | the testers and checkers | `CALENDABY_MEMORY_DB_URL_TESTER` |

- All four are `NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`.
- **No fallback** to another login's variable or to the old one. A missing variable gives `MEMORY UNAVAILABLE`.
- **Agent name:** after connecting, the CLI runs `SELECT set_config('calendaby.agent', $1, false)`. The SQL function `memory_agent()` returns that value only if it belongs to `current_user`, otherwise NULL, so nothing is allowed.
- **The value is client-set and spoofable within a login:** a holder of a login can claim any name in it, and so read that name's notes and handoffs. It cannot claim a name from another login.
- `openDb` also refuses a login with `rolsuper` or `rolbypassrls`, and a `current_user` other than the expected login.
- A policy refusal (`42501`) maps to a fixed "not permitted" reason, with nothing stored.
- A test checks that the SQL maps every `AgentName` to the same login as `access.ts`.

## Setup SQL
No tables exist yet (as reported), so `01` and `02` are changed directly. Both are safe to re-run, contain no password and never change one. No `psql` image or host `psql` is needed:
```powershell
Get-Content -Raw tools/agent-memory/sql/01-database.sql | docker exec -i calendaby-memory-db psql -U postgres -d postgres
Get-Content -Raw tools/agent-memory/sql/02-schema.sql | docker exec -i calendaby-memory-db psql -1 -v ON_ERROR_STOP=1 -U postgres -d calendaby_memory -f -
```
`02` runs as **one transaction** (`psql -1`) with `ON_ERROR_STOP`, so it applies completely or not at all. `-1` only takes effect with `-f` or `-c`, hence `-f -` for piped input (from memory; check on first run). Re-running is safe because every policy and named constraint is dropped with `DROP POLICY IF EXISTS` or `DROP CONSTRAINT IF EXISTS` and then created.

`sql/01-database.sql`:
- Creates the four logins and the database only if missing, and sets the login attributes above.
- Creates `calendaby_expirer NOLOGIN BYPASSRLS`, used only to own `memory_expire`.
- Revokes CONNECT and TEMPORARY on the database from PUBLIC and grants CONNECT to the four logins.

`sql/02-schema.sql`, table:
```sql
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE IF NOT EXISTS memory_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  goal text NOT NULL,
  task text,
  kind text NOT NULL CHECK (kind IN ('spec','plan','decision','finding','handoff','note')),
  agent text NOT NULL,
  to_agent text,
  body text NOT NULL CHECK (length(body) <= 6000),
  embedding vector(768),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  CHECK ((kind = 'handoff') = (to_agent IS NOT NULL))
);
```
Then:
- `to_agent` gets a named CHECK against the known agent names (drop if exists, then add).
- `ENABLE ROW LEVEL SECURITY`. Revoke everything on the table from PUBLIC and the logins; grant USAGE on the schema and SELECT on the table to the four. INSERT is granted **on named columns only**: `goal, task, kind, agent, to_agent, body, embedding, expires_at`. `created_at` (and `id`) cannot be supplied. **No login gets DELETE or UPDATE.**
- **Every policy names its login with `TO <login>`.** No policy applies to PUBLIC.
- **INSERT policies:** `agent = memory_agent()`, so a row cannot claim another login's name, and:
  - master: `spec`, `decision`;
  - author: `handoff`, `note`, and `plan` only when the name is `planner`;
  - reviewer and tester: `finding`, `handoff`, `note`;
  - `expires_at` is bounded: notes must have one, no later than `now() + interval '24 hours'`; handoffs must have one, no later than `now() + interval '720 hours'` (hours, not `'30 days'`, which differs across a DST change); other kinds have none. Both match `RETENTION_HOURS` in `memory.ts`.
- So only the master login can record a decision.
- Rows with no expiry are permanent: only the Postgres superuser can correct or remove them.
- **`memory_agent()`** is `SECURITY INVOKER` and reads `current_setting('calendaby.agent', true)`, so an unset name gives NULL instead of an error.
- **SELECT policies:** the row is not expired, `memory_agent()` is not NULL, and:
  - `spec`, `plan`, `finding`: all four logins;
  - `decision`: all but the tester login;
  - `handoff`: only where `to_agent = memory_agent()`, `master` included;
  - `note`: only where `agent = memory_agent()`.
- **`memory_expire(goal)`:** `SECURITY DEFINER`, owned by `calendaby_expirer`, `SET search_path = pg_catalog, public, pg_temp`, refers to the table as `public.memory_entries`, and deletes exactly `WHERE (kind = 'note' AND goal = $1) OR expires_at <= now()`. It returns the number deleted. The expirer gets USAGE on the schema and SELECT, DELETE on the table. Revoke EXECUTE from PUBLIC and grant it only to `calendaby_master`. Changing the owner may need a temporary CREATE grant on the schema.

Two traps (Postgres behaviour from memory; the manual checks must confirm it):
1. `INSERT ... RETURNING` also applies the SELECT policy, so writing a handoff to someone else would fail. **Remove `RETURNING id`** and change `queries.sql.ts`, `memory.ts`, the result type and the tests.
2. `DELETE ... WHERE` only reaches rows the caller can select, so `master` could not delete others' notes. **`EXPIRE_SQL` becomes `SELECT memory_expire($1)`.**

Also:
- No vector index; an exact scan is enough at this size.
- `CREATE TABLE IF NOT EXISTS` does not alter an existing table. Once a table exists, later schema changes need a new numbered file.
- That identity columns need no separate sequence grant is from memory; `health` must prove an insert works.
- A new login has no password. Set it with interactive `\password` (or a SCRAM-SHA-256 verifier), never as plain text in a statement or file.

## Least tools (level 1)
| Definition | `tools:` |
|---|---|
| `implementer` | `Read, Edit, Write, Grep, Glob, PowerShell, Skill` |
| `browser-tester` | `Read, Glob, PowerShell, ToolSearch`, plus the browser tools below |
| `lint-checker` | `PowerShell, Read, ToolSearch, mcp__claude-vscode__getDiagnostics` |
| all others | keep their current lists |

- `implementer` and `browser-tester` had no `tools:` line when read, so they inherited every session tool.
- **Browser tools (names from memory, unverified):** `browser_navigate`, `browser_snapshot`, `browser_click`, `browser_type`, `browser_fill_form`, `browser_select_option`, `browser_press_key`, `browser_wait_for`, `browser_resize`, `browser_take_screenshot`, `browser_console_messages`, `browser_close`, each prefixed `mcp__playwright__`. A plugin install uses another prefix. Read the real names from `/mcp` first.
- Leave out script evaluation and file upload.
- Drop the Chrome tools (`mcp__claude-in-chrome__*`), which drive the owner's signed-in browser, and update the definition text (owner: yes). With no Playwright MCP connected, the stage is reported as not run.
- A test requires every `.claude/agents/*.md` to have a `tools:` line, no bare `mcp__` server or wildcard, and a name listed in `AgentName`.
- After the change, check that each agent can still hand back its report.

## Agent hook (level 2)
- Files: `.claude/settings.json` (new, committed), `.claude/hooks/agent-guard.mjs` (Node built-ins only), `.claude/hooks/agent-guard.test.mjs`. The hook command locates the script through `$CLAUDE_PROJECT_DIR` (expansion on Windows unverified; the probe checks it).
- `PreToolUse`, matcher `Bash|PowerShell|Read|Grep|Glob|Edit|Write`.
- **Telling agents from the main session (from memory, unverified on Claude Code 2.1.326):** hook input carries `agent_id` and `agent_type` for subagent calls and no `agent_id` for the main session. A probe must prove this first. If it is false, stop and ask the owner.

**Shell tools, for agent calls (exit 2 with a short reason):**
- `docker`, `docker-compose`, `psql`, `set` and `printenv` are matched **only in command position**: at the start, or after a separator, pipe, `&&`, `||`, call operator or subshell opening. The same words inside paths, arguments or longer words (`Set-Location`, `offset`, `settings`, `reset`) pass.
- Listing the whole environment is refused: `Env:` with no name or with a wildcard, and bare `set` or `printenv`.
- Any text containing `CALENDABY_MEMORY_DB` is refused.
- Other named variables are allowed, such as `$env:APPDATA` (fallow uses it), `$env:SKIP_ANDROID_INSTALL` and `$env:VITE_CLERK_PUBLISHABLE_KEY`.
- `git commit`, `push`, `add`, `stash`, `checkout` and `reset`, including forms such as `git -C <dir> commit`.
- `.env` and `.env.*` files named as targets, except `.env.example`.

**File tools:** `.env` is judged by the **target path or glob**, never by the search pattern (searching source for the text `.env` is allowed). `.env.example` is allowed. Edit and Write on `.claude/settings*.json`, `.claude/hooks/` and `.claude/agents/` are refused. Edit and Write are judged by path, not content.

The tests include **the exact commands written in every agent definition**, which must all be allowed, as well as each refusal.

The main session is not restricted. Unreadable input exits 2. A crash with another exit code, or a missing `node`, probably lets the call through (unverified).

**The hook is bypassable. Known gaps:**
- shell commands that write into `.claude/`;
- the `Monitor` and `NotebookEdit` tools, and MCP tools, which the matcher does not cover;
- a script written to a file and then run, encoded or concatenated commands, `node -e`;
- searches that reach an `.env` file indirectly.

It stops mistakes, not intent.

**Review and later changes:** the hook script, its tests and the `settings.json` entry are reviewed before Z12. After Z12 agents cannot edit hooks or definitions. Recommended default (a decision for the owner, not yet answered): the owner makes later hook and definition changes, or temporarily removes the rule while a reviewed change is made.

## Containers
`tools/agent-memory/compose.yaml` (project name `calendaby-memory`) describes both services:

| Service | Container | Image | Volume and mount | Port |
|---|---|---|---|---|
| `db` | `calendaby-memory-db` | `pgvector/pgvector:pg18` | `calendaby-memory-db` at `/var/lib/postgresql` | `127.0.0.1:5439:5432` |
| `ollama` | `calendaby-ollama` | `ollama/ollama`, pinned by the digest under Embeddings | `calendaby-ollama` at `/root/.ollama` (unverified) | `127.0.0.1:11434:11434` |

Not clashing with, or destroying, what exists:
- Declare both volumes with their explicit `name:` and `external: true`. Compose then reuses them and never creates or removes them, including on `down -v`.
- On a machine without them, the owner first runs `docker volume create <name>`. An empty database volume also needs a one-time `POSTGRES_PASSWORD`, passed from the owner's shell and never written in the file.
- The container names match the hand-started ones, so `up` fails with a name conflict until the owner replaces them: `docker stop <container>`, `docker rm <container>` (without `-v`), then `docker compose -f tools/agent-memory/compose.yaml up -d`.
- Before removing a hand-started container, check with `docker inspect` that its data is in the named volume above. If it is not, stop.
- Agents do not stop or remove containers or volumes.
- `restart: unless-stopped`. A GPU reservation is optional.

## Embeddings
Model `embeddinggemma` in the Ollama container. Verified 2026-12-02:
- Ollama 0.40.19, image `ollama/ollama@sha256:7e8c7ba387b11b09dcce1eff1118b1ab433564ed263434a7730c209f2ee346f4`.
- Embedding length 768; context length 2048.
- The Ollama template is just `{{ .Prompt }}`, so Ollama adds no prefix and the tool adds the prefixes itself.
- `/api/embed` with `truncate: false` rejects over-long input with "the input length exceeds the context length".
- The containers `calendaby-ollama` and `calendaby-memory-db` are running.

Still unverified (from memory), the prefix strings themselves. With them, a related text scored 0.643 and an unrelated one 0.104, which does not confirm the exact wording.
- Query prefix `task: search result | query: `.
- Document prefix `title: none | text: `.

`health` fails if the vector length is not 768. If the input is too long or the call fails, the row is stored with a NULL embedding. Rows are not backfilled in this version.

## Failure behaviour
- `cli.ts` statically imports only Node built-ins and loads the rest with `await import` inside a `try`. Missing `node_modules` prints the unavailable line with `run npm ci in tools/agent-memory`. `zod` also resolves from the root `node_modules`, so the missing-module test relies on `pg`.
- Unavailable (variable, packages, Docker or container down, login or query): `MEMORY UNAVAILABLE: <fixed reason>. Carry on and say so in your report.` Exit 0 for `recall`, `remember` and `expire`; exit 1 for `health`.
- A failed `remember` also says `Nothing was stored.` If the connection drops or times out after the insert was sent, it says `Storage not confirmed; recall before retrying.` instead.
- Usage errors and guard refusals exit 2 and say nothing was stored: bad or missing arguments, unknown agent, forbidden kind, empty or oversize body, detected secrets. They are checked before any connection. A refusal never echoes the matched text.
- Embedder failure is not a failed `remember`: the row is stored with a NULL embedding and the output says so.
- No `pg` or network error text is passed through. Map known codes to fixed reasons; the rest is "database error". The URL is never printed.
- 3 second connect and 5 second query timeout; no retries or queue; `ssl: false`, which is fine on loopback.
- Each run uses only the variable for the caller's login.
- The CLI refuses to continue with a superuser or `BYPASSRLS` login. This check runs after login, so it only catches misconfiguration and protects nothing. The README says so.
- `guard.ts` rejects database URLs, API keys, private key blocks, bearer tokens and email addresses. It cannot detect family data such as names, so agent instructions forbid storing it.

## App isolation
- `src/devToolsIsolation.test.ts`, run by the root Vitest, scans `src`, `api`, `agent`, `backend`, `scripts`, `index.html`, `vite.config.ts` and `capacitor.config.ts`, excluding itself.
- The detector and its sample violations stay inside that one test file.
- In directories it reads source extensions only (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`), plus `index.html`. It skips `node_modules` and every entry starting with a dot (`agent/` holds `.venv` and `.env`).
- It fails if an import, dynamic load, or `index.html` `src`/`href` resolves into `<root>/tools/` (including root-absolute `/tools/...`), if a scanned file mentions the prefix `CALENDABY_MEMORY_DB`, or if the root `package.json` lists `pg`.
- Match resolved paths, not the bare word "tools". Sample violations, including an HTML one, prove the detector fails.
- `vite.config.ts`: add `tools/**` and `.claude/**` to `test.exclude` (the hook tests run with `node --test`, not the root Vitest) and `**/tools/**` to `server.watch.ignored`.
- `.fallowrc.json`: ignore `tools/**` (verify the key by running fallow).
- Add `.vercelignore` with `/tools`. Oxlint keeps covering `tools/`. `tsc -b` includes do not reach it.
- The fallow and Vitest exclusions are checked again after slice 2 or 3, when `tools/` has real files and tests.
- No connection line in any `.env` file, including `.env.example`. The tool README documents the variables.
- The dev server inherits user environment variables; the isolation test ensures app code does not read these.

## Owner steps
Do these after Z7, when the tool and its README use the four logins.
1. If the containers were not started by `compose.yaml`, pull the pinned image and replace them as described under Containers; then make sure the model is pulled: `docker compose -f tools/agent-memory/compose.yaml exec ollama ollama pull embeddinggemma`.
2. Check that no table exists: `docker exec -i calendaby-memory-db psql -U postgres -d calendaby_memory -c "\dt"`.
3. Run `01`, then `02`, as under Setup SQL.
4. `docker exec -it calendaby-memory-db psql -U postgres`, then `\password` for each of the four logins, with different passwords. Use letters and digits only, or percent-encode other characters in the URL.
5. Add the user variables in the Windows environment variables dialog, each pointing at `127.0.0.1:5439/calendaby_memory`.
6. Restart **every** editor window and Claude Code session.
7. `npm ci --prefix tools/agent-memory`, then `node tools/agent-memory/cli.ts health`.
8. **Only after `health` passes**, retire the old identity: `docker exec -it calendaby-memory-db psql -U postgres -d calendaby_memory`, `DROP OWNED BY calendaby_agents;`, `DROP ROLE calendaby_agents;`, then delete `CALENDABY_MEMORY_DB_URL`.
9. In `.claude/settings.local.json`, remove the allow rules for `git add` and `git push`.
10. Review the new `.claude/settings.json` before accepting the hook.


## Slices
One implementer each, in order, at most 4 minutes (estimate, untested), test first. No test uses the network, a database or a model, and none is skipped. This document is slice 0.

**Earlier slices 1-12** (isolation test; scaffold; `access.ts`; `guard.ts`; SQL and queries; `remember`; `recall`; `expire` and errors; `db.ts`; `embed.ts` and `compose.yaml`; `cli.ts` arguments and failures) were built on the single-credential design. Their source and test files were present when the planner read the folder; the planner did not run them. The Z slices change them.

- **Z1 (built, as reported by master control).** Agent definition test, then the tool lists for `implementer`, `lint-checker` and `browser-tester`.
- **Z2.** `01` SQL. Tests: four logins, their attributes, no password. Update the isolation test to the `CALENDABY_MEMORY_DB` prefix.
- **Z3.** `02` grants, `memory_agent()`, INSERT and SELECT policies. Tests on the SQL text: no DELETE or UPDATE grant to a login, row-level security enabled, name mapping matches `access.ts`, and the policy intervals (`'24 hours'`, `'720 hours'`) match `RETENTION_HOURS`.
- **Z4a.** `memory_expire` and the expirer role; new `EXPIRE_SQL`. Tests: the exact predicate, search path, EXECUTE for master only.
- **Z4b.** Drop `RETURNING`; update `queries.sql.ts`, `memory.ts`, the result type, CLI output and tests.
- **Z5.** `db.ts`: set the agent name, check the login, refuse superuser and bypass. Fake client.
- **Z6a.** `cli.ts`: variable per login, no fallback, no `.env` fallback.
- **Z6b.** `failure.ts` `42501` mapping and `health` for four logins.
- **Z7.** Tool `README.md`: owner steps, both piping examples, the limits, manual checks, unverified prefix strings.
- **Z8.** Hook probe: record the real input fields for a main-session call and a subagent call, check `$CLAUDE_PROJECT_DIR`, then delete the probe. Master control does the spawning. A restart of Claude Code is allowed if the probe needs it to load, outside the 4 minutes.
- **Z9.** Hook script and tests: each refusal, allowed look-alikes (`.env.example`, `git status`), main session allowed, bad input, and the exact commands from every agent definition allowed. Add the hook tests to the tool's `test` script. Exclude `.claude/**` from the root Vitest. The hook is reviewed before Z12.
- **Z10.** Agent definitions: a short "Shared memory" section each (own name, goal id from the brief, recall first, what to write, piping form, never pass another name, no family data or secrets, carry on if unavailable).
- **Z11.** `SKILL.md` (goal id, master records decisions, runs `expire`, reports unavailability), `docs/STATUS.md`, `docs/TECH_STACK.md`, `AGENTS.md`.
- **Z12.** Register the hook in `.claude/settings.json`. Main session, last, because the hook then stops agents editing definitions and hooks.

While this feature is built or changed, run both `npm run check` and `npm run check --prefix tools/agent-memory`. The root check and pre-commit hook do not run the tool's tests.

## Success criteria
- [ ] Root and tool checks pass.
- [ ] Root `package.json` and lockfile are unchanged.
- [ ] The isolation detector catches every sample violation.
- [ ] Every agent definition has an explicit `tools:` line.
- [ ] The hook tests pass, and the probe confirmed how agents are told from the main session.
- [ ] With no variable or no `node_modules`, `recall` exits 0 and `remember` also says nothing was stored.
- [ ] Usage errors and guard refusals exit 2.
- [ ] Manual: `health` passes for all four logins.
- [ ] Manual: both shell examples round-trip unchanged.
- [ ] Manual: replacing the containers keeps the database and its data.

Manual checks on the real database (tests use none). Use fake text under a throwaway goal:
- [ ] A planner handoff to `code-reviewer` succeeds; `code-reviewer` sees it; `planner`, `master` and `plan-reviewer` do not.
- [ ] A note by `code-reviewer` is invisible to `master` and `plan-reviewer`.
- [ ] `code-reviewer` cannot see a note written by `implementer`.
- [ ] `unit-tester` sees no decisions.
- [ ] After `master` runs `expire`, the note's author no longer sees it.

- [ ] A wrong password is refused when connecting **from the host** to `127.0.0.1:5439` (for example `health` with a deliberately wrong URL in one shell). Connecting to `127.0.0.1` inside the container does not test this.

Raw SQL, through `docker exec -it calendaby-memory-db psql -h 127.0.0.1 -U <login> -d calendaby_memory` (the image may not ask for a password inside the container, so this tests permissions only, not authentication):
- [ ] As the author login, inserting a `decision`, or `agent = 'master'`, fails; setting `calendaby.agent` to `master` then selecting returns nothing.
- [ ] With no agent name set, select returns nothing and insert fails.
- [ ] As any login, `DELETE` and `UPDATE` fail. As any login but master, `memory_expire` fails.
