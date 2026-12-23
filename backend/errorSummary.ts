const UNKNOWN_ERROR = 'unknown error'

const nameAndStatus = (err: Error): string =>
  'statusCode' in err && typeof err.statusCode === 'number' ? `${err.name} ${err.statusCode}` : err.name

/**
 * The error name and HTTP status only: a model or Google error can quote private text in its message, cause and bodies.
 * The AI SDK's error for failed retries has no status of its own, so the last try's name and status follow it.
 */
export function errorSummary(err: unknown): string {
  if (!(err instanceof Error)) return UNKNOWN_ERROR
  const own = nameAndStatus(err)
  return 'lastError' in err && err.lastError instanceof Error ? `${own} ${nameAndStatus(err.lastError)}` : own
}
