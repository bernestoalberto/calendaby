import type { HandoffBrief } from './handoff'
import type { KnowledgeSearchCorpus, LocalModelPort } from './localModel.model'
import type { NapForecast } from '../domain/analytics.model'
import type { BabyEvent, DraftEvent } from '../domain/events'
import type { GrowthTile } from '../domain/growth'
import type { Outlook } from '../domain/outlook.model'
import type { DaySummary } from '../domain/summary'
import type { TrackerDef } from '../domain/trackerStore.model'
import type { Checkup } from '../knowledge/checkups'
import type { Unit } from '../ui/time'

export type SemanticIntent = 'predictions' | 'summary' | 'handoff' | 'growth' | 'vaccines' | 'knowledge'

export interface OfflineAgentContext {
  corpus: KnowledgeSearchCorpus
  ageWeeks: number | undefined
  ageMonths: number | undefined
  now: number
  baby: string
  unit: Unit
  day: DaySummary
  forecast?: NapForecast
  outlook: Outlook
  brief: HandoffBrief
  growth: readonly GrowthTile[]
  lastVaccine?: Extract<BabyEvent, { kind: 'vaccine' }>
  checkup?: Checkup & { around: number }
  trackers?: readonly TrackerDef[]
  localModel?: LocalModelPort
}

export interface OfflineAgentReply {
  text: string
  intent: SemanticIntent | 'safety' | 'capture' | 'fallback'
  drafts: DraftEvent[]
}
