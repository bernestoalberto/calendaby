import type { CheckupSchedule } from '../knowledge/checkups.model.js'
import type { Guide } from '../knowledge/guidance.model.js'
import type { Milestone } from '../knowledge/milestones.js'
import type { RedFlag } from '../knowledge/red-flags.model.js'

export interface KnowledgeSearchCorpus {
  guides: readonly Guide[]
  redFlags: readonly RedFlag[]
  milestones: readonly Milestone[]
  checkupSchedule?: CheckupSchedule
  stopWords?: readonly string[]
}

/** Optional on-device WASM/WebGPU embedding scorer for reranking offline knowledge candidates. */
export interface LocalModelPort {
  rank(query: string, candidates: readonly string[]): Promise<readonly number[]>
}

export interface OfflineReply {
  text: string
  matched: boolean
}
