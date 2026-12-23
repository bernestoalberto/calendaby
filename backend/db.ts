import type { DatabaseSync } from 'node:sqlite'
import { Appointment } from '../src/domain/appointments.js'
import { BabyEvent } from '../src/domain/events.js'
import { CHECKUPS, parseCheckupSchedule } from '../src/knowledge/checkups.js'
import type { CheckupSchedule, Region } from '../src/knowledge/checkups.model.js'
import { GUIDES } from '../src/knowledge/guidance.js'
import { GuideSchema, type Guide } from '../src/knowledge/guidance.model.js'
import { GmailQueryTermSchema, HealthTermSchema, type GmailQueryTerm, type HealthTerm } from './healthTerms.model.js'
import { DEFAULT_GMAIL_QUERY_TERMS, DEFAULT_HEALTH_TERMS } from './healthTerms.seed.js'
import { RedFlagSchema, type RedFlag } from '../src/knowledge/red-flags.model.js'
import { DEFAULT_RED_FLAGS } from '../src/knowledge/red-flags.seed.js'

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
const CREATE_RED_FLAGS_SQL =
  'create table if not exists red_flag (id text primary key, urgency text not null, from_weeks integer not null, to_weeks integer not null, patterns text not null, say text not null, source text not null, sort integer not null)'
const INSERT_RED_FLAG_SQL =
  'insert or ignore into red_flag (id, urgency, from_weeks, to_weeks, patterns, say, source, sort) values (?, ?, ?, ?, ?, ?, ?, ?)'
const LIST_RED_FLAGS_SQL =
  'select id, urgency, from_weeks as fromWeeks, to_weeks as toWeeks, patterns, say, source, sort from red_flag order by sort, id'
const CREATE_GUIDANCE_SQL =
  'create table if not exists guidance_entry (id text primary key, topic text not null, from_weeks integer not null, to_weeks integer not null, text text not null, source text not null, sort integer not null)'
const INSERT_GUIDANCE_SQL =
  'insert or ignore into guidance_entry (id, topic, from_weeks, to_weeks, text, source, sort) values (?, ?, ?, ?, ?, ?, ?)'
const LIST_GUIDANCE_SQL =
  'select topic, from_weeks as "from", to_weeks as "to", text, source from guidance_entry order by sort, id'
const CREATE_CHECKUP_SCHEDULE_SQL =
  'create table if not exists checkup_schedule (region text primary key, name text not null, note text not null, sources text not null)'
const INSERT_CHECKUP_SCHEDULE_SQL =
  'insert or ignore into checkup_schedule (region, name, note, sources) values (?, ?, ?, ?)'
const GET_CHECKUP_SCHEDULE_SQL = 'select name, note, sources from checkup_schedule where region = ?'
const CREATE_CHECKUP_VISIT_SQL =
  'create table if not exists checkup_visit (id text primary key, region text not null, at_weeks real not null, label text not null, vaccines text not null, sort integer not null)'
const INSERT_CHECKUP_VISIT_SQL =
  'insert or ignore into checkup_visit (id, region, at_weeks, label, vaccines, sort) values (?, ?, ?, ?, ?, ?)'
const LIST_CHECKUP_VISITS_SQL = 'select at_weeks as at, label, vaccines from checkup_visit where region = ? order by sort, id'
const CREATE_HEALTH_TERMS_SQL =
  'create table if not exists health_term (term text primary key, kind text not null, not_after_number integer not null, skip_location integer not null)'
const INSERT_HEALTH_TERM_SQL =
  'insert or ignore into health_term (term, kind, not_after_number, skip_location) values (?, ?, ?, ?)'
const LIST_HEALTH_TERMS_SQL =
  'select term, kind, not_after_number as notAfterNumber, skip_location as skipLocation from health_term order by term'
const CREATE_GMAIL_QUERY_TERMS_SQL = 'create table if not exists gmail_query_term (term text primary key, kind text not null)'
const INSERT_GMAIL_QUERY_TERM_SQL = 'insert or ignore into gmail_query_term (term, kind) values (?, ?)'
const LIST_GMAIL_QUERY_TERMS_SQL = 'select term, kind from gmail_query_term order by term'

/** Creates and seeds the table, and returns its reader. */
function openGmailQueryTerms(db: DatabaseSync): () => GmailQueryTerm[] {
  db.exec(CREATE_GMAIL_QUERY_TERMS_SQL)
  const insert = db.prepare(INSERT_GMAIL_QUERY_TERM_SQL)
  for (const t of DEFAULT_GMAIL_QUERY_TERMS) insert.run(t.term, t.kind)
  const list = db.prepare(LIST_GMAIL_QUERY_TERMS_SQL)
  return () =>
    list.all().flatMap((row) => {
      const parsed = GmailQueryTermSchema.safeParse(row)
      return parsed.success ? [parsed.data] : []
    })
}

function parseHealthTermRow(row: Record<string, unknown>): HealthTerm[] {
  const parsed = HealthTermSchema.safeParse({
    term: row.term,
    kind: row.kind,
    notAfterNumber: Boolean(row.notAfterNumber),
    skipLocation: Boolean(row.skipLocation),
  })
  return parsed.success ? [parsed.data] : []
}

function parseRedFlagRow(row: Record<string, unknown>): RedFlag | undefined {
  let patterns: unknown
  try {
    patterns = JSON.parse(String(row.patterns))
  } catch {
    // Skip corrupted JSON rows rather than crashing requests.
    return undefined
  }
  const parsed = RedFlagSchema.safeParse({
    id: row.id,
    urgency: row.urgency,
    from: row.fromWeeks,
    to: row.toWeeks,
    patterns,
    say: row.say,
    source: row.source,
    sort: row.sort,
  })
  return parsed.success ? parsed.data : undefined
}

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
    listRedFlags(): RedFlag[] {
      return [...DEFAULT_RED_FLAGS]
    },
    listGuidance(): Guide[] {
      return [...GUIDES]
    },
    listCheckupSchedule(region: Region = 'us'): CheckupSchedule {
      return CHECKUPS[region]
    },
    listHealthTerms(): HealthTerm[] {
      return [...DEFAULT_HEALTH_TERMS]
    },
    listGmailQueryTerms(): GmailQueryTerm[] {
      return [...DEFAULT_GMAIL_QUERY_TERMS]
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
  db.exec(CREATE_RED_FLAGS_SQL)
  const insertRedFlag = db.prepare(INSERT_RED_FLAG_SQL)
  for (const f of DEFAULT_RED_FLAGS) {
    insertRedFlag.run(f.id, f.urgency, f.from, f.to, JSON.stringify(f.patterns), f.say, f.source, f.sort)
  }
  const listRedFlagsStmt = db.prepare(LIST_RED_FLAGS_SQL)
  db.exec(CREATE_GUIDANCE_SQL)
  const insertGuidance = db.prepare(INSERT_GUIDANCE_SQL)
  GUIDES.forEach((g, i) => {
    insertGuidance.run(`g-${i + 1}`, g.topic, g.from, g.to, g.text, g.source, (i + 1) * 10)
  })
  const listGuidanceStmt = db.prepare(LIST_GUIDANCE_SQL)
  db.exec(CREATE_CHECKUP_SCHEDULE_SQL)
  db.exec(CREATE_CHECKUP_VISIT_SQL)
  const insertSchedule = db.prepare(INSERT_CHECKUP_SCHEDULE_SQL)
  const insertVisit = db.prepare(INSERT_CHECKUP_VISIT_SQL)
  for (const [region, schedule] of Object.entries(CHECKUPS)) {
    insertSchedule.run(region, schedule.name, schedule.note, JSON.stringify(schedule.sources))
    schedule.visits.forEach((v, i) => {
      insertVisit.run(`${region}-${i + 1}`, region, v.at, v.label, JSON.stringify(v.vaccines), (i + 1) * 10)
    })
  }
  const getScheduleStmt = db.prepare(GET_CHECKUP_SCHEDULE_SQL)
  const listVisitsStmt = db.prepare(LIST_CHECKUP_VISITS_SQL)
  db.exec(CREATE_HEALTH_TERMS_SQL)
  const insertHealthTerm = db.prepare(INSERT_HEALTH_TERM_SQL)
  for (const t of DEFAULT_HEALTH_TERMS) {
    insertHealthTerm.run(t.term, t.kind, Number(t.notAfterNumber), Number(t.skipLocation))
  }
  const listHealthTermsStmt = db.prepare(LIST_HEALTH_TERMS_SQL)
  const listGmailQueryTerms = openGmailQueryTerms(db)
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
    listRedFlags(): RedFlag[] {
      return listRedFlagsStmt.all().flatMap((row) => {
        const parsed = parseRedFlagRow(row)
        return parsed ? [parsed] : []
      })
    },
    listGuidance(): Guide[] {
      return listGuidanceStmt.all().flatMap((row) => {
        const parsed = GuideSchema.safeParse(row)
        return parsed.success ? [parsed.data] : []
      })
    },
    listCheckupSchedule(region: Region = 'us'): CheckupSchedule {
      const head = getScheduleStmt.get(region) as { name: string; note: string; sources: string } | undefined
      const visits = head ? (listVisitsStmt.all(region) as Array<{ at: number; label: string; vaccines: string }>) : []
      return parseCheckupSchedule(head, visits, region)
    },
    listHealthTerms(): HealthTerm[] {
      return listHealthTermsStmt.all().flatMap((row) => parseHealthTermRow(row))
    },
    listGmailQueryTerms,
  }
}

export type Db = ReturnType<typeof openDb>
