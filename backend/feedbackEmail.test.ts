import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildEmail, createFeedbackNotifier } from './feedbackEmail.js'
import type { FeedbackEmailEnv, FeedbackMessage } from './feedbackEmail.model.js'

const KEY = 're_test_key'
const OWNER = 'owner@example.com'
const TIMEOUT_MS = 5000
const message: FeedbackMessage = { userId: 'user_mom', title: 'Secret title', body: 'Private words' }
const env: FeedbackEmailEnv = { RESEND_API_KEY: KEY, FEEDBACK_EMAIL_TO: OWNER }

let logged: unknown[][]

beforeEach(() => {
  logged = []
  for (const level of ['log', 'info', 'warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logged.push(args)
    })
  }
})

afterEach(() => {
  vi.restoreAllMocks()
})

/** Runs the notifier and waits for the work it deferred. */
async function send(settings: FeedbackEmailEnv, fetchImpl: typeof fetch, sent = message) {
  const deferred: Promise<unknown>[] = []
  createFeedbackNotifier({ env: settings, fetch: fetchImpl, defer: (work) => deferred.push(work) })(sent)
  await Promise.all(deferred)
}

const answering = (status: number, body = '{}') => vi.fn<typeof fetch>(() => Promise.resolve(new Response(body, { status })))

function expectPrivateLogs() {
  const text = logged.flat().map((part) => (part instanceof Error ? `${part.name} ${part.message}` : JSON.stringify(part))).join(' ')
  for (const secret of [message.title, message.body, OWNER, KEY, 'response detail']) expect(text).not.toContain(secret)
}

describe('buildEmail', () => {
  it('makes a one-line prefixed subject from a title with control, bidi and line separator characters', () => {
    const title = 'Hi\r\nBcc: x@example.com\u202Eevil\u2028next\u2029end\u0000'
    const { subject } = buildEmail({ ...message, title }, { from: 'a@example.com', to: OWNER })
    expect(subject).toBe('[Calendaby feedback] Hi Bcc: x@example.com evil next end')
  })

  it('keeps the joiners that family emoji and Persian words need, and still drops bidi overrides', () => {
    const joined = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467} \u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645'
    const email = buildEmail({ ...message, title: `${joined}\u202E`, body: `${joined}\u202E` }, { from: 'a@example.com', to: OWNER })
    expect(email.subject).toBe(`[Calendaby feedback] ${joined}`)
    expect(email.text).toContain(`\n\n${joined} \n\n`)
    expect(email.text).not.toContain('\u202E')
  })

  it('keeps newlines and tabs in the text, drops other control characters and names the account', () => {
    const { text } = buildEmail({ ...message, body: 'one\n\ttwo\u202E\u0007three' }, { from: 'a@example.com', to: OWNER })
    expect(text).toContain('one\n\ttwo  three')
    expect(text).toContain(message.title)
    expect(text).toContain(message.userId)
  })
})

describe('createFeedbackNotifier', () => {
  it('posts a plain text email to Resend', async () => {
    const fetchImpl = answering(200)
    await send(env, fetchImpl)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe('https://api.resend.com/emails')
    expect(init?.method).toBe('POST')
    expect(init?.headers).toEqual({ Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', 'User-Agent': 'calendaby' })
    const payload = JSON.parse(String(init?.body))
    expect(Object.keys(payload).sort((a, b) => a.localeCompare(b))).toEqual(['from', 'subject', 'text', 'to'])
    expect(payload).toMatchObject({ from: 'Calendaby <onboarding@resend.dev>', to: OWNER, subject: '[Calendaby feedback] Secret title' })
    expect(payload.text).toContain('Private words')
    expect(logged).toEqual([])
  })

  it('uses the configured sender', async () => {
    const fetchImpl = answering(200)
    await send({ ...env, FEEDBACK_EMAIL_FROM: 'Baby <hello@example.com>' }, fetchImpl)
    expect(JSON.parse(String(fetchImpl.mock.calls[0][1]?.body)).from).toBe('Baby <hello@example.com>')
  })

  it.each([
    ['key', { FEEDBACK_EMAIL_TO: OWNER }],
    ['recipient', { RESEND_API_KEY: KEY }],
  ])('skips and says so without a %s', async (_missing, settings) => {
    const fetchImpl = answering(200)
    await send(settings, fetchImpl)
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(logged).toEqual([['feedback email not configured']])
  })

  it('logs only the status when Resend refuses', async () => {
    const fetchImpl = answering(422, 'response detail')
    await send(env, fetchImpl)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(logged)).toContain('422')
    expectPrivateLogs()
  })

  it('logs only the error name when the request fails', async () => {
    await send(env, vi.fn<typeof fetch>().mockRejectedValue(new TypeError(`response detail ${OWNER} ${message.title}`)))
    expect(JSON.stringify(logged)).toContain('TypeError')
    expectPrivateLogs()
  })

  it('gives up after the timeout', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort(new DOMException('late', 'TimeoutError')))
    await send(env, vi.fn<typeof fetch>((_url, init) => Promise.reject(init?.signal?.reason)))
    expect(timeout).toHaveBeenCalledWith(TIMEOUT_MS)
    expect(JSON.stringify(logged)).toContain('TimeoutError')
    expectPrivateLogs()
  })

  it('hands the unfinished send to defer, so the server stays up until it settles', async () => {
    const defer = vi.fn<(work: Promise<void>) => void>()
    createFeedbackNotifier({ env, fetch: () => new Promise<Response>(() => undefined), defer })(message)
    expect(defer).toHaveBeenCalledTimes(1)
    const state = await Promise.race([defer.mock.calls[0][0].then(() => 'settled'), new Promise((done) => setTimeout(done, 0, 'pending'))])
    expect(state).toBe('pending')
  })

  it('never throws when defer does', async () => {
    const notify = createFeedbackNotifier({
      env,
      fetch: answering(200),
      defer: () => {
        throw new Error(`response detail ${message.title}`)
      },
    })
    expect(() => notify(message)).not.toThrow()
    expectPrivateLogs()
  })
})
