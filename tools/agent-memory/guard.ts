import type { GuardResult, Kind, SecretPattern } from './memory.model.ts'

const BODY_CAP = 6000
const HANDOFF_CAP = 2000

const API_KEYS: readonly RegExp[] = [
  /\bsk-[\w-]{20,}/,
  /\b(sk|rk)_(live|test)_[A-Za-z0-9]{16,}/,
  /\b(AKIA|ASIA)[0-9A-Z]{16}/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /\bgithub_pat_\w{30,}/,
  /\bAIza[\w-]{35}/,
  /\bxox[abpr]-[A-Za-z0-9-]{10,}/,
  /\bwhsec_[A-Za-z0-9+/=]{16,}/,
  /\bGOCSPX-[\w-]{16,}/,
  /\bya29\.[\w-]{16,}/,
  /\bnpm_[A-Za-z0-9]{30,}/,
]

// Catches accidents only; it cannot recognise family data such as names.
const SECRET_PATTERNS: readonly SecretPattern[] = [
  // A host must follow, so a "postgres://..." placeholder passes.
  { label: 'a database URL', pattern: /\b(postgres(ql)?|mysql|mariadb|mongodb|rediss?|libsql)(\+[\w.-]+)?:\/\/[a-z0-9[]/i },
  { label: 'a URL with a password', pattern: /\b[a-z][\w+.-]*:\/\/[^\s/?#@:]*:[^\s/?#@]+@/i },
  ...API_KEYS.map((pattern) => ({ label: 'an API key', pattern })),
  { label: 'a JSON web token', pattern: /\beyJ[\w-]{5,}\.[\w-]{5,}\.[\w-]{5,}/ },
  { label: 'a password', pattern: /password=["']?[^\s"'=]/i },
  { label: 'a private key block', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY/ },
  // A digit is required, so prose such as "Bearer authorization/authentication" passes.
  { label: 'a bearer token', pattern: /\bbearer\s+(?=[\w.~+/=-]*\d)[\w.~+/=-]{16,}/i },
  // Skips git@host:path remotes, name@1.2.3 versions and name@2x.png image files.
  {
    label: 'an email address',
    pattern: /(?<![\w.%+-])[\w.%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/,
    except: [/^git@[\w.-]+:/, /^[\w.%+-]+@\d+\.\d+\./, /^[\w.%+-]+@[\w-]+\.(png|jpe?g|gif|webp|svg|avif)\b/],
  },
]

function matches({ pattern, except }: SecretPattern, body: string): boolean {
  if (!except) return pattern.test(body)
  const search = new RegExp(pattern, pattern.flags + 'g')
  for (let found = search.exec(body); found; found = search.exec(body)) {
    const rest = body.slice(found.index)
    if (!except.some((exception) => exception.test(rest))) return true
    // An excused match may still hide a real one that starts inside it.
    search.lastIndex = found.index + 1
  }
  return false
}

/** The reason is fixed text, so a refusal never repeats what was matched. */
export function guardBody(kind: Kind, body: string): GuardResult {
  const cap = kind === 'handoff' ? HANDOFF_CAP : BODY_CAP
  // Spreading counts code points, as Postgres length() does.
  if ([...body].length > cap) return { ok: false, reason: `body is over ${cap} characters` }
  const found = SECRET_PATTERNS.find((secret) => matches(secret, body))
  return found ? { ok: false, reason: `body looks like it contains ${found.label}` } : { ok: true }
}
