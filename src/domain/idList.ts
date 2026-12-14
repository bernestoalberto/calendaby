const EMPTY_LIST_JSON = '[]'

/** Reads a settings value holding a JSON array of ids; corrupt storage or non-string entries are ignored. */
export function parseIdList(raw: string | undefined): string[] {
  try {
    const parsed: unknown = JSON.parse(raw || EMPTY_LIST_JSON)
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    // A hand-edited or half-written setting is treated as empty rather than breaking the app.
    return []
  }
}
