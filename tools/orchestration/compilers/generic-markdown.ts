import type { AgentDefinition, DomainPack } from '../core/pack.model.ts'
import type { CompiledFile, CompileOptions, CompileResult, HarnessProfile } from './compiler.model.ts'
import {
  renderAgentBody,
  renderCleanupSection,
  renderPairsTable,
  renderPoliciesSection,
  renderWorkflowSection,
} from './shared.ts'

export const GENERIC_MARKDOWN_PROFILE: HarnessProfile = {
  target: 'generic-markdown',
  capabilityMap: {},
  modelMap: {
    fast: 'fast',
    balanced: 'balanced',
    reasoning: 'reasoning',
  },
  orchestratorPath: 'ORCHESTRATION.md',
  agentDir: 'agents',
  memoryCliCommand: 'node tools/orchestration/cli.ts memory',
}

function mergeProfile(override?: Partial<HarnessProfile>): HarnessProfile {
  return override ? { ...GENERIC_MARKDOWN_PROFILE, ...override } : GENERIC_MARKDOWN_PROFILE
}

function renderGenericAgent(pack: DomainPack, agent: AgentDefinition, profile: HarnessProfile, options?: CompileOptions): CompiledFile {
  const caps = agent.capabilities.length > 0 ? agent.capabilities.map((c) => `\`${c}\``).join(', ') : 'none'
  const header = [
    `# Agent: \`${agent.id}\``,
    '',
    `- **Role:** \`${agent.role}\``,
    `- **Model tier:** \`${agent.modelTier}\``,
    `- **Mutates state:** ${agent.mutates ? 'yes' : 'no'}`,
    `- **Capabilities:** ${caps}`,
    '',
    agent.description,
  ].join('\n')
  return {
    path: `${profile.agentDir}/${agent.id}.md`,
    content: `${header}\n\n${renderAgentBody(pack, agent, profile, options)}`,
  }
}

function renderGenericOrchestrator(pack: DomainPack, profile: HarnessProfile): CompiledFile {
  const workflows = pack.workflows.map(renderWorkflowSection).join('\n\n')
  const content = [
    `# Orchestration: ${pack.name}`,
    '',
    `Pack \`${pack.id}\` v${pack.version} (namespace \`${pack.namespace}\`). Coordinator: \`${pack.coordinator}\`.`,
    '',
    pack.description,
    '',
    '## Core invariants',
    '',
    `1. Dispatch one specialist from \`${profile.agentDir}/\` per task.`,
    '2. Separation of duties: no agent evaluates its own output.',
    '3. Mutating agents serialize; read-only agents with disjoint resources may run in parallel.',
    '4. Enforce per-agent timeouts and escalate to the owner after max evaluation rounds.',
    '',
    '## Separation of duties',
    '',
    renderPairsTable(pack),
    '',
    '## Workflows',
    '',
    workflows,
    '',
    '## Owner approval gates',
    '',
    renderPoliciesSection(pack),
    '',
    '## Garbage collection',
    '',
    renderCleanupSection(pack),
    '',
  ].join('\n')
  return { path: profile.orchestratorPath, content }
}

/** Compiles a DomainPack into vendor-neutral Markdown usable with any LLM or custom runner. */
export function compileGenericMarkdown(pack: DomainPack, options?: CompileOptions): CompileResult {
  const profile = mergeProfile(options?.profile)
  const workers = pack.agents.filter((a) => a.id !== pack.coordinator)
  return {
    target: 'generic-markdown',
    files: [
      renderGenericOrchestrator(pack, profile),
      ...workers.map((agent) => renderGenericAgent(pack, agent, profile, options)),
    ],
  }
}
