import type { AgentDefinition, ArtifactKind, DomainPack, RoleDefinition } from '../core/pack.model.ts'
import type { EntryVisibility } from './memory.model.ts'

export interface MemoryPolicy {
  agentOf(name: string): AgentDefinition | undefined
  roleOf(agentName: string): RoleDefinition | undefined
  artifactOf(kind: string): ArtifactKind | undefined
  loginOf(agentName: string): string | undefined
  urlVariable(loginGroup: string): string
  readableKinds(agentName: string): readonly string[]
  canWrite(agentName: string, kind: string): boolean
  canExpire(agentName: string): boolean
  canRead(agentName: string, entry: EntryVisibility): boolean
  headingFor(viewerAgent: string, entry: EntryVisibility): string
  crossGoalKinds(): readonly string[]
  addressedKinds(): readonly string[]
  privateKinds(): readonly string[]
}

/** Builds a pack-driven access policy with zero hardcoded agent names, roles, or artifact kinds. */
export function createMemoryPolicy(pack: DomainPack): MemoryPolicy {
  const agents = new Map(pack.agents.map((a) => [a.id, a]))
  const roles = new Map(pack.roles.map((r) => [r.id, r]))
  const artifacts = new Map(pack.artifacts.map((a) => [a.id, a]))
  const crossGoal = pack.artifacts.filter((a) => a.crossGoal).map((a) => a.id)
  const addressed = pack.artifacts.filter((a) => a.addressed).map((a) => a.id)
  const privates = pack.artifacts.filter((a) => a.privateToAuthor).map((a) => a.id)

  const roleOf = (agentName: string): RoleDefinition | undefined => {
    const agent = agents.get(agentName)
    return agent ? roles.get(agent.role) : undefined
  }

  return {
    agentOf: (name) => agents.get(name),
    roleOf,
    artifactOf: (kind) => artifacts.get(kind),
    loginOf: (agentName) => {
      const role = roleOf(agentName)
      return role ? `${pack.namespace}_${role.loginGroup}` : undefined
    },
    urlVariable: (loginGroup) => `${pack.namespace.toUpperCase()}_MEMORY_DB_URL_${loginGroup.toUpperCase()}`,
    readableKinds: (agentName) => roleOf(agentName)?.reads ?? [],
    canWrite: (agentName, kind) => roleOf(agentName)?.writes.includes(kind) ?? false,
    canExpire: (agentName) => roleOf(agentName)?.canExpireMemory ?? false,
    canRead: (agentName, entry) => {
      const role = roleOf(agentName)
      const artifact = artifacts.get(entry.kind)
      if (!role || !artifact) return false
      if (!role.reads.includes(entry.kind)) return false
      if (artifact.addressed) return entry.to_agent === agentName
      if (artifact.privateToAuthor) return entry.agent === agentName
      return true
    },
    headingFor: (viewerAgent, entry) => {
      const role = roleOf(viewerAgent)
      const artifact = artifacts.get(entry.kind)
      const untrusted = role !== undefined && (artifact?.untrustedHeadingForRoles.includes(role.id) ?? false)
      return `${untrusted ? 'UNVERIFIED AUTHOR CLAIMS' : entry.kind} from ${entry.agent}`
    },
    crossGoalKinds: () => crossGoal,
    addressedKinds: () => addressed,
    privateKinds: () => privates,
  }
}
