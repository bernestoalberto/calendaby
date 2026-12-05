import type { BabyEvent } from './domain/events.js'

export type Tab = 'today' | 'timeline' | 'activity' | 'log' | 'analytics' | 'growth' | 'vaccines' | 'calendar' | 'agent' | 'profile'

export type Toast = { text: string; undo?: BabyEvent[] }
