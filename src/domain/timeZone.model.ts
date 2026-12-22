/** The two settings calls shareTimeZone needs, so this file does not import the store (it imports shared settings). */
export interface SettingStore {
  setting(key: string): string | undefined
  setSetting(key: string, value: string): Promise<void>
}
