/** The two store calls the background photo needs; the real Store satisfies it. */
export interface BackgroundPhotoStore {
  getSetting(key: string): Promise<string | undefined>
  setSetting(key: string, value: string): Promise<void>
}

/** The part of the page element the photo is written onto (document.documentElement in the app). */
export interface BackgroundPhotoRoot {
  style: Pick<CSSStyleDeclaration, 'setProperty' | 'removeProperty'>
}

export type BackgroundPhotoResult = { ok: true } | { ok: false; reason: string }

export interface BackgroundPhoto {
  /** Reads the stored photo; a missing or corrupt one yields '' and the gingham look. */
  load(): Promise<string>
  /** Validates, stores and applies; on any failure nothing changes and the reason is returned. */
  save(dataUrl: string): Promise<BackgroundPhotoResult>
  /** Forgets the stored photo and removes it from the page. */
  clear(): Promise<BackgroundPhotoResult>
  /** The photo now on the page, '' when none. */
  current(): string
}
