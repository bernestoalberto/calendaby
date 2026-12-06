import { parseLog } from './capture.js'
import type { LocalModelPort } from './localModel.model.js'
import { answerOffline } from './offlineKnowledge.js'
import { DEFAULT_STOP_WORDS } from './offlineKnowledge.seed.js'
import type { OfflineAgentContext, OfflineAgentReply, SemanticIntent } from './semanticRouter.model.js'
import { formatMinutes } from '../domain/summary.js'
import { formatAmount } from '../ui/time.js'

const INTENT_THRESHOLD = 0.16

const INTENT_PROTOTYPES: Record<SemanticIntent, string> = {
  predictions: 'next nap sleep window wake window bedtime overtired tired when will baby sleep forecast outlook',
  summary: 'today summary totals how much feed milk oz ml diapers changes sleep minutes tummy time pumped today',
  handoff: 'handoff brief update partner caregiver what happened since last shift',
  growth: 'growth weight length height head circumference percentile chart size',
  vaccines: 'vaccine shot immunization dose checkup doctor visit',
  knowledge: 'fever rash crying spit up milestone solid food safe sleep guide how to use app',
}

function trigrams(text: string): Map<string, number> {
  const clean = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `
  const vec = new Map<string, number>()
  for (let i = 0; i <= clean.length - 3; i++) {
    const gram = clean.slice(i, i + 3)
    vec.set(gram, (vec.get(gram) ?? 0) + 1)
  }
  return vec
}

function words(text: string, stopWords: ReadonlySet<string>): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 1 && !stopWords.has(w)),
  )
}

function cosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0
  let normA = 0
  let normB = 0
  for (const v of a.values()) normA += v * v
  for (const v of b.values()) normB += v * v
  if (normA === 0 || normB === 0) return 0
  for (const [k, v] of a) {
    const bv = b.get(k)
    if (bv) dot += v * bv
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB))
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let hit = 0
  for (const w of a) if (b.has(w)) hit++
  return hit / Math.max(a.size, b.size)
}

function semanticSimilarity(query: string, candidate: string, stopWords: ReadonlySet<string>): number {
  const tri = cosine(trigrams(query), trigrams(candidate))
  const lex = jaccard(words(query, stopWords), words(candidate, stopWords))
  return tri * 0.65 + lex * 0.35
}

/** Lightweight on-device semantic ranker using character n-gram cosine + lexical overlap. */
export function createLocalSemanticRanker(stopWords: readonly string[] = DEFAULT_STOP_WORDS): LocalModelPort {
  const stop = new Set(stopWords)
  return {
    async rank(query: string, candidates: readonly string[]): Promise<readonly number[]> {
      return candidates.map((c) => semanticSimilarity(query, c, stop))
    },
  }
}

function formatClock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

function replyPredictions(ctx: OfflineAgentContext): string {
  const lines: string[] = ['**Local schedule & predictions** (offline):']
  if (ctx.forecast?.nextNapAt) {
    const label = ctx.forecast.kind === 'bedtime' ? 'Bedtime' : 'Next nap'
    lines.push(`- **${label}** around **${formatClock(ctx.forecast.nextNapAt)}** (${ctx.forecast.wakeWindowMin}m wake window).`)
  } else {
    lines.push('- Not enough sleep history yet to predict the next nap.')
  }
  for (const item of ctx.outlook.items.slice(0, 3)) {
    lines.push(`- ${item.title}: **${formatClock(item.from)}–${formatClock(item.to)}**`)
  }
  return lines.join('\n')
}

function replySummary(ctx: OfflineAgentContext): string {
  const { day, unit, baby } = ctx
  const feedPart = day.feedMl ? `${formatAmount(day.feedMl, unit)} (${day.feeds} feeds)` : `${day.feeds} feeds`
  const lines = [
    `**${baby}'s day so far** (offline):`,
    `- **Sleep:** ${formatMinutes(day.sleepMinutes)} (Day ${formatMinutes(day.daySleepMinutes)} · Night ${formatMinutes(day.nightSleepMinutes)})`,
    `- **Feeds:** ${feedPart}`,
    `- **Diapers:** ${day.changes}`,
  ]
  if (day.tummyMinutes > 0) lines.push(`- **Tummy time:** ${formatMinutes(day.tummyMinutes)}`)
  return lines.join('\n')
}

function replyHandoff(ctx: OfflineAgentContext): string {
  const bullets = ctx.brief.lines.map((l) => `- ${l}`)
  return `**Handoff brief** (offline):\n${bullets.join('\n')}`
}

function replyGrowth(ctx: OfflineAgentContext): string {
  if (ctx.growth.length === 0) return 'No growth measurements are logged on this device yet.'
  const lines = ctx.growth.map((g) => {
    const rank = g.rank ? ` (${g.rank})` : ''
    return `- **${g.label}:** ${g.text}${rank}`
  })
  return `**Latest growth readings** (offline):\n${lines.join('\n')}`
}

function replyVaccines(ctx: OfflineAgentContext): string {
  const lines: string[] = ['**Vaccines & checkups** (offline):']
  if (ctx.lastVaccine) lines.push(`- Last recorded: **${ctx.lastVaccine.label}**`)
  if (ctx.checkup) lines.push(`- Upcoming checkup: **${ctx.checkup.label}**`)
  if (lines.length === 1) lines.push('- No vaccine records logged on this device yet.')
  return lines.join('\n')
}

const INTENT_HANDLERS: Partial<Record<SemanticIntent, (ctx: OfflineAgentContext) => string>> = {
  predictions: replyPredictions,
  summary: replySummary,
  handoff: replyHandoff,
  growth: replyGrowth,
  vaccines: replyVaccines,
}

function matchIntent(query: string, stopWords: ReadonlySet<string>): SemanticIntent | undefined {
  const ranked = (Object.entries(INTENT_PROTOTYPES) as [SemanticIntent, string][])
    .map(([intent, proto]) => ({ intent, score: semanticSimilarity(query, proto, stopWords) }))
    .sort((a, b) => b.score - a.score)
  const best = ranked[0]
  return best && best.score >= INTENT_THRESHOLD ? best.intent : undefined
}

/**
 * Semantic router used when the remote agent API fails or is unavailable.
 * Routes safety & knowledge via `answerOffline` with `createLocalSemanticRanker`,
 * or answers personal log/schedule questions directly from on-device state.
 */
export async function routeOfflineAgent(query: string, ctx: OfflineAgentContext, apiError?: string): Promise<OfflineAgentReply> {
  const ranker = ctx.localModel ?? createLocalSemanticRanker(ctx.corpus.stopWords)
  const knowledge = await answerOffline(query, ctx.corpus, ctx.ageWeeks, ctx.ageMonths, ranker)
  if (knowledge.text.startsWith('**Offline safety guidance**')) {
    return { text: knowledge.text, intent: 'safety', drafts: [] }
  }

  const parsed = parseLog(query, new Date(ctx.now), ctx.trackers)
  if (parsed.drafts.length > 0 && parsed.unsure.length === 0) {
    return { text: `Logged locally (offline): ${parsed.drafts.length} entry.`, intent: 'capture', drafts: parsed.drafts }
  }

  const stop = new Set(ctx.corpus.stopWords?.length ? ctx.corpus.stopWords : DEFAULT_STOP_WORDS)
  const intent = matchIntent(query, stop)
  const handler = intent ? INTENT_HANDLERS[intent] : undefined
  if (intent && handler) return { text: handler(ctx), intent, drafts: [] }

  if (knowledge.matched) return { text: knowledge.text, intent: 'knowledge', drafts: [] }

  const reason = apiError ? ` (${apiError})` : ''
  return {
    text: `The remote agent is unavailable${reason}, and no close local match was found. Try asking about today's totals, next nap, handoff, growth, or baby-care guidance.`,
    intent: 'fallback',
    drafts: [],
  }
}
