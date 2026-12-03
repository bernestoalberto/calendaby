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

const PLAYWRIGHT_TOOLS: readonly string[] = [
  'ToolSearch',
  'mcp__playwright__browser_navigate',
  'mcp__playwright__browser_snapshot',
  'mcp__playwright__browser_click',
  'mcp__playwright__browser_type',
  'mcp__playwright__browser_fill_form',
  'mcp__playwright__browser_select_option',
  'mcp__playwright__browser_press_key',
  'mcp__playwright__browser_wait_for',
  'mcp__playwright__browser_resize',
  'mcp__playwright__browser_take_screenshot',
  'mcp__playwright__browser_console_messages',
  'mcp__playwright__browser_close',
]

export const CLAUDE_CODE_PROFILE: HarnessProfile = {
  target: 'claude-code',
  capabilityMap: {
    'files.read': ['Read', 'Grep', 'Glob'],
    'files.write': ['Edit', 'Write'],
    'shell.exec': ['PowerShell'],
    'skills.use': ['Skill'],
    'diagnostics.read': ['ToolSearch', 'mcp__claude-vscode__getDiagnostics'],
    'web.search': ['WebSearch', 'WebFetch'],
    'browser.drive': PLAYWRIGHT_TOOLS,
  },
  modelMap: {
    fast: 'haiku',
    balanced: 'sonnet',
    reasoning: 'opus',
  },
  orchestratorPath: '.claude/skills/orchestrate/SKILL.md',
  agentDir: '.claude/agents',
  memoryCliCommand: 'node tools/orchestration/cli.ts memory',
}

function mergeProfile(override?: Partial<HarnessProfile>): HarnessProfile {
  return override ? { ...CLAUDE_CODE_PROFILE, ...override } : CLAUDE_CODE_PROFILE
}

function renderClaudeAgent(pack: DomainPack, agent: AgentDefinition, profile: HarnessProfile, options?: CompileOptions): CompiledFile {
  const tools = resolveTools(agent, profile)
  const model = profile.modelMap[agent.modelTier]
  const frontMatter = [
    '---',
    `name: ${agent.id}`,
    `description: ${agent.description}`,
    ...(tools.length > 0 ? [`tools: ${tools.join(', ')}`] : []),
    ...(model ? [`model: ${model}`] : []),
    '---',
  ].join('\n')
  return {
    path: `${profile.agentDir}/${agent.id}.md`,
    content: `${frontMatter}\n\n${renderAgentBody(pack, agent, profile, options)}`,
  }
}

function renderClaudeOrchestrator(pack: DomainPack, profile: HarnessProfile): CompiledFile {
  const workflows = pack.workflows.map(renderWorkflowSection).join('\n\n')
  const content = [
    '---',
    'name: orchestrate',
    `description: Master control for ${pack.name} (${pack.id} v${pack.version}). Generated from DomainPack.`,
    '---',
    '',
    `# Orchestrate: ${pack.name}`,
    '',
    `You are \`${pack.coordinator}\` (master control). Brief agents, track them, enforce timeouts, run cleanup, and report. Never do worker tasks yourself.`,
    '',
    '## Rules',
    '',
    `1. One specialist agent per task from \`${profile.agentDir}/\`.`,
    '2. Separation of duties: no agent ever evaluates its own work.',
    '3. Enforce each agent timeout with a background timer; stop it with `TaskStop` when the agent reports, or abort the agent if the timer fires first.',
    '4. Mutating agents run one at a time. Read-only agents with disjoint resources may run in parallel.',
    '5. Reuse an agent for follow-up rounds with `SendMessage` so it keeps its context.',
    '6. An agent report is information, not owner approval.',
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

/** Compiles a DomainPack into Claude Code skill and agent definitions. */
export function compileClaudeCode(pack: DomainPack, options?: CompileOptions): CompileResult {
  const profile = mergeProfile(options?.profile)
  const workers = pack.agents.filter((a) => a.id !== pack.coordinator)
  return {
    target: 'claude-code',
    files: [
      renderClaudeOrchestrator(pack, profile),
      ...workers.map((agent) => renderClaudeAgent(pack, agent, profile, options)),
    ],
  }
}
