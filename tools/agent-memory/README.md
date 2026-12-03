# Agent memory

Shared memory for the agents that develop Calendaby: a command-line tool backed by Postgres with pgvector, with embeddings from Ollama, both in Docker on this PC. It is never part of the app. The design is in [the plan](../../docs/PLAN_AGENT_MEMORY.md).

**State:** the code has unit tests that use no database, network or model. The setup below and `health` have not been run against the live database.

## Owner steps

These are for the owner, not for agents. Run them from the repository root in PowerShell 7, in this order.

1. If the containers were not started by `compose.yaml`, replace them. First check with `docker inspect <container>` that its data is in the named volume (`calendaby-memory-db` at `/var/lib/postgresql`, `calendaby-ollama` at `/root/.ollama`). If it is not, stop (the Ollama mount path is unverified). Then run this; never add `-v` to `docker rm`:

   ```powershell
   docker compose -f tools/agent-memory/compose.yaml pull
   docker stop calendaby-memory-db calendaby-ollama
   docker rm calendaby-memory-db calendaby-ollama
   docker compose -f tools/agent-memory/compose.yaml up -d
   docker compose -f tools/agent-memory/compose.yaml exec ollama ollama pull embeddinggemma
   ```

   On a machine without the volumes, first run `docker volume create <name>` for each. An empty database volume also needs a one-time `POSTGRES_PASSWORD`, passed from your shell and never written in a file.
2. Check that no table exists:

   ```powershell
   docker exec -i calendaby-memory-db psql -U postgres -d calendaby_memory -c "\dt"
   ```

3. Run `sql/01`, then `sql/02`:

   ```powershell
   Get-Content -Raw tools/agent-memory/sql/01-database.sql | docker exec -i calendaby-memory-db psql -U postgres -d postgres
   Get-Content -Raw tools/agent-memory/sql/02-schema.sql | docker exec -i calendaby-memory-db psql -1 -v ON_ERROR_STOP=1 -U postgres -d calendaby_memory -f -
   ```

   `02` is meant to run as one transaction. That `-1` applies with `-f -` on piped input is from memory; check it on the first run.
4. Set a different password for each login. Open `docker exec -it calendaby-memory-db psql -U postgres`, then run `\password calendaby_master`, `\password calendaby_author`, `\password calendaby_reviewer` and `\password calendaby_tester`. Use letters and digits only. Never put a password in a statement or a file.
5. In the Windows environment variables dialog, add these four user variables. Each has the form `postgresql://<login>:<password>@127.0.0.1:5439/calendaby_memory`.

   | Variable | Login | Agent names |
   | --- | --- | --- |
   | `CALENDABY_MEMORY_DB_URL_MASTER` | `calendaby_master` | `master` |
   | `CALENDABY_MEMORY_DB_URL_AUTHOR` | `calendaby_author` | `planner`, `implementer`, `simplifier`, `dead-code-remover` |
   | `CALENDABY_MEMORY_DB_URL_REVIEWER` | `calendaby_reviewer` | `plan-reviewer`, `code-reviewer`, `standards-reviewer`, `check-auditor`, `test-auditor` |
   | `CALENDABY_MEMORY_DB_URL_TESTER` | `calendaby_tester` | the testers and checkers |

   Do not put them in any `.env` file; the tool never reads one.
6. Restart **every** editor window and Claude Code session.
7. Install and check:

   ```powershell
   npm ci --prefix tools/agent-memory
   node tools/agent-memory/cli.ts health
   ```

8. **Only after `health` passes**, retire the old identity: in `docker exec -it calendaby-memory-db psql -U postgres -d calendaby_memory`, run `DROP OWNED BY calendaby_agents;` and `DROP ROLE calendaby_agents;`. Then delete the variable `CALENDABY_MEMORY_DB_URL`.
9. In `.claude/settings.local.json`, remove the allow rules for `git add` and `git push`.
10. Review the new `.claude/settings.json` before accepting the hook (it is added by a later slice).

## Use

```text
node tools/agent-memory/cli.ts remember --agent <name> --goal <id> --kind <kind> [--task <slug>] [--to <agent>]   (body on stdin)
node tools/agent-memory/cli.ts recall   --agent <name> --goal <id> [--query "<text>"] [--limit 5]
node tools/agent-memory/cli.ts expire   --agent master --goal <id>
node tools/agent-memory/cli.ts health
```

The goal id is `YYYYMMDD-slug`. `--to` is required for a handoff and forbidden otherwise.

PowerShell 7 (the closing `'@` starts at column 0). Windows PowerShell 5.1 is not supported, because it loses non-ASCII text:

```powershell
@'
First line with "double" and 'single' quotes, $dollar and `backtick`.
Second line: café, 36.6 °C, 赤ちゃん
'@ | node tools/agent-memory/cli.ts remember --agent planner --goal 20261202-memory --kind note
```

Bash:

```bash
node tools/agent-memory/cli.ts remember --agent planner --goal 20261202-memory --kind note <<'EOF'
First line with "double" and 'single' quotes, $dollar and `backtick`.
Second line: café, 36.6 °C, 赤ちゃん
EOF
```

When memory is unavailable the tool prints `MEMORY UNAVAILABLE: ...` and exits 0 (`health` exits 1). Usage errors and refusals exit 2 and store nothing.

## Limits

- **This is not zero trust.** All four connection strings are user variables that every process inherits, and a shell can reach the Postgres superuser through `docker exec`. A broker and sandboxed agents are deferred.
- The agent name is self-declared within a login: a holder of a login can claim any of its names and read their notes and handoffs.
- The superuser and `BYPASSRLS` refusal runs after login, so it only catches misconfiguration and protects nothing.
- Memory exists only on this PC while Docker runs. The volume is not backed up. Anything that must last belongs in `docs/`.
- Bodies are at most 6000 characters, handoffs 2000. Notes expire after 24 hours, handoffs after 30 days; other kinds stay, and only the superuser can correct or remove them.
- `recall` returns 5 entries by default, 8 at most.
- The guard rejects database URLs, API keys, private keys, bearer tokens and email addresses. It cannot detect family data such as names: never store it.
- A row whose embedding failed is stored without one and is not backfilled.
- `CREATE TABLE IF NOT EXISTS` does not alter an existing table; once it exists, later schema changes need a new numbered file.
- The embedding prefixes `task: search result | query: ` and `title: none | text: ` are **unverified** (from memory).

## Manual checks

None of these has been run. Use fake text under a throwaway goal.

- [ ] `health` passes for all four logins.
- [ ] Both shell examples round-trip unchanged.
- [ ] Replacing the containers keeps the database and its data.
- [ ] A planner handoff to `code-reviewer` is seen by `code-reviewer`, not by `planner`, `master` or `plan-reviewer`.
- [ ] A note by `code-reviewer` is invisible to `master` and `plan-reviewer`.
- [ ] `code-reviewer` cannot see a note written by `implementer`.
- [ ] `unit-tester` sees no decisions.
- [ ] After `master` runs `expire`, the note's author no longer sees it.
- [ ] A wrong password is refused **from the host** (for example `health` with a deliberately wrong URL in one shell).

Permissions only, with raw SQL through `docker exec -it calendaby-memory-db psql -h 127.0.0.1 -U <login> -d calendaby_memory` (the image may not ask for a password inside the container):

- [ ] As the author login, inserting a `decision` or `agent = 'master'` fails; setting `calendaby.agent` to `master` and selecting returns nothing.
- [ ] With no agent name set, select returns nothing and insert fails.
- [ ] As any login, `DELETE` and `UPDATE` fail. As any login but master, `memory_expire` fails.

## Development

```powershell
npm run check --prefix tools/agent-memory
```

The root `npm run check` and the pre-commit hook do not run these tests.
