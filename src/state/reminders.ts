import { firstFreeSlot, REMINDER_SLOTS, REMINDER_TEXT_MAX, reminderIds, reminderSchema, validateForSave } from '../domain/reminders'
import type { Reminder, SaveCheck } from '../domain/reminders.model'
import type { ReminderActions, ReminderActionsDeps, ReminderDraft, ReminderSaveResult } from './reminders.model'

export const REMINDER_INVALID = `Check the reminder: it needs text (up to ${REMINDER_TEXT_MAX} characters), a time and at least one day.`
export const REMINDER_LIMIT_REACHED = `You have ${REMINDER_SLOTS} reminders, the most this phone can hold. Delete one to add another.`
export const REMINDER_SAVE_FAILED = 'The reminder could not be saved. Nothing was changed; please try again.'
export const REMINDER_DELETE_FAILED = 'The reminder could not be deleted. Nothing was changed; please try again.'
export const REMINDER_NOT_FOUND = 'That reminder no longer exists.'
export const REMINDERS_NOT_LOADED = 'Your reminders are still loading. Please try again in a moment.'
export const REMINDER_CANCEL_FAILED = 'The change was saved, but the old alert could not be removed yet. It is retried on the next sync.'
const SAVE_FAILED_LOG = 'Could not save reminder'
const DELETE_FAILED_LOG = 'Could not delete reminder'
const CANCEL_FAILED_LOG = 'Could not cancel old reminder alerts'

const bySlot = (a: Reminder, b: Reminder): number => a.slot - b.slot

/** The full reminder to store, or why it cannot be saved. A disabled reminder never rings, so a past one-off may be switched off. */
function checkDraft(draft: ReminderDraft, taken: readonly Pick<Reminder, 'slot'>[], now: number): ReminderSaveResult {
  const slot = draft.slot ?? firstFreeSlot(taken)
  if (slot === undefined) return { ok: false, reason: REMINDER_LIMIT_REACHED }
  const parsed = reminderSchema.safeParse({ ...draft, slot })
  if (!parsed.success) return { ok: false, reason: REMINDER_INVALID }
  const reminder: Reminder = parsed.data
  if (!reminder.enabled) return { ok: true, reminder }
  const check = validateForSave(reminder, now)
  return check.ok ? { ok: true, reminder } : check
}

/**
 * Cancels the old reminder's ids, then hands the new list to the state. The cancel is queued first, so the re-sync the
 * state change triggers runs after it and cannot lose the newly scheduled alert. A failed cancel is logged, not thrown:
 * the write already happened, and the next sync no longer keeps those ids.
 */
async function commit(deps: ReminderActionsDeps, old: Reminder | undefined, list: Reminder[]): Promise<void> {
  const cancelled = old ? deps.cancelReminderIds(reminderIds(old)) : Promise.resolve()
  // Copy then sort, not toSorted: iOS 15 WebViews lack it.
  deps.state.setReminderList([...list].sort(bySlot))
  try {
    await cancelled
  } catch (err: unknown) {
    console.warn(CANCEL_FAILED_LOG, err)
    deps.state.setToast({ text: REMINDER_CANCEL_FAILED })
  }
}

/** Runs tasks one at a time in call order; a rejected task does not stall the ones behind it. */
function serialQueue(): <T>(task: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve()
  return (task) => {
    const run = tail.then(task)
    tail = run.catch(() => undefined)
    return run
  }
}

/**
 * Save and delete for the parent's reminders: persist first, then cancel old alerts and update the state. Writes are
 * serialized, so each one picks its slot from the list the previous one left.
 */
export function createReminderActions(deps: ReminderActionsDeps): ReminderActions {
  const current = (): readonly Reminder[] => deps.state.getSnapshot().reminderList
  const notLoaded = { ok: false, reason: REMINDERS_NOT_LOADED } as const

  const actions: ReminderActions = {
    async save(draft) {
      if (!deps.state.getSnapshot().reminderListLoaded) return notLoaded
      const list = current()
      // A new reminder also avoids slots whose stored row could not be read, so it never overwrites them.
      let stored: number[] = []
      try {
        if (draft.slot === undefined) stored = await deps.store.occupiedReminderSlots()
      } catch (err: unknown) {
        console.warn(SAVE_FAILED_LOG, err)
        return { ok: false, reason: REMINDER_SAVE_FAILED }
      }
      const result = checkDraft(draft, [...list, ...stored.map((slot) => ({ slot }))], deps.now())
      if (!result.ok) return result
      const { reminder } = result
      try {
        await deps.store.saveReminder(reminder)
      } catch (err: unknown) {
        console.warn(SAVE_FAILED_LOG, err)
        return { ok: false, reason: REMINDER_SAVE_FAILED }
      }
      // Re-read after the write: another save or delete may have changed the list meanwhile.
      const fresh = current()
      const old = fresh.find((r) => r.slot === reminder.slot) ?? list.find((r) => r.slot === reminder.slot)
      await commit(deps, old, [...fresh.filter((r) => r.slot !== reminder.slot), reminder])
      return result
    },

    async remove(slot): Promise<SaveCheck> {
      if (!deps.state.getSnapshot().reminderListLoaded) return notLoaded
      const list = current()
      const old = list.find((r) => r.slot === slot)
      if (!old) return { ok: false, reason: REMINDER_NOT_FOUND }
      try {
        await deps.store.deleteReminder(slot)
      } catch (err: unknown) {
        console.warn(DELETE_FAILED_LOG, err)
        return { ok: false, reason: REMINDER_DELETE_FAILED }
      }
      await commit(deps, old, current().filter((r) => r.slot !== slot))
      return { ok: true }
    },
  }

  const enqueue = serialQueue()
  return {
    save: (draft) => enqueue(() => actions.save(draft)),
    remove: (slot) => enqueue(() => actions.remove(slot)),
  }
}
