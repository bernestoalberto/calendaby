import type { DraftEvent } from '../domain/events.js'

type DraftOf<K extends DraftEvent['kind']> = Extract<DraftEvent, { kind: K }>

export type FeedMethod = DraftOf<'feed'>['method']
export type FeedSide =NonNullable<DraftOf<'feed'>['side']>
export type DiaperContents = DraftOf<'diaper'>['contents']
