import type { Context, Hono } from 'hono'
import { z } from 'zod'
import { BabyEvent } from '../src/domain/events.js'
import { NotePhotoData, NotePhotoId } from '../src/domain/notePhoto.js'
import { PhotoSetting } from '../src/domain/photo.js'
import { ChildChangeBatch } from '../src/domain/childSync.js'
import { MAX_TRACKER_CHANGES, TrackerFieldChange } from '../src/domain/trackerSync.js'
import { LEGACY_SHARED_KEYS, SettingChange } from '../src/domain/sharedSettings.js'
import { FeedbackInputSchema } from '../src/domain/feedback.js'
import { HouseholdError, type SharedStore } from './household.js'
import type { RouteContext } from './sharing.model.js'
import type { FeedbackMessage, FeedbackNotifier } from './feedbackEmail.model.js'

export type Env = { Variables: { userId: string | null } }

/** Opens the shared store on first use, so an app without Turso configured still runs everything else. */
export type SharedProvider = () => Promise<SharedStore>

const MAX_BATCH = 200
const MAX_SETTING_CHANGES = 50
const MAX_HOUSEHOLD_ID_LENGTH = 64
const PARTIAL_QUERY = 'partial'
const PARTIAL_ON = '1'
const INVALID_FEEDBACK_MESSAGE = 'Add a title and a message, each within its length limit.'
const INVALID_BATCH_MESSAGE = 'The batch has an event this server does not accept'
const EventId = z.object({ id: z.string().min(1) })
const HouseholdIdHint = z.string().min(1).max(MAX_HOUSEHOLD_ID_LENGTH).optional()

/** Changes made for another family (the phone has not learned it moved yet) are not applied here. */
function forThisHousehold<T>(changes: T[], household: string | undefined, householdId: string): T[] {
  return household === undefined || household === householdId ? changes : []
}

/** A push from an app that did not opt in to partial acceptance, with an event that is not valid: refused whole. */
class InvalidBatch extends Error {
  constructor() {
    super(INVALID_BATCH_MESSAGE)
  }
}

/** Valid events to store, and the ids of the ones that are not (an entry with no id has nothing to hold back). */
function splitEvents(raw: unknown[]): { valid: BabyEvent[]; rejected: string[] } {
  const valid: BabyEvent[] = []
  const rejected: string[] = []
  for (const item of raw) {
    const parsed = BabyEvent.safeParse(item)
    if (parsed.success) valid.push(parsed.data)
    else {
      const named = EventId.safeParse(item)
      if (named.success) rejected.push(named.data.id)
    }
  }
  return { valid, rejected }
}
const Name = z.string().trim().min(1).max(40)
const Code = z.string().trim().min(4).max(12)
const None = z.strictObject({})

// The household always comes from the verified sign-in; no route accepts one from the request.
async function member(c: Context<Env>, provider: SharedProvider, name?: string) {
  const userId = c.get('userId')
  if (!userId) return { error: c.json({ error: 'Sign in required' }, 401) }
  let store: SharedStore
  try {
    store = await provider()
  } catch (err) {
    console.error('shared store unavailable', err)
    return { error: c.json({ error: 'Sharing is not set up yet' }, 503) }
  }
  try {
    return { store, userId, householdId: await store.ensureHousehold(userId, name) }
  } catch (err) {
    return { error: failure(c, err) }
  }
}

function statusFor(problem: HouseholdError['problem']) {
  if (problem === 'too_many_attempts') return 429
  if (problem === 'not_owner') return 403
  if (problem === 'photo_limit') return 429
  return 400
}

/** The answer for a shared store call that failed. */
export function failure(c: Context<Env>, err: unknown) {
  if (err instanceof InvalidBatch) return c.json({ error: err.message }, 400)
  if (err instanceof HouseholdError) {
    return c.json({ error: err.message, problem: err.problem }, statusFor(err.problem))
  }
  console.error('sharing failed', err)
  return c.json({ error: 'Could not reach the shared log' }, 502)
}

/** The message is already saved, so a notifier that throws must not turn the reply into a failure. */
function notifySafely(notify: FeedbackNotifier | undefined, message: FeedbackMessage) {
  try {
    notify?.(message)
  } catch (err) {
    console.error('feedback notifier failed', err instanceof Error ? err.name : 'unknown error')
  }
}

/** Registers the household routes: one POST per operation, like the rest of the backend. */
export function mountSharing(
  app: Hono<Env>,
  provider: SharedProvider,
  forgetLocal: (userId: string) => void,
  notifyFeedback?: FeedbackNotifier,
) {
  function route<S extends z.ZodType>(
    id: string,
    input: S,
    run: (ctx: RouteContext, body: z.infer<S>) => Promise<unknown>,
    nameOf?: (body: z.infer<S>) => string | undefined,
  ) {
    app.post(`/${id}`, async (c) => {
      const body = input.safeParse(await c.req.json().catch(() => null))
      if (!body.success) return c.json({ error: body.error.message }, 400)
      const m = await member(c, provider, nameOf?.(body.data))
      if (m.error) return m.error
      try {
        const partial = c.req.query(PARTIAL_QUERY) === PARTIAL_ON
        return c.json(await run({ store: m.store, userId: m.userId, householdId: m.householdId, partial }, body.data))
      } catch (err) {
        return failure(c, err)
      }
    })
  }

  route('householdInfo', z.strictObject({ name: Name.optional() }), async ({ store, userId, householdId }) => {
    const members = await store.members(householdId)
    return {
      // Enough to see on two screens that they are the same family; never enough to act on one.
      familyId: householdId.slice(0, 6),
      role: members.find((m) => m.userId === userId)?.role ?? 'member',
      members: members.map((m) => ({ userId: m.userId, name: m.name, role: m.role, you: m.userId === userId })),
    }
  }, (b) => b.name)

  // Title and body are stored as typed and may hold HTML: anything that shows them later must escape them.
  // Needs a sign-in but no household, so sending feedback never creates one.
  app.post('/sendFeedback', async (c) => {
    const userId = c.get('userId')
    if (!userId) return c.json({ error: 'Sign in required' }, 401)
    const input = FeedbackInputSchema.safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json({ error: INVALID_FEEDBACK_MESSAGE }, 400)
    try {
      const result = await (await provider()).addFeedback(userId, input.data)
      if (result === 'too_many') return c.json({ error: 'You have sent a lot of feedback today. Try again tomorrow.' }, 429)
      notifySafely(notifyFeedback, { userId, ...input.data })
      return c.json({ ok: true })
    } catch (err) {
      return failure(c, err)
    }
  })

  route('createInvite', None, ({ store, userId, householdId }) => store.createInvite(householdId, userId))

  route('previewInvite', z.strictObject({ code: Code }), ({ store, userId }, { code }) => store.previewInvite(userId, code))

  route(
    'joinHousehold',
    z.strictObject({ code: Code, name: Name }),
    async ({ store, userId }, { code, name }) => ({ joined: Boolean(await store.redeemInvite(userId, code, name)) }),
  )

  route('leaveHousehold', None, async ({ store, userId }) => {
    await store.leave(userId)
    return { left: true }
  })

  // Not a route() like the rest: those create a household for a newcomer, and this one only takes away.
  app.post('/deleteMyData', async (c) => {
    const body = None.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: body.error.message }, 400)
    const userId = c.get('userId')
    if (!userId) return c.json({ error: 'Sign in required' }, 401)
    try {
      forgetLocal(userId)
      await (await provider()).forget(userId)
      return c.json({ deleted: true })
    } catch (err) {
      return failure(c, err)
    }
  })

  route('removeMember', z.strictObject({ userId: z.string().min(1) }), async ({ store, userId, householdId }, body) => ({
    removed: await store.removeMember(householdId, userId, body.userId),
  }))

  route(
    'pushChanges',
    // Events are checked one by one. Only an app that opted in (?partial=1) reads `rejected`; an older one clears its
    // whole outbox on success, so for it any invalid event still fails the batch, as before.
    z.strictObject({ events: z.array(z.unknown()).max(MAX_BATCH), deleted: z.array(z.string().min(1)).max(MAX_BATCH) }),
    async ({ store, householdId, partial }, body) => {
      const { valid, rejected } = splitEvents(body.events)
      if (!partial && valid.length < body.events.length) throw new InvalidBatch()
      const stored = await store.putEvents(householdId, valid)
      const removed = await store.deleteEvents(householdId, body.deleted)
      return { household: householdId, stored, removed, rejected }
    },
  )

  route(
    'pullChanges',
    z.strictObject({ since: z.number().int().nonnegative() }),
    async ({ store, householdId }, { since }) => ({ household: householdId, ...(await store.changesSince(householdId, since)) }),
  )

  route(
    'syncSettings',
    z.strictObject({
      changes: z.array(SettingChange).max(MAX_SETTING_CHANGES),
      keys: z.array(z.string().min(1).max(40)).max(50).optional(),
      household: HouseholdIdHint,
    }),
    async ({ store, householdId }, { changes, keys, household }) => {
      const allowed = new Set<string>(keys ?? LEGACY_SHARED_KEYS)
      const settings = await store.syncSettings(householdId, forThisHousehold(changes, household, householdId))
      return { household: householdId, settings: settings.filter((s) => allowed.has(s.key)) }
    },
  )

  route('getBabyPhoto', z.strictObject({}), async ({ store, householdId }) => ({
    photo: (await store.getBabyPhoto(householdId)) ?? '',
  }))

  route('setBabyPhoto', z.strictObject({ photo: PhotoSetting }), async ({ store, householdId }, { photo }) => {
    await store.setBabyPhoto(householdId, photo)
    return { ok: true }
  })

  route('getNotePhoto', z.strictObject({ id: NotePhotoId }), async ({ store, householdId }, { id }) => ({
    photo: (await store.getNotePhoto(householdId, id)) ?? '',
  }))

  route('putNotePhoto', z.strictObject({ id: NotePhotoId, photo: NotePhotoData }), async ({ store, householdId }, { id, photo }) => {
    await store.putNotePhoto(householdId, id, photo)
    return { ok: true }
  })

  route(
    'syncTrackers',
    z.strictObject({
      changes: z.array(TrackerFieldChange).max(MAX_TRACKER_CHANGES),
      household: HouseholdIdHint,
    }),
    async ({ store, householdId }, { changes, household }) => {
      return { household: householdId, fields: await store.syncTrackers(householdId, forThisHousehold(changes, household, householdId)) }
    },
  )

  route(
    'syncChildren',
    z.strictObject({
      changes: ChildChangeBatch,
      household: HouseholdIdHint,
    }),
    async ({ store, householdId }, { changes, household }) => {
      return { household: householdId, fields: await store.syncChildren(householdId, forThisHousehold(changes, household, householdId)) }
    },
  )
}
