import { z } from 'zod'
import { BabyEvent, DraftEventSchema, MeasureEvent, MilestoneEvent, VaccineEvent, type DraftEvent } from '../domain/events.js'
import { InsightCard } from '../domain/insights.js'
import { ScheduleInput } from '../domain/sharedSettings.js'
import type { TrackerDef } from '../domain/trackerStore.model.js'
import { MEASURE_TYPES } from '../domain/trackerSync.model.js'
import { WHATS_NEW_TABS } from '../domain/whatsNew.model.js'
import { parseLog, type CaptureAgent, type CaptureResult } from './capture.js'
import type { FollowUp, TokenSource } from './remote.model.js'

const NATIVE_BASE_URL = 'https://calendaby.vercel.app'
/** Sync and list calls answer in well under a second; this only catches a request that will never return. */
const BACKEND_TIMEOUT_MS = 20_000
/** Reads Gmail and asks a model per message on the server, which has no limit of its own (Vercel default). */
const IMPORT_TIMEOUT_MS = 120_000
/** One model call on a visit note; slower than a sync call, far quicker than a Gmail import. */
const SUGGEST_TIMEOUT_MS = 60_000
const SLOW_OPERATION_TIMEOUT_MS: Readonly<Record<string, number>> = {
  importAppointments: IMPORT_TIMEOUT_MS,
  suggestFollowUps: SUGGEST_TIMEOUT_MS,
}
const MAX_FOLLOW_UPS = 5
const MAX_FOLLOW_UP_TEXT = 80
const TIMEOUT_MESSAGE = 'The server took too long to answer'
// Opt-ins an older server ignores: a query string, not a body field (its strict bodies would refuse one) or a header
// (its CORS would refuse one). `partial` lets a push store the good events and name the rejected ones;
// `everyone` says this app keeps a caregiver's visits apart from the baby's.
const OPT_IN_QUERY: Readonly<Record<string, string>> = { pushChanges: '?partial=1', listAppointments: '?everyone=1' }

const AgentTracker = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,31}$/),
  label: z.string().min(1).max(30),
  measure: z.enum(MEASURE_TYPES),
  unit: z.string().max(16).optional(),
})

/** A running prescription course as the phone shows it; the name and note are what the parent typed, treated as data. */
const AgentCourse = z.object({
  name: z.string().min(1).max(40),
  dayText: z.string().max(20),
  nextAt: z.number().int().optional(),
  note: z.string().max(60),
})

/** Body the app sends to /api/agent; the Vercel function runs the agent. */
export const AgentRequest = z.object({
  mode: z.enum(['capture', 'chat', 'insights']),
  prompt: z.string().min(1).max(2000),
  now: z.string().min(1), // ISO 8601 with the parent's UTC offset
  events: z.array(BabyEvent).max(500).optional(),
  birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), // YYYY-MM-DD from Profile
  sex: z.enum(['girl', 'boy']).optional(), // Profile; only used for WHO growth percentiles
  marks: z.array(MilestoneEvent).max(400).optional(), // the parent's milestone answers, for the same reason
  measures: z.array(MeasureEvent).max(200).optional(), // every growth reading, since the 500 latest events may not reach back to them
  vaccines: z.array(VaccineEvent).max(200).optional(), // the vaccination record, for the same reason
  trackers: z.array(AgentTracker).max(30).optional(), // active custom/built-in trackers, treated as data
  courses: z.array(AgentCourse).max(3).optional(), // courses live only on the phone, so the assistant is told
  schedule: ScheduleInput.optional(),
})
export type AgentRequest = z.infer<typeof AgentRequest>

export const OpenScreen = z.object({
  tab: z.enum(WHATS_NEW_TABS).optional(),
  sheet: z.enum(['handoff', 'whatsNew']).optional(),
})
export type OpenScreen = z.infer<typeof OpenScreen>

export const AgentResponse = z.object({
  reply: z.string(),
  drafts: z.array(DraftEventSchema),
  questions: z.array(z.string()),
  insights: z.array(InsightCard).optional(), // only in insights mode
  open: OpenScreen.optional(),
})
export type AgentResponse = z.infer<typeof AgentResponse>

/** Local time with offset, e.g. 2026-10-22T16:10:00-04:00, so the agent resolves "at 3" in the parent's zone. */
export function isoWithOffset(d: Date): string {
  const pad = (n: number) => String(Math.abs(n)).padStart(2, '0')
  const off = -d.getTimezoneOffset()
  const sign = off >= 0 ? '+' : '-'
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${sign}${pad(Math.trunc(off / 60))}:${pad(off % 60)}`
  )
}

let tokenSource: TokenSource | undefined

/** Set by the Account card once Clerk is ready; stays unset (signed out) otherwise. */
export function setAgentTokenSource(source: TokenSource | undefined): void {
  tokenSource = source
}

/** A backend call that has not answered by then is abandoned, so one hung request cannot block every later sync. */
export function backendTimeoutFor(operationId: string): number {
  return SLOW_OPERATION_TIMEOUT_MS[operationId] ?? BACKEND_TIMEOUT_MS
}

function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new Error(TIMEOUT_MESSAGE)
}

/** Settles with `work`, or rejects once `signal` aborts; covers promises that take no signal of their own. */
function bounded<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return work
  if (signal.aborted) return Promise.reject(abortError(signal))
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError(signal))
    signal.addEventListener('abort', onAbort, { once: true })
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort))
  })
}

/** A failing token source means signed out; a token source that hangs past the signal throws instead. */
async function readToken(signal: AbortSignal | undefined): Promise<string | null> {
  if (!tokenSource) return null
  return bounded(
    tokenSource().catch(() => null),
    signal,
  )
}

async function post(path: string, body: unknown, fetchImpl: typeof fetch, signal?: AbortSignal): Promise<Response> {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
  const base = cap?.isNativePlatform?.() ? NATIVE_BASE_URL : ''
  const token = await readToken(signal)
  const res = await bounded(
    fetchImpl(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
      signal,
    }),
    signal,
  )
  if (!res.ok) {
    const detail = (await bounded(res.json(), signal).catch(() => null)) as { error?: unknown } | null
    throw new Error(typeof detail?.error === 'string' ? detail.error : `Server returned ${res.status}`)
  }
  return res
}

export async function callAgent(body: AgentRequest, fetchImpl: typeof fetch = fetch): Promise<AgentResponse> {
  return AgentResponse.parse(await (await post('/api/agent', body, fetchImpl)).json())
}

/** One backend operation by operationId; the caller validates the shape it expects. The limit covers token, request and body. */
export async function callBackend<T>(
  operationId: string,
  body: unknown,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = backendTimeoutFor(operationId),
): Promise<T> {
  // AbortController and setTimeout, not AbortSignal.timeout: that needs iOS 16 and the app supports iOS 15.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error(TIMEOUT_MESSAGE)), timeoutMs)
  try {
    const res = await post(`/api/backend/${operationId}${OPT_IN_QUERY[operationId] ?? ''}`, body, fetchImpl, controller.signal)
    return (await bounded(res.json(), controller.signal)) as T
  } finally {
    clearTimeout(timer)
  }
}

const FollowUpsResponse = z.object({
  suggestions: z
    .array(
      z.object({
        text: z.string().min(1).max(MAX_FOLLOW_UP_TEXT),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
        repeat: z.enum(['once', 'daily']),
      }),
    )
    .max(MAX_FOLLOW_UPS),
})

/** Proposed follow-ups for a visit note (signed in and subscribed); the parent reviews each before it is added. */
export async function requestFollowUps(note: string, now: Date, fetchImpl: typeof fetch = fetch): Promise<FollowUp[]> {
  const res = await callBackend<unknown>('suggestFollowUps', { note, now: isoWithOffset(now) }, fetchImpl)
  return FollowUpsResponse.parse(res).suggestions
}

/**
 * Rules first, agent second: clauses the offline parser understands never leave the phone,
 * and only the leftovers go to the LLM. Offline or on error, the leftovers come back as unsure.
 */
export function toAgentTrackers(trackers?: readonly TrackerDef[]): AgentRequest['trackers'] {
  if (!trackers || trackers.length === 0) return undefined
  const active = trackers.filter((t) => t.state === 'active').slice(0, 30)
  if (active.length === 0) return undefined
  return active.map((t) => ({ id: t.id, label: t.label, measure: t.measure, unit: t.unit || undefined }))
}

export class HybridCaptureAgent implements CaptureAgent {
  private readonly call: typeof callAgent

  constructor(call: typeof callAgent = callAgent) {
    this.call = call
  }

  async capture(text: string, now: Date, trackers?: readonly TrackerDef[]): Promise<CaptureResult> {
    const local = parseLog(text, now, trackers)
    if (local.unsure.length === 0) return local
    if ((globalThis as { navigator?: { onLine?: boolean } }).navigator?.onLine === false) return local

    try {
      const res = await this.call({
        mode: 'capture',
        prompt: local.unsure.join(', '),
        now: isoWithOffset(now),
        trackers: toAgentTrackers(trackers),
      })
      const drafts: DraftEvent[] = [...local.drafts, ...res.drafts]
      return { drafts, courses: local.courses, unsure: res.questions }
    } catch {
      return local
    }
  }
}
