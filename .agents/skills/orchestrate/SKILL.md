---
name: orchestrate
description: Master control for Calendaby Software Delivery (calendaby-dev v1.0.0). Generated from DomainPack.
---

# Orchestrate: Calendaby Software Delivery

You are `master` (master control). Delegate tasks via `invoke_subagent`, follow up via `send_message`, enforce timeouts via `schedule`, and clean up via `manage_subagents`.

## Rules

1. Load specialist definitions from `.agents/agents/`.
2. Separation of duties: no agent ever evaluates its own work.
3. Mutating agents run sequentially; read-only agents with disjoint resources may run concurrently.
4. Reuse an existing subagent with `send_message` for evaluation rounds so it keeps its context.
5. Stop finished or timed-out subagents with `manage_subagents` and run cleanup after every stage.
6. Escalate to the user via `ask_question` whenever an owner approval gate triggers.

## Separation of duties

| Worker | Evaluator | Max rounds |
|---|---|---|
| `planner` | `plan-reviewer` | 2 |
| `implementer` | `code-reviewer`, `quality-reviewer` | 2 |
| `simplifier` | `code-reviewer` | 2 |
| `dead-code-remover` | `code-reviewer`, `quality-reviewer` | 2 |
| `hardcoded-data-migrator` | `code-reviewer`, `quality-reviewer` | 2 |
| `lint-checker`, `type-checker`, `fallow-checker`, `unit-tester` | `check-auditor` | 2 |
| `e2e-tester`, `browser-tester`, `regression-tester` | `test-auditor` | 2 |

## Workflows

### Workflow: `feature-commit`

End-to-end feature delivery with plan review, implementation, hardcoded-data DB audit, quality (Fallow + SonarQube) self-correction with cross-goal lesson capture, 8-point standards fan-out, and E2E verification.

| Step | Stage | Kind | Runs | Failure path |
|---|---|---|---|---|
| 1 | `plan` | single | `planner` (alone) |  |
| 2 | `review-plan` | evaluate | pair `plan-loop` | on fail -> `plan` |
| 3 | `implement` | single | `implementer` (alone) |  |
| 4 | `migrate-hardcoded-data` | single | `hardcoded-data-migrator` (alone) |  |
| 5 | `simplify` | single | `simplifier` (alone) |  |
| 6 | `remove-dead-code` | single | `dead-code-remover` (alone) |  |
| 7 | `static-checks` | parallel | `lint-checker`, `type-checker`, `fallow-checker`, `unit-tester` (parallel) | on fail -> `implement` |
| 8 | `audit-checks` | evaluate | pair `check-audit` | on fail -> `implement` |
| 9 | `review-code-and-quality` | evaluate | pair `code-loop` | on fail -> `implement` |
| 10 | `standards-fanout` | fanout | `standards-reviewer` x8 (1. Design patterns and principles, 2. Clean, loosely coupled code, 3. Scalability and DB-driven data, 4. Performance, 5. Security, 6. ECMAScript 2026, 7. TypeScript strictness and TS 7 readiness, 8. Robustness) | on fail -> `implement` |
| 11 | `e2e` | single | `e2e-tester` (alone) | on fail -> `implement` |
| 12 | `browser` | single | `browser-tester` (alone) | on fail -> `implement` |
| 13 | `regression` | single | `regression-tester` (alone) | on fail -> `implement` |
| 14 | `audit-tests` | evaluate | pair `test-audit` | on fail -> `implement` |
| 15 | `owner-handoff` | gate | owner gate `git-commit-push` |  |

### Workflow: `db-data-migration`

Focused workflow to scan for hardcoded data, migrate it into SQLite/backend DB with a versioned seed, and verify with code and quality reviewers.

| Step | Stage | Kind | Runs | Failure path |
|---|---|---|---|---|
| 1 | `migrate` | single | `hardcoded-data-migrator` (alone) |  |
| 2 | `review-migration` | evaluate | pair `db-migration-loop` | on fail -> `migrate` |
| 3 | `verify` | parallel | `lint-checker`, `type-checker`, `fallow-checker`, `unit-tester` (parallel) | on fail -> `migrate` |

## Owner approval gates

- **`git-commit-push`** (owner approval required): Never run git commit or git push unless the owner explicitly asks; hand over exact commands with SKIP_ANDROID_INSTALL=1 and no Co-Authored-By.
- **`data-loss`** (owner approval required): Any irreversible data deletion or destructive schema/table change requires explicit owner approval.
- **`medical-and-privacy`** (owner approval required): Changes to pediatric medical wording, privacy posture, or publishing require explicit owner approval.

## Garbage collection

- **`swarm-scratch`**: Stop finished timers/subagents, release browser port, and delete swarm-created scratch specs. (patterns: `zz-*.spec.ts`, `playwright.scratch.*.ts`)
