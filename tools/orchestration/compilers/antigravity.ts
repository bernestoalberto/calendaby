import type { AgentDefinition, DomainPack } from '../core/pack.model.ts'
import type { CompiledFile, CompileOptions, CompileResult, HarnessProfile } from './compiler.model.ts'
import {
  renderAgentBody,
  renderCleanupSection,
  renderPairsTable,
  renderPoliciesSection,
  renderWorkflowSection,
  resolveTools,
} from './shared.ts'

export const ANTIGRAVITY_PROFILE: HarnessProfile = {
  target: 'antigravity',
  capabilityMap: {
    'files.read': ['read_file', 'run_command'],
    'files.write': ['write_file', 'edit_file'],
    'shell.exec': ['run_command'],
    'web.search': ['search_web'],
    'browser.drive': ['browser'],
  },
  modelMap: {
    fast: 'flash',
    balanced: 'inherit',
    reasoning: 'pro',
  },
  orchestratorPath: '.agents/skills/orchestrate/SKILL.md',
  agentDir: '.agents/agents',
  memoryCliCommand: 'node tools/orchestration/cli.ts memory',
}

function mergeProfile(override?: Partial<HarnessProfile>): HarnessProfile {
  return override ? { ...ANTIGRAVITY_PROFILE, ...override } : ANTIGRAVITY_PROFILE
}

function renderAntigravityAgent(pack: DomainPack, agent: AgentDefinition, profile: HarnessProfile, options?: CompileOptions): CompiledFile {
  const tools = resolveTools(agent, profile)
  const model = profile.modelMap[agent.modelTier]
  const frontMatter = [
    '---',
    `name: ${agent.id}`,
    `description: ${agent.description}`,
    `role: ${agent.role}`,
    `mutates: ${agent.mutates}`,
    ...(tools.length > 0 ? [`tools: ${tools.join(', ')}`] : []),
    ...(model ? [`model: ${model}`] : []),
    '---',
  ].join('\n')
  return {
    path: `${profile.agentDir}/${agent.id}.md`,
    content: `${frontMatter}\n\n${renderAgentBody(pack, agent, profile, options)}`,
  }
}

function renderAntigravityOrchestrator(pack: DomainPack, profile: HarnessProfile): CompiledFile {
  const workflows = pack.workflows.map(renderWorkflowSection).join('\n\n')
  const content = [
    '---',
    'name: orchestrate',
    `description: Master control for ${pack.name} (${pack.id} v${pack.version}). Generated from DomainPack.`,
    '---',
    '',
    `# Orchestrate: ${pack.name}`,
    '',
    `You are \`${pack.coordinator}\` (master control). Delegate tasks via \`invoke_subagent\`, follow up via \`send_message\`, enforce timeouts via \`schedule\`, and clean up via \`manage_subagents\`.`,
    '',
    '## Rules',
    '',
    `1. Load specialist definitions from \`${profile.agentDir}/\`.`,
    '2. Separation of duties: no agent ever evaluates its own work.',
    '3. Mutating agents run sequentially; read-only agents with disjoint resources may run concurrently.',
    '4. Reuse an existing subagent with `send_message` for evaluation rounds so it keeps its context.',
    '5. Stop finished or timed-out subagents with `manage_subagents` and run cleanup after every stage.',
    '6. Escalate to the user via `ask_question` whenever an owner approval gate triggers.',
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

/** Compiles a DomainPack into Antigravity skill and subagent definitions. */
export function compileAntigravity(pack: DomainPack, options?: CompileOptions): CompileResult {
  const profile = mergeProfile(options?.profile)
  const workers = pack.agents.filter((a) => a.id !== pack.coordinator)
  return {
    target: 'antigravity',
    files: [
      renderAntigravityOrchestrator(pack, profile),
      ...workers.map((agent) => renderAntigravityAgent(pack, agent, profile, options)),
    ],
  }
}
