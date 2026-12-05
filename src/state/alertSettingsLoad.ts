import { Appointment as AppointmentSchema } from '../domain/appointments'
import type { Reminder } from '../domain/reminders.model'
import type { AlertSettingsLoad, StoredAppointments } from './alerts.model'

export const REMINDERS_LOAD_FAILED_TOAST = 'Your reminders could not be read. Alerts on this phone are left as they were.'
export const ALERT_SETTINGS_LOAD_FAILED_TOAST = 'Your alert settings could not be read. Alerts on this phone are left as they were.'
const READ_ATTEMPTS = 3
const READ_RETRY_MS = 2_000
const SOFT_READ_FAILED_LOG = 'Could not read alert setting'
const REMINDERS_READ_FAILED_LOG = 'Could not read reminders'
const APPOINTMENTS_CACHE_UNUSABLE_LOG = 'Saved appointments could not be used; they will be fetched again'
const NO_STORED_APPOINTMENTS: StoredAppointments = { list: [], saved: false }
/** Marks a failed read; `undefined` is a valid result of a required read, so it cannot be the marker. */
const READ_FAILED = Symbol('read failed')

/** Every soft read settles; a failed one is logged by name and its state keeps the default. */
function settleSoftReads(softReads: AlertSettingsLoad['softReads']): Promise<unknown> {
  return Promise.all(
    Object.entries(softReads).map(([name, read]) =>
      read.catch((err: unknown) => {
        console.warn(`${SOFT_READ_FAILED_LOG}: ${name}`, err)
      }),
    ),
  )
}

/** One read tried up to `attemptsLeft` times, one after another; each failure is logged and toasted. READ_FAILED when all failed. */
async function readWithRetry<T>(
  load: AlertSettingsLoad,
  read: () => Promise<T>,
  log: string,
  toast: string,
  attemptsLeft = READ_ATTEMPTS,
): Promise<T | typeof READ_FAILED> {
  try {
    return await read()
  } catch (err: unknown) {
    console.warn(log, err)
    load.state.setToast({ text: toast })
    if (attemptsLeft <= 1) return READ_FAILED
    await load.wait(READ_RETRY_MS)
    return readWithRetry(load, read, log, toast, attemptsLeft - 1)
  }
}

/** True when every required read (switch, access, appointments) worked, each tried a few times. */
async function requiredReadsDone(load: AlertSettingsLoad): Promise<boolean> {
  const results = await Promise.all(
    Object.entries(load.requiredReads).map(([name, read]) =>
      readWithRetry(load, read, `${SOFT_READ_FAILED_LOG}: ${name}`, ALERT_SETTINGS_LOAD_FAILED_TOAST),
    ),
  )
  return !results.includes(READ_FAILED)
}

/**
 * Reads what the alert schedule needs, then marks it loaded. When the reminders, the reminders switch, notification
 * access or the appointments cannot be read the settings are never marked loaded, so no sync runs and the phone's
 * pending alerts are not cancelled by a default value.
 */
export async function loadAlertSettings(load: AlertSettingsLoad): Promise<void> {
  const [, required, reminders] = await Promise.all([
    settleSoftReads(load.softReads),
    requiredReadsDone(load),
    readWithRetry<Reminder[]>(load, load.listReminders, REMINDERS_READ_FAILED_LOG, REMINDERS_LOAD_FAILED_TOAST),
  ])
  // The list is set whenever its own read worked, so the reminder form can save even if another read failed.
  if (reminders !== READ_FAILED) load.state.setReminderList(reminders)
  if (!required || reminders === READ_FAILED) return
  load.state.markAlertSettingsLoaded()
}

/**
 * The saved appointments cache. A value that is not JSON or not a list of appointments would fail on every start, so it is
 * logged and read as empty (the list is fetched again) instead of blocking every alert sync.
 */
export function readStoredAppointments(value: string | undefined): StoredAppointments {
  if (!value) return NO_STORED_APPOINTMENTS
  try {
    const parsed = AppointmentSchema.array().safeParse(JSON.parse(value))
    if (parsed.success) return { list: parsed.data, saved: true }
    console.warn(APPOINTMENTS_CACHE_UNUSABLE_LOG, parsed.error)
  } catch (err: unknown) {
    console.warn(APPOINTMENTS_CACHE_UNUSABLE_LOG, err)
  }
  return NO_STORED_APPOINTMENTS
}

export const waitMs = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
