import { CHECKUPS, nextCheckups } from '../knowledge/checkups.js'
import { findAppGuide } from '../knowledge/appGuide.js'
import { DOSING_REPLY, screen } from '../knowledge/red-flags.js'
import { SOURCES, type SourceId } from '../knowledge/sources.js'
import type { KnowledgeSearchCorpus, LocalModelPort, OfflineReply } from './localModel.model.js'
import { DEFAULT_STOP_WORDS } from './offlineKnowledge.seed.js'

interface ScoredDoc {
  text: string
  source?: SourceId
  score: number
}

function tokenize(text: string, stopWords: ReadonlySet<string>): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !stopWords.has(t))
}

function lexicalScore(queryTokens: readonly string[], docText: string, stopWords: ReadonlySet<string>): number {
  if (queryTokens.length === 0) return 0
  const docTokens = new Set(tokenize(docText, stopWords))
  let hits = 0
  for (const token of queryTokens) {
    if (docTokens.has(token)) hits++
  }
  return hits / queryTokens.length
}

function inAgeBand(ageWeeks: number | undefined, from: number, to: number): boolean {
  return ageWeeks === undefined || (ageWeeks >= from && ageWeeks < to)
}

function scoreCandidate(
  tokens: readonly string[],
  searchText: string,
  text: string,
  source: SourceId,
  includeAll: boolean,
  stopWords: ReadonlySet<string>,
): ScoredDoc[] {
  const score = lexicalScore(tokens, searchText, stopWords)
  return score > 0 || includeAll ? [{ text, source, score }] : []
}

function guideCandidates(
  tokens: readonly string[],
  corpus: KnowledgeSearchCorpus,
  ageWeeks: number | undefined,
  includeAll: boolean,
  stopWords: ReadonlySet<string>,
): ScoredDoc[] {
  return corpus.guides
    .filter((g) => inAgeBand(ageWeeks, g.from, g.to))
    .flatMap((g) => scoreCandidate(tokens, `${g.topic} ${g.text}`, g.text, g.source, includeAll, stopWords))
}

function checkupCandidates(
  tokens: readonly string[],
  corpus: KnowledgeSearchCorpus,
  ageWeeks: number | undefined,
  includeAll: boolean,
  stopWords: ReadonlySet<string>,
): ScoredDoc[] {
  const schedule = corpus.checkupSchedule ?? CHECKUPS.us
  const visits = ageWeeks === undefined ? schedule.visits.slice(0, 4) : nextCheckups(ageWeeks, 'us', 3, schedule)
  return visits.flatMap((v) => {
    const shots = v.vaccines.length ? ` Vaccines usually offered: ${v.vaccines.join('; ')}.` : ''
    const line = `${v.label} checkup.${shots}`
    const source: SourceId = v.vaccines.length ? 'cdcVaccines' : 'medlineWellChild'
    return scoreCandidate(tokens, `checkup vaccine appointment doctor ${line}`, line, source, includeAll, stopWords)
  })
}

function milestoneCandidates(
  tokens: readonly string[],
  corpus: KnowledgeSearchCorpus,
  ageMonths: number | undefined,
  includeAll: boolean,
  stopWords: ReadonlySet<string>,
): ScoredDoc[] {
  return corpus.milestones
    .filter((m) => ageMonths === undefined || Math.abs(m.ageMonths - ageMonths) <= 3)
    .flatMap((m) =>
      scoreCandidate(
        tokens,
        `milestone ${m.area} ${m.ageMonths} months ${m.text}`,
        `${m.ageMonths}m (${m.area}): ${m.text}`,
        'cdcMilestones',
        includeAll,
        stopWords,
      ),
    )
}

function buildCandidates(
  query: string,
  corpus: KnowledgeSearchCorpus,
  ageWeeks: number | undefined,
  ageMonths: number | undefined,
  includeAll: boolean,
  stopWords: ReadonlySet<string>,
): ScoredDoc[] {
  const tokens = tokenize(query, stopWords)
  return [
    ...guideCandidates(tokens, corpus, ageWeeks, includeAll, stopWords),
    ...checkupCandidates(tokens, corpus, ageWeeks, includeAll, stopWords),
    ...milestoneCandidates(tokens, corpus, ageMonths, includeAll, stopWords),
  ]
}

function formatSources(ids: readonly SourceId[]): string {
  if (ids.length === 0) return ''
  const links = ids.map((id) => `[${SOURCES[id].title}](${SOURCES[id].url})`)
  return `\n\nSources: ${links.join(' · ')}`
}

function formatSafetyReply(query: string, corpus: KnowledgeSearchCorpus, ageWeeks: number | undefined): OfflineReply | undefined {
  const screened = screen(query, ageWeeks, corpus.redFlags)
  if (screened.flags.length === 0 && !screened.dosing) return undefined

  const lines: string[] = ['**Offline safety guidance** (no network):']
  const sources: SourceId[] = []
  for (const flag of screened.flags) {
    lines.push(`- ${flag.say}`)
    if (!sources.includes(flag.source)) sources.push(flag.source)
  }
  if (screened.dosing) {
    lines.push(`- ${DOSING_REPLY}`)
    if (!sources.includes('medlineFever')) sources.push('medlineFever')
  }
  return { text: `${lines.join('\n')}${formatSources(sources)}`, matched: true }
}

function formatAppGuideReply(query: string, stopWords: ReadonlySet<string>): OfflineReply | undefined {
  const tokens = tokenize(query, stopWords)
  const guideHits = findAppGuide(undefined, query)
  const relevant = guideHits.filter((e) => lexicalScore(tokens, `${e.title} ${e.where} ${e.steps.join(' ')}`, stopWords) >= 0.35)
  if (relevant.length === 0) return undefined

  const top = relevant[0]
  if (!top) return undefined
  const bullets = top.steps.slice(0, 4).map((s) => `- ${s}`)
  return {
    text: `**${top.title}** (Offline app guide — Where: ${top.where})\n${bullets.join('\n')}`,
    matched: true,
  }
}

/**
 * Answers baby-care or app-navigation questions offline using vetted SQLite knowledge (`guidance_entry`,
 * `red_flag`, `milestone`, `checkup_visit`) and `APP_GUIDE`, optionally reranked by a local WASM embedding model.
 */
export async function answerOffline(
  query: string,
  corpus: KnowledgeSearchCorpus,
  ageWeeks: number | undefined,
  ageMonths: number | undefined,
  localModel?: LocalModelPort,
): Promise<OfflineReply> {
  const safety = formatSafetyReply(query, corpus, ageWeeks)
  if (safety) return safety

  const stopWords = new Set(corpus.stopWords?.length ? corpus.stopWords : DEFAULT_STOP_WORDS)
  const candidates = buildCandidates(query, corpus, ageWeeks, ageMonths, Boolean(localModel), stopWords)
  if (localModel && candidates.length > 1) {
    const scores = await localModel.rank(
      query,
      candidates.map((c) => c.text),
    )
    candidates.forEach((doc, idx) => {
      const semantic = scores[idx]
      if (typeof semantic === 'number' && Number.isFinite(semantic)) doc.score = doc.score * 0.4 + semantic * 0.6
    })
  }

  candidates.sort((a, b) => b.score - a.score)
  const top = candidates.filter((c) => c.score >= 0.2).slice(0, 3)
  if (top.length > 0) {
    const sources: SourceId[] = []
    const bullets = top.map((c) => {
      if (c.source && !sources.includes(c.source)) sources.push(c.source)
      return `- ${c.text}`
    })
    return {
      text: `**Offline knowledge lookup** (no network):\n${bullets.join('\n')}${formatSources(sources)}`,
      matched: true,
    }
  }

  const appGuide = formatAppGuideReply(query, stopWords)
  if (appGuide) return appGuide

  return { text: '', matched: false }
}
