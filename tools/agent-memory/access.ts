import { AgentName, type Access, type EntryVisibility, type Kind, type Login, type Role } from './memory.model.ts'

const ROLES: Record<AgentName, Role> = {
  master: 'master',
  planner: 'planner',
  implementer: 'implementer',
  simplifier: 'implementer',
  'dead-code-remover': 'implementer',
  'plan-reviewer': 'reviewer',
  'code-reviewer': 'reviewer',
  'standards-reviewer': 'reviewer',
  'check-auditor': 'reviewer',
  'test-auditor': 'reviewer',
  'lint-checker': 'tester',
  'type-checker': 'tester',
  'fallow-checker': 'tester',
  'unit-tester': 'tester',
  'e2e-tester': 'tester',
  'regression-tester': 'tester',
  'browser-tester': 'tester',
}

const LOGINS: Record<Role, Login> = {
  master: 'calendaby_master',
  planner: 'calendaby_author',
  implementer: 'calendaby_author',
  reviewer: 'calendaby_reviewer',
  tester: 'calendaby_tester',
}

export function loginOf(agent: AgentName): Login {
  return LOGINS[roleOf(agent)]
}

/** The one environment variable that may hold this login's connection string. */
export function urlVariable(login: Login): string {
  return `CALENDABY_MEMORY_DB_URL_${login.slice('calendaby_'.length).toUpperCase()}`
}

// 'handoff' and 'note' in reads mean "possibly": canRead narrows them to the addressee and the owner.
const AUTHOR_READS: readonly Kind[] = ['spec', 'plan', 'decision', 'finding', 'handoff', 'note']

const ACCESS: Record<Role, Access> = {
  master: { reads: ['spec', 'plan', 'decision', 'finding', 'handoff'], writes: ['spec', 'decision'] },
  planner: { reads: AUTHOR_READS, writes: ['plan', 'handoff', 'note'] },
  implementer: { reads: AUTHOR_READS, writes: ['handoff', 'note'] },
  reviewer: { reads: AUTHOR_READS, writes: ['finding', 'handoff', 'note'] },
  tester: { reads: ['spec', 'plan', 'finding', 'handoff', 'note'], writes: ['finding', 'handoff', 'note'] },
}

/** Throws on a name that is not a known agent. */
export function roleOf(name: string): Role {
  return ROLES[AgentName.parse(name)]
}

export function readableKinds(agent: AgentName): readonly Kind[] {
  return ACCESS[roleOf(agent)].reads
}

export function canWrite(agent: AgentName, kind: Kind): boolean {
  return ACCESS[roleOf(agent)].writes.includes(kind)
}

export function canRead(agent: AgentName, entry: EntryVisibility): boolean {
  if (!readableKinds(agent).includes(entry.kind)) return false
  if (entry.kind === 'handoff') return entry.to_agent === agent
  if (entry.kind === 'note') return entry.agent === agent
  return true
}
