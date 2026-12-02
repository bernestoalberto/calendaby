import type { DatabaseSync } from 'node:sqlite'
import { Appointment } from '../src/domain/appointments.js'
import { BabyEvent } from '../src/domain/events.js'

function byStart(a: Appointment, b: Appointment): number {
  return (a.startsAt ?? Infinity) - (b.startsAt ?? Infinity)
}

function confirmable(a: Appointment, status: 'confirmed' | 'dismissed'): boolean {
  return status === 'dismissed' || a.startsAt !== undefined
}

const CREATE_EVENTS_SQL = 'create table if not exists events (id text primary key, at integer not null, event text not null)'
const INSERT_EVENT_SQL = 'insert or ignore into events (id, at, event) values (?, ?, ?)'
const EVENTS_SINCE_SQL = 'select event from events where at >= ? order by at'
// Keyed by user as well as id: the id is the Gmail message id, and every query has to name the owner.
// The earlier `appointments` table recorded no owner, so it is left unread.
const CREATE_APPOINTMENTS_SQL =
  'create table if not exists user_appointments (user_id text not null, id text not null, appointment text not null, primary key (user_id, id))'
const INSERT_APPOINTMENT_SQL = 'insert or ignore into user_appointments (user_id, id, appointment) values (?, ?, ?)'
const USER_APPOINTMENTS_SQL = 'select appointment from user_appointments where user_id = ?'
const ONE_APPOINTMENT_SQL = 'select appointment from user_appointments where user_id = ? and id = ?'
const UPDATE_APPOINTMENT_SQL = 'update user_appointments set appointment = ? where user_id = ? and id = ?'
const FORGET_APPOINTMENTS_SQL = 'delete from user_appointments where user_id = ?'

function memoryDb() {
  const rows = new Map<string, BabyEvent>()
  const users = new Map<string, Map<string, Appointment>>()
  const ownedBy = (userId: string) => users.get(userId) ?? new Map<string, Appointment>()
  return {
    putAppointments(userId: string, list: Appointment[]): number {
      const appts = ownedBy(userId)
      users.set(userId, appts)
      let added = 0
      for (const a of list) {
        if (!appts.has(a.id)) {
          appts.set(a.id, a)
          added++
        }
      }
      return added
    },
    appointments(userId: string): Appointment[] {
      return [...ownedBy(userId).values()].sort(byStart)
    },
    setAppointmentStatus(userId: string, id: string, status: 'confirmed' | 'dismissed'): boolean {
      const appts = ownedBy(userId)
      const a = appts.get(id)
      if (!a || !confirmable(a, status)) return false
      appts.set(id, { ...a, status })
      return true
    },
    forgetAppointments(userId: string): void {
      users.delete(userId)
    },
    insert(events: BabyEvent[]): number {
      let stored = 0
      for (const e of events) {
        if (!rows.has(e.id)) {
          rows.set(e.id, e)
          stored++
        }
      }
      return stored
    },
    since(at: number): BabyEvent[] {
      return [...rows.values()].filter((e) => e.at >= at).sort((a, b) => a.at - b.at)
    },
  }
}

export function openDb(path: string = process.env.DB_PATH || (process.env.VERCEL ? '/tmp/calendaby.db' : 'calendaby.db')) {
  const sqlite = process.getBuiltinModule?.('node:sqlite') as { DatabaseSync?: typeof DatabaseSync } | undefined
  if (!sqlite?.DatabaseSync) return memoryDb()
  let db: DatabaseSync
  try {
    db = new sqlite.DatabaseSync(path)
  } catch {
    return memoryDb()
  }
  db.exec(CREATE_EVENTS_SQL)
  db.exec(CREATE_APPOINTMENTS_SQL)
  const putAppt = db.prepare(INSERT_APPOINTMENT_SQL)
  const userAppts = db.prepare(USER_APPOINTMENTS_SQL)
  const oneAppt = db.prepare(ONE_APPOINTMENT_SQL)
  const updateAppt = db.prepare(UPDATE_APPOINTMENT_SQL)
  const forgetAppts = db.prepare(FORGET_APPOINTMENTS_SQL)
  const insert = db.prepare(INSERT_EVENT_SQL)
  const since = db.prepare(EVENTS_SINCE_SQL)

  return {
    putAppointments(userId: string, list: Appointment[]): number {
      let added = 0
      for (const a of list) added += Number(putAppt.run(userId, a.id, JSON.stringify(a)).changes)
      return added
    },
    appointments(userId: string): Appointment[] {
      return userAppts
        .all(userId)
        .map((row) => Appointment.parse(JSON.parse(String(row.appointment))))
        .sort(byStart)
    },
    setAppointmentStatus(userId: string, id: string, status: 'confirmed' | 'dismissed'): boolean {
      const row = oneAppt.get(userId, id)
      if (!row) return false
      const a = Appointment.parse(JSON.parse(String(row.appointment)))
      if (!confirmable(a, status)) return false
      return Number(updateAppt.run(JSON.stringify({ ...a, status }), userId, id).changes) > 0
    },
    forgetAppointments(userId: string): void {
      forgetAppts.run(userId)
    },
    insert(events: BabyEvent[]): number {
      let stored = 0
      for (const e of events) stored += Number(insert.run(e.id, e.at, JSON.stringify(e)).changes)
      return stored
    },
    since(at: number): BabyEvent[] {
      return since.all(at).map((row) => BabyEvent.parse(JSON.parse(String(row.event))))
    },
  }
}

export type Db = ReturnType<typeof openDb>
