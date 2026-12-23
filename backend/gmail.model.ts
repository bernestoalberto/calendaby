import type { Appointment } from '../src/domain/appointments.js'
import type { GmailQueryTerm } from './healthTerms.model.js'

export interface Mail {
  id: string
  from: string
  subject: string
  date: string
  body: string
}

export interface Mailbox {
  /** The ids of matching messages, newest first. Fetches no message. */
  list(query: string, max: number): Promise<string[]>
  read(ids: readonly string[]): Promise<Mail[]>
  search(query: string, max: number): Promise<Mail[]>
}

/** What an import needs for the wider search. Only made for a person who agreed to it. */
export interface WiderSearch {
  terms: readonly GmailQueryTerm[]
  /** Appointment ids already stored; their messages are not read again. */
  storedIds: ReadonlySet<string>
}

/** Finds proposed appointments in the user's mail. Injected so tests never touch Gmail or a model. */
export type Importer = (userId: string, now: string, wider?: WiderSearch) => Promise<Appointment[]>
