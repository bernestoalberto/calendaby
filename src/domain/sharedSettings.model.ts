import type { SHARED_KEYS, SHARED_LIST_IDS } from './sharedSettings.js'

export type SharedListId = (typeof SHARED_LIST_IDS)[number]
export type ListKey = `list.${SharedListId}`
export type SharedKey = (typeof SHARED_KEYS)[number]

export interface SettingValueDraft {
  key: SharedKey
  value: string
}

export interface SettingChangeDraft extends SettingValueDraft {
  base?: string
}
