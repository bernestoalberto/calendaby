# agent-orchestration

A harness- and domain-agnostic multi-agent orchestration framework. Works for software delivery, business operations, legal/finance review, support, or any workflow that needs separation of duties, bounded self-correction, owner gates, and role-scoped memory.

Zero dependencies on Calendaby app code. Ready to export to another repository or publish as a standalone package.

## Architecture

- **`core/`** (`pack.model.ts`, `validate.ts`): Zod-validated `DomainPack` schema and structural invariants (no self-evaluation, parallel mutation/resource safety, timeout bounds, safe identifiers).
- **`memory/`** (`access.ts`, `guard.ts`, `in-memory-store.ts`, `schema-gen.ts`): Pack-driven access control, extensible secret/PII guard, in-memory store, and deterministic Postgres RLS SQL generator.
- **`compilers/`** (`claude-code.ts`, `antigravity.ts`, `generic-markdown.ts`, `index.ts`): Compiles one `DomainPack` into native files for Claude Code, Google Antigravity, or vendor-neutral Markdown, plus `checkDrift`.
- **`runtime/`** (`engine.ts`, `locks.ts`, `adapters/openai-compat.ts`, `adapters/stub.ts`): Programmatic execution engine with resource locks, `AbortSignal` timeouts, `evaluate` self-correction loops, automatic cross-goal `lesson` memory capture, and an OpenAI-compatible adapter (OpenAI, OpenRouter, Ollama, vLLM, Groq).

## CLI

```powershell
# Validate any domain pack
node tools/orchestration/cli.ts validate --pack packs/calendaby-dev/pack.json
node tools/orchestration/cli.ts validate --pack packs/examples/business-ops/pack.json

# Generate Postgres database + RLS schema SQL for a pack
node tools/orchestration/cli.ts sql-gen --pack packs/calendaby-dev/pack.json --out ./sql-out

# Compile a pack for a target harness
node tools/orchestration/cli.ts compile --pack packs/calendaby-dev/pack.json --target antigravity --out .
node tools/orchestration/cli.ts compile --pack packs/calendaby-dev/pack.json --target claude-code --out .
node tools/orchestration/cli.ts compile --pack packs/examples/business-ops/pack.json --target generic-markdown --out ./dist-ops

# Check compiled files for drift against the pack
node tools/orchestration/cli.ts check-drift --pack packs/calendaby-dev/pack.json --target antigravity --out .
```

## Development

```powershell
npm run check --prefix tools/orchestration
```
