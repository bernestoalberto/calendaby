import {
  DomainPackSchema,
  type AgentDefinition,
  type DomainPack,
  type StageDefinition,
  type ValidationIssue,
  type ValidationResult,
  type WorkflowDefinition,
} from './pack.model.ts'

function collectUniqueIds(items: readonly { id: string }[], section: string, issues: ValidationIssue[]): Set<string> {
  const seen = new Set<string>()
  for (let i = 0; i < items.length; i++) {
    const id = items[i].id
    if (seen.has(id)) {
      issues.push({ code: 'duplicate_id', path: `${section}[${i}].id`, message: `Duplicate id "${id}" in ${section}` })
    }
    seen.add(id)
  }
  return seen
}

function validateRoles(pack: DomainPack, artifactIds: Set<string>, issues: ValidationIssue[]): void {
  for (let i = 0; i < pack.roles.length; i++) {
    const role = pack.roles[i]
    for (const kind of role.reads) {
      if (!artifactIds.has(kind)) {
        issues.push({ code: 'unknown_artifact', path: `roles[${i}].reads`, message: `Unknown artifact "${kind}"` })
      }
    }
    for (const kind of role.writes) {
      if (!artifactIds.has(kind)) {
        issues.push({ code: 'unknown_artifact', path: `roles[${i}].writes`, message: `Unknown artifact "${kind}"` })
      }
    }
  }
}

function validateArtifacts(pack: DomainPack, roleIds: Set<string>, issues: ValidationIssue[]): void {
  for (let i = 0; i < pack.artifacts.length; i++) {
    const art = pack.artifacts[i]
    if (art.addressed && art.privateToAuthor) {
      issues.push({
        code: 'conflicting_artifact_flags',
        path: `artifacts[${i}]`,
        message: `Artifact "${art.id}" cannot be both addressed and privateToAuthor`,
      })
    }
    for (const roleId of art.untrustedHeadingForRoles) {
      if (!roleIds.has(roleId)) {
        issues.push({
          code: 'unknown_role',
          path: `artifacts[${i}].untrustedHeadingForRoles`,
          message: `Unknown role "${roleId}"`,
        })
      }
    }
  }
}

function validateAgents(pack: DomainPack, roleIds: Set<string>, agentIds: Set<string>, issues: ValidationIssue[]): void {
  if (!agentIds.has(pack.coordinator)) {
    issues.push({
      code: 'unknown_coordinator',
      path: 'coordinator',
      message: `Coordinator agent "${pack.coordinator}" is not defined in agents`,
    })
  }
  for (let i = 0; i < pack.agents.length; i++) {
    const agent = pack.agents[i]
    if (!roleIds.has(agent.role)) {
      issues.push({ code: 'unknown_role', path: `agents[${i}].role`, message: `Unknown role "${agent.role}"` })
    }
    if (!agent.instructions && !agent.instructionsFile) {
      issues.push({
        code: 'missing_instructions',
        path: `agents[${i}]`,
        message: `Agent "${agent.id}" must provide instructions or instructionsFile`,
      })
    }
    if (agent.warnAtSeconds >= agent.timeoutSeconds) {
      issues.push({
        code: 'invalid_timeout',
        path: `agents[${i}].warnAtSeconds`,
        message: `warnAtSeconds (${agent.warnAtSeconds}) must be less than timeoutSeconds (${agent.timeoutSeconds})`,
      })
    }
  }
}

function validatePairs(pack: DomainPack, agentIds: Set<string>, issues: ValidationIssue[]): void {
  for (let i = 0; i < pack.pairs.length; i++) {
    const pair = pack.pairs[i]
    const workers = new Set(pair.workers)
    for (const w of pair.workers) {
      if (!agentIds.has(w)) {
        issues.push({ code: 'unknown_agent', path: `pairs[${i}].workers`, message: `Unknown worker agent "${w}"` })
      }
    }
    for (const e of pair.evaluators) {
      if (!agentIds.has(e)) {
        issues.push({ code: 'unknown_agent', path: `pairs[${i}].evaluators`, message: `Unknown evaluator agent "${e}"` })
      }
      if (workers.has(e)) {
        issues.push({
          code: 'self_evaluation',
          path: `pairs[${i}]`,
          message: `Agent "${e}" cannot evaluate its own work in pair "${pair.id}"`,
        })
      }
    }
  }
}

function validateStageRefs(
  stage: StageDefinition,
  path: string,
  agentMap: Map<string, AgentDefinition>,
  pairIds: Set<string>,
  policyIds: Set<string>,
  issues: ValidationIssue[],
): void {
  if (stage.kind === 'single' || stage.kind === 'fanout') {
    if (!agentMap.has(stage.agent)) {
      issues.push({ code: 'unknown_agent', path: `${path}.agent`, message: `Unknown agent "${stage.agent}"` })
    }
    return
  }
  if (stage.kind === 'parallel') {
    validateParallelStage(stage.agents, path, agentMap, issues)
    return
  }
  if (stage.kind === 'evaluate' && !pairIds.has(stage.pair)) {
    issues.push({ code: 'unknown_pair', path: `${path}.pair`, message: `Unknown evaluation pair "${stage.pair}"` })
  }
  if (stage.kind === 'gate' && !policyIds.has(stage.policy)) {
    issues.push({ code: 'unknown_policy', path: `${path}.policy`, message: `Unknown policy gate "${stage.policy}"` })
  }
}

function validateParallelStage(
  agents: readonly string[],
  path: string,
  agentMap: Map<string, AgentDefinition>,
  issues: ValidationIssue[],
): void {
  const claimedResources = new Map<string, string>()
  for (const id of agents) {
    const agent = agentMap.get(id)
    if (!agent) {
      issues.push({ code: 'unknown_agent', path: `${path}.agents`, message: `Unknown agent "${id}"` })
      continue
    }
    if (agent.mutates) {
      issues.push({
        code: 'mutating_parallel_agent',
        path: `${path}.agents`,
        message: `Mutating agent "${id}" cannot run in a parallel stage`,
      })
    }
    for (const resource of agent.resources) {
      const owner = claimedResources.get(resource)
      if (owner) {
        issues.push({
          code: 'parallel_resource_conflict',
          path: `${path}.agents`,
          message: `Resource "${resource}" is contended by "${owner}" and "${id}" in the same parallel stage`,
        })
      }
      claimedResources.set(resource, id)
    }
  }
}

function validateWorkflow(
  workflow: WorkflowDefinition,
  wfIndex: number,
  agentMap: Map<string, AgentDefinition>,
  pairIds: Set<string>,
  policyIds: Set<string>,
  issues: ValidationIssue[],
): void {
  const stageIds = collectUniqueIds(workflow.stages, `workflows[${wfIndex}].stages`, issues)
  for (let s = 0; s < workflow.stages.length; s++) {
    const stage = workflow.stages[s]
    const path = `workflows[${wfIndex}].stages[${s}]`
    validateStageRefs(stage, path, agentMap, pairIds, policyIds, issues)
    if (stage.onFail && !stageIds.has(stage.onFail)) {
      issues.push({
        code: 'unknown_stage',
        path: `${path}.onFail`,
        message: `Unknown onFail target stage "${stage.onFail}" in workflow "${workflow.id}"`,
      })
    }
  }
}

function validateGuardRules(pack: DomainPack, issues: ValidationIssue[]): void {
  for (let i = 0; i < pack.guardRules.length; i++) {
    const rule = pack.guardRules[i]
    try {
      new RegExp(rule.pattern, rule.flags)
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      issues.push({ code: 'invalid_regex', path: `guardRules[${i}].pattern`, message: `Invalid regex: ${detail}` })
    }
  }
}

/** Validates a parsed DomainPack against all structural and separation-of-duties invariants. */
export function validatePack(pack: DomainPack): ValidationResult {
  const issues: ValidationIssue[] = []
  const roleIds = collectUniqueIds(pack.roles, 'roles', issues)
  const artifactIds = collectUniqueIds(pack.artifacts, 'artifacts', issues)
  const agentIds = collectUniqueIds(pack.agents, 'agents', issues)
  const pairIds = collectUniqueIds(pack.pairs, 'pairs', issues)
  const policyIds = collectUniqueIds(pack.policies, 'policies', issues)
  collectUniqueIds(pack.cleanup, 'cleanup', issues)
  collectUniqueIds(pack.workflows, 'workflows', issues)

  validateRoles(pack, artifactIds, issues)
  validateArtifacts(pack, roleIds, issues)
  validateAgents(pack, roleIds, agentIds, issues)
  validatePairs(pack, agentIds, issues)

  const agentMap = new Map(pack.agents.map((a) => [a.id, a]))
  for (let i = 0; i < pack.workflows.length; i++) {
    validateWorkflow(pack.workflows[i], i, agentMap, pairIds, policyIds, issues)
  }
  validateGuardRules(pack, issues)

  return issues.length === 0 ? { ok: true, pack } : { ok: false, issues }
}

/** Parses unknown input (e.g. JSON.parse output) with Zod and runs all DomainPack invariants. */
export function parsePack(raw: unknown): ValidationResult {
  const parsed = DomainPackSchema.safeParse(raw)
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((issue) => ({
        code: 'schema_error',
        path: issue.path.join('.') || '$',
        message: issue.message,
      })),
    }
  }
  return validatePack(parsed.data)
}
