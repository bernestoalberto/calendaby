# Plan: Harness- & Domain-Agnostic Agent Orchestration Framework

## Goal

Extract and generalize Calendaby's agent orchestration (`.claude/skills/orchestrate/`, `.claude/agents/`, and `tools/agent-memory/`) into a **standalone, exportable framework** that:

1. **Works for any domain, not just software development** — business operations, finance, legal/compliance, marketing, customer support, research, or software engineering.
2. **Is harness- and model-agnostic** — the same orchestration definition runs on Claude Code, Google Antigravity / Gemini, OpenAI / Codex, OpenRouter, local open LLMs (Ollama / vLLM), or embedded inside another application's TypeScript runtime.
3. **Preserves the safety invariants already proven in Calendaby** — strict separation of duties (no worker evaluates its own work), bounded feedback loops, per-task timeouts, resource locking, garbage collection, human-in-the-loop gates, and role-scoped shared memory.
4. **Stays completely decoupled from Calendaby app code** — lives in its own standalone package under `tools/orchestration/` (zero imports from `src/`, `backend/`, or `agent/`), ready to be moved to its own repository or published to npm later.

---

## Why the current setup cannot be exported

| Current coupling | Where it lives | What breaks outside Calendaby |
|---|---|---|
| Hardcoded 11-step software pipeline (`planner`, `implementer`, `lint-checker`, `e2e-tester`, ...) | `.claude/skills/orchestrate/SKILL.md` | Assumes git commits, Vitest, Playwright, Android APK, and code diffs. |
| Hardcoded repo paths & shell commands (`Set-Location C:\store_work\calenbaby`, `AGENTS.md`, `playwright.tmp.config.ts`) | `.claude/agents/*.md` (16 files) | Cannot be reused in another repo or non-code workspace. |
| Harness lock-in (`SendMessage`, `TaskStop`, `mcp__claude-vscode__getDiagnostics`, `model: sonnet`, `.claude/` layout) | `.claude/skills/orchestrate/SKILL.md`, `.claude/agents/*.md` | Tied to Claude Code's tool names, model names, and directory conventions. |
| Hardcoded agent enum, roles, DB logins, and env vars (`AgentName`, `calendaby_master`, `CALENDABY_MEMORY_DB_URL_*`) | `tools/agent-memory/memory.model.ts`, `access.ts`, `sql/02-schema.sql` | Adding a business agent (e.g. `analyst`, `compliance-reviewer`) requires editing core TypeScript and hand-editing SQL RLS policies. |

---

## Architecture overview

The framework splits into **four clean layers**, with dependencies pointing strictly inward to `core`:

```text
                    +-------------------------------------------+
                    |           Domain Packs (Data)             |
                    |  calendaby-dev | business-ops | custom... |
                    +---------------------+---------------------+
                                          | validated by Zod
                                          v
+--------------------+   +--------------------------------+   +--------------------+
| Harness Compilers  |-->|   Core Schema & Invariants     |<--| Programmatic       |
| - claude-code      |   |  (DomainPack, Stage, Policy,   |   | Runtime Engine     |
| - antigravity      |   |   Separation-of-Duties, Locks) |   | (ModelAdapter,     |
| - generic-markdown |   +----------------+---------------+   |  Runner, Scheduler)|
+--------------------+                    |                   +---------+----------+
                                          v                             |
                         +--------------------------------+             |
                         |   Generalized Memory Layer     |<------------+
                         |  (MemoryStore interface,       |
                         |   Pack-driven Access & Guard,  |
                         |   Postgres RLS SQL generator,  |
                         |   InMemory / SQLite / Postgres)|
                         +--------------------------------+
```

### 1. Core Schema & Invariants (`core/`)

Everything domain-specific is data in a **Domain Pack** (`pack.json`), validated at load time with Zod. Core code contains zero references to software development, git, or Calendaby.

Key types (all in `*.model.ts` per `docs/CODE_STANDARDS.md`):

- **`DomainPack`**: top-level manifest (`id`, `name`, `version`, `namespace`, `roles`, `artifacts`, `agents`, `pairs`, `policies`, `workflows`, `cleanup`).
- **`RoleDefinition`**: abstract capability/privilege group (e.g., `coordinator`, `author`, `evaluator`, `verifier` — or business roles like `analyst`, `approver`, `auditor`). Declares:
  - `reads`: artifact kind IDs
  - `writes`: artifact kind IDs
  - `loginGroup`: optional DB/broker privilege group
  - `canExpireMemory`: boolean (default `false`; `true` for coordinator)
- **`ArtifactKind`** (replaces hardcoded `spec | plan | decision | finding | handoff | note`):
  - `id` (slug), `maxLength`, `ttlHours` (`number | null`), `addressed` (requires recipient agent, e.g. `handoff`), `privateToAuthor` (e.g. `note`), `crossGoal` (recalled across goals, e.g. `decision` and **`lesson`** — fixes from past code/quality/compliance reviews stored in RAG memory so agents do not repeat the same mistakes), `untrustedHeadingForRoles` (e.g. marks author handoffs as `UNVERIFIED CLAIMS` when shown to evaluators).
- **`AgentDefinition`**:
  - `id`, `role`, `description`, `instructions` (inline or relative markdown file), `skills` (named refs)
  - `capabilities`: abstract tool intents — e.g. `files.read`, `files.write`, `shell.exec`, `web.search`, `browser.drive`, `memory.use`, `diagnostics.read`, or custom domain capabilities like `crm.read`, `erp.write`
  - `mutates`: boolean (mutating agents serialize on shared resources; read-only agents may run in parallel)
  - `resources`: optional lock names (e.g. `repo-worktree`, `browser-port`, `billing-ledger`)
  - `timeoutSeconds`: default `300`, `warnAtSeconds`: default `240`
  - `modelTier`: abstract tier (`fast` | `balanced` | `reasoning`) — never a vendor model ID
- **`EvaluationPair`** (Separation of Duties):
  - `worker`: agent ID (or array of worker IDs)
  - `evaluator`: agent ID (or array of evaluator IDs)
  - `maxRounds`: default `2` (escalates to human owner after `maxRounds` without agreement)
  - **Core invariant (enforced at pack validation):** an agent can never evaluate itself (`worker !== evaluator`), and an evaluator cannot share a mutating write capability on the same artifact without an explicit override.
- **`PolicyGate`** (Human-in-the-Loop):
  - Named escalation triggers where orchestration **must pause and ask the owner** (e.g. dev: `git-push`, `data-loss`, `medical-content`; business: `spend-over-threshold`, `external-send`, `legal-binding`).
  - `guardRules`: extensible secret/PII patterns appended to the built-in secret guard (API keys, private keys, DB URLs, bearer tokens, etc.).
- **`WorkflowDefinition`** (Stages):
  - Ordered stages supporting:
    - `single`: one agent runs alone
    - `parallel`: multiple read-only (or disjoint-resource) agents run concurrently
    - `fanout`: one agent template runs N times in parallel, each briefed with one item from a named list (replaces the hardcoded 8-point `standards-reviewer` — works equally for 5 regional compliance checks or 10 vendor quotes)
    - `evaluate`: pairs a worker stage with its declared evaluator(s) and runs the bounded feedback loop
    - `gate`: pauses for explicit owner approval before continuing
  - `onFail`: target stage ID to loop back to when a blocking finding or failed check occurs.
- **`CleanupRule`**:
  - Declarative post-stage garbage collection (stop timers, release resource locks, delete scratch patterns created by the run, never touch pre-existing owner assets).

### 2. Harness-Agnostic Layer: Compilers + Runtime Engine

Different users and apps run LLMs in two fundamentally different ways. The framework supports **both** from the same `DomainPack`:

#### A. Static Harness Compilers (`compilers/`)
For prompt-driven agent harnesses (IDE/CLI assistants that manage their own subagents):
- A `HarnessCompiler` takes a validated `DomainPack` + a `HarnessProfile` (which maps abstract `capabilities` → native tool names and `modelTier` → native model names) and emits ready-to-use files:
  - **`claude-code`**: emits `.claude/skills/orchestrate/SKILL.md` and `.claude/agents/*.md`
  - **`antigravity`**: emits `.agents/skills/orchestrate/SKILL.md` and subagent/workflow definitions
  - **`generic-markdown`**: emits portable `ORCHESTRATION.md` + `agents/*.md` with zero vendor-specific tool names (works with OpenAI Codex, OpenCode, Cursor, Gemini CLI, or manual copy-paste into any LLM)
- A `check-drift` CLI command verifies that generated harness files match the pack (so packs stay the single source of truth).

#### B. Programmatic Runtime Engine (`runtime/`)
For running workflows directly from Node/TypeScript — inside another web app, a backend cron job, a business automation service, or a CLI — with **any LLM provider**:
- **`ModelAdapter` interface** (tiny, zero vendor dependency in core):
  ```ts
  export type ModelMessage = { role: 'system' | 'user' | 'assistant' | 'tool'; content: string }
  export type ModelRequest = { tier: ModelTier; messages: readonly ModelMessage[]; tools?: readonly ToolSpec[]; signal: AbortSignal }
  export type ModelResponse = { text: string; toolCalls?: readonly ToolCall[]; usage?: TokenUsage }
  export type ModelAdapter = { complete: (req: ModelRequest) => Promise<ModelResponse> }
  ```
- **Provider adapters** (thin, optional shims — core does not import them):
  - OpenAI-compatible HTTP adapter (covers OpenAI, OpenRouter, Ollama, vLLM, LM Studio, Together, Groq — any open or hosted LLM with `/v1/chat/completions`)
  - Anthropic Messages adapter
  - Google Gemini adapter
  - Stub/replay adapter (for deterministic unit tests with zero network calls, per Code Standard #3)
- **`AgentRunner` & `Orchestrator`**:
  - Executes `WorkflowDefinition` stages with `AbortSignal` timeouts (`timeoutSeconds`), resource locks (`resources`), parallel fan-out, worker↔evaluator feedback loops (`maxRounds`), `GateHandler` callbacks for human approvals, and `CleanupRule` hooks.
  - Emits a structured `RunReport` (stage statuses, skipped stages + reasons, open decisions, artifacts produced, elapsed time).

### 3. Generalized Shared Memory (`memory/`)

Refactors `tools/agent-memory/` so nothing is hardcoded to Calendaby:
- **Pack-driven config**: `AgentName`, `Role`, `Kind`, TTLs, max lengths, and `loginGroup` are loaded from the active `DomainPack` instead of static enums.
- **Namespace-driven env vars**: `<NAMESPACE>_MEMORY_DB_URL_<LOGINGROUP>` (for Calendaby: `namespace: "calendaby"` preserves the exact existing `CALENDABY_MEMORY_DB_URL_MASTER`, `AUTHOR`, `REVIEWER`, `TESTER` variables!).
- **`MemoryStore` interface**:
  - `remember`, `recall`, `expire`, `health`
  - Implementations:
    1. `PostgresMemoryStore` (the existing pgvector + RLS implementation, generalized)
    2. `InMemoryStore` (for unit tests and lightweight ephemeral runs)
    3. *(Future/optional)* `SqliteMemoryStore` (for single-machine business apps that don't want Docker/Postgres)
- **SQL RLS Generator (`generatePostgresSchema(pack)`)**:
  - Deterministically generates `01-database.sql` and `02-schema.sql` (roles, `CHECK` constraints, `memory_agent()` mapping, per-login `INSERT`/`SELECT` RLS policies, `memory_expire()`) from any `DomainPack`.
  - Eliminates hand-editing SQL whenever a domain adds an agent or artifact kind.
- **CLI** (`orchestrate memory ...` or `node tools/orchestration/cli.ts memory ...`):
  - Same stdin-based `remember`, `recall`, `expire`, `health` commands, now taking `--pack <path>` (defaulting to `orchestration.pack.json` in the workspace root).

### 4. Packs: Proof of Abstraction (`packs/`)

To prove the abstraction is genuinely domain-agnostic and not "dev orchestration with renamed variables", we ship **two packs** side by side:

1. **`packs/calendaby-dev/`** — Calendaby's current development orchestration expressed as a `DomainPack` (16 agents, 8-point standards fan-out, 11-step feature workflow, `calendaby` memory namespace, `modern-web-guidance` & `tdd` skills). Compiling it to `claude-code` reproduces the existing `.claude/` behavior.
2. **`packs/examples/business-ops/`** — A non-development business workflow (e.g., **Client Proposal & Compliance Review**: `researcher` → `proposal-drafter` ↔ `commercial-reviewer` → parallel `legal-reviewer` + `finance-reviewer` + `brand-reviewer` → `executive-gate` human approval). Uses zero dev concepts (no git, no code, no tests) and runs end-to-end against the stub `ModelAdapter` and `InMemoryStore` in unit tests.

---

## Proposed directory layout

```text
tools/orchestration/                 # Standalone package (zero imports from Calendaby app)
  package.json                       # "type": "module", exports core/memory/compilers/runtime/cli
  tsconfig.json                      # Standalone strict TS 6.0 config (same as tools/agent-memory)
  README.md                          # How to author a pack, compile for a harness, or run via API
  core/
    pack.model.ts                    # Zod schemas & types for DomainPack, Agent, Role, Stage, Policy
    validate.ts                      # Structural invariants (separation of duties, DAG/cycles, refs)
    validate.test.ts
  memory/
    memory.model.ts                  # Pack-driven MemoryStore types & input validation
    access.ts                        # Pack-driven role/kind/handoff/note visibility checks
    guard.ts                         # Base secret guard + pack-supplied custom guard rules
    queries.sql.ts                   # Named SQL constants
    schema-gen.ts                    # Deterministic Postgres RLS SQL generator from DomainPack
    postgres-store.ts                # Postgres + pgvector MemoryStore
    in-memory-store.ts               # In-memory MemoryStore for tests & stateless runs
    embed.ts                         # Pluggable Embed adapter (Ollama default, OpenAI-compat, none)
    *.test.ts
  compilers/
    compiler.model.ts                # HarnessProfile, CompiledFile, CompileResult
    claude-code.ts                   # Emits .claude/skills/orchestrate/SKILL.md + .claude/agents/*.md
    antigravity.ts                   # Emits .agents/skills/orchestrate/SKILL.md + agent specs
    generic-markdown.ts              # Emits harness-neutral ORCHESTRATION.md + agents/*.md
    *.test.ts
  runtime/
    runtime.model.ts                 # ModelAdapter, ToolSpec, GateHandler, RunReport, StageResult
    engine.ts                        # Executes single, parallel, fanout, evaluate, gate stages
    locks.ts                         # Resource lock manager & AbortSignal timeout enforcement
    adapters/
      openai-compat.ts               # Works with OpenAI, OpenRouter, Ollama, vLLM, Groq, etc.
      stub.ts                        # Deterministic test adapter
    *.test.ts
  cli.ts                             # validate | compile | check-drift | sql-gen | memory | run
  cli.test.ts

packs/
  calendaby-dev/
    pack.json                        # Calendaby's dev orchestration pack
    agents/                          # Prompt bodies referenced by pack.json
  examples/
    business-ops/
      pack.json                      # Non-dev business workflow example
      agents/
```

---

## Dependency check (`docs/CODE_STANDARDS.md` rule 8)

- **Core, Compilers, Runtime**: **only `zod`** (already in the repo at `^4.6.7`, MIT, zero native addons, cross-platform). Node 22 built-in `fetch` handles OpenAI-compatible HTTP calls; Node 22 built-in `node:test` runs unit tests.
- **Postgres Memory**: **`pg`** (`^8.23.1`, MIT) and `@types/pg` — already vetted and installed in `tools/agent-memory/`.
- **Pack format**: **JSON** (`pack.json`) — native to Node/TypeScript, zero parser dependencies, easily validated by Zod and editor JSON Schema.
- **Root `package.json`**: untouched. The Calendaby PWA, backend, and Capacitor apps gain zero dependencies.

---

## Phased delivery plan

Each phase is a small, testable slice. No phase modifies Calendaby's app code (`src/`, `backend/`, `agent/`).

### Phase 1 — Core schema, validator & CLI skeleton
- Create `tools/orchestration/` (`package.json`, `tsconfig.json`, `core/pack.model.ts`, `core/validate.ts`, `cli.ts` with `validate`).
- Enforce invariants: no self-evaluation, all referenced agents/roles/artifacts/stages exist, no invalid stage loop targets, valid timeouts and TTLs, safe identifier slugs.
- **Success criteria:** `npm run check --prefix tools/orchestration` passes; unit tests cover valid packs and every rejected invariant (self-review, unknown role, missing stage target, bad TTL).

### Phase 2 — Generalized memory layer & Postgres RLS generator
- Port and generalize `tools/agent-memory/` into `tools/orchestration/memory/` driven by `DomainPack` (`MemoryStore` interface, `InMemoryStore`, `PostgresMemoryStore`, pack-driven `access.ts`, extensible `guard.ts`, `schema-gen.ts`).
- Ensure `packs/calendaby-dev/pack.json` with `namespace: "calendaby"` produces the exact same env vars (`CALENDABY_MEMORY_DB_URL_*`) and equivalent Postgres RLS policies as the existing live DB (zero data loss, no DB wipe required).
- Add `memory` and `sql-gen` subcommands to `cli.ts`.
- **Success criteria:** All memory access, guard, RLS SQL generation, and round-trip tests pass against `InMemoryStore` and fake `Db` without touching the live DB; existing `tools/agent-memory/` remains intact until Phase 5 cutover.

### Phase 3 — Harness compilers (`claude-code`, `antigravity`, `generic-markdown`)
- Implement `compilers/claude-code.ts`, `compilers/antigravity.ts`, and `compilers/generic-markdown.ts` with `HarnessProfile` capability & model-tier mappings.
- Add `compile --target <harness>` and `check-drift` CLI subcommands.
- **Success criteria:** Snapshot/structural tests confirm one `DomainPack` compiles cleanly to all three harnesses with correct tool mappings, model tiers, memory commands, and separation-of-duties rules.

### Phase 4 — Programmatic runtime engine & OpenAI-compatible adapter
- Implement `runtime/engine.ts`, `runtime/locks.ts`, `runtime/adapters/stub.ts`, and `runtime/adapters/openai-compat.ts`.
- Support all 5 stage kinds (`single`, `parallel`, `fanout`, `evaluate` with bounded feedback loop, `gate` with owner approval callback), per-stage timeouts, resource locks, and structured `RunReport`.
- Author `packs/examples/business-ops/` (non-dev business workflow) and run it end-to-end in tests using `StubModelAdapter` + `InMemoryStore`.
- **Success criteria:** Unit tests verify parallel execution, resource lock serialization, 2-round evaluator escalation, timeout abort, human gate pause/resume, and full `business-ops` workflow execution with zero network/model calls.

### Phase 5 — Migrate Calendaby onto `packs/calendaby-dev/`
- Express Calendaby's current `.claude/skills/orchestrate/SKILL.md` and 16 `.claude/agents/*.md` in `packs/calendaby-dev/`.
- Compile `.claude/` from the pack and verify functional parity against the current definitions.
- Update `AGENTS.md`, `docs/STATUS.md`, and `docs/TECH_STACK.md`; deprecate or replace `tools/agent-memory/` with a thin pointer (or remove once live `health` passes via the new CLI).
- **Success criteria:** `npm run check` (root) and `npm run check --prefix tools/orchestration` both pass; `cli.ts check-drift` passes for `.claude/`; live `memory health` passes against the existing Postgres container.

---

## Open decisions for the owner

Before Phase 1 starts, please confirm or adjust these defaults:

1. **Package location & naming:** Keep it at `tools/orchestration/` (default, matching `tools/agent-memory/`) or put it under `packages/orchestration/`? And do you have a preferred package name (default: `@calenbaby/orchestration` or generic `agent-orchestration`)?
2. **Pack format:** Default to **JSON** (`pack.json`, zero extra dependencies per rule 8) with separate `.md` files for long agent instructions, or do you prefer **YAML** (adds a YAML parser dependency)?
3. **Old `tools/agent-memory/`:** Keep `tools/agent-memory/` working untouched until Phase 5 cutover, then replace it with `tools/orchestration/memory/` (default), or keep `tools/agent-memory/` as a separate sibling package forever?
4. **Priority order:** Build all 5 phases in order (default), or prioritize the **programmatic runtime + business example** (Phases 1 → 4) before migrating Calendaby's `.claude/` files?
