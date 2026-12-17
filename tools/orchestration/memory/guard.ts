import type { z } from 'zod'
import type { GuardRule } from '../core/pack.model.ts'
import type { GuardResult, Refusal, SecretPattern } from './memory.model.ts'

const API_KEYS: readonly RegExp[] = [
  /\bsk-[\w-]{20,}/,
  /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /\bgithub_pat_\w{30,}/,
  /\bAIza[\w-]{35}/,
  /\bxox[abpr]-[A-Za-z0-9-]{10,}/,
  /\bwhsec_[A-Za-z0-9+/=]{16,}/,
  /\bGOCSPX-[\w-]{16,}/,
  /\bya29\.[\w-]{16,}/,
  /\bnpm_[A-Za-z0-9]{30,}/,
]

const BASE_SECRET_PATTERNS: readonly SecretPattern[] = [
  { label: 'a database URL', pattern: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb|rediss?|libsql)(?:\+[\w.-]+)?:\/\/[a-z0-9[]/i },
  { label: 'a URL with a password', pattern: /\b[a-z][\w+.-]*:\/\/[^\s/?#@:]*:[^\s/?#@]+@/i },
  ...API_KEYS.map((pattern) => ({ label: 'an API key', pattern })),
  { label: 'a JSON web token', pattern: /\beyJ[\w-]{5,}\.[\w-]{5,}\.[\w-]{5,}/ },
  { label: 'a password', pattern: /password=["']?[^\s"'=]/i },
  { label: 'a private key block', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY/ },
  { label: 'a bearer token', pattern: /\bbearer\s+(?=[\w.~+/=-]*\d)[\w.~+/=-]{16,}/i },
  {
    label: 'an email address',
    pattern: /(?<![\w.%+-])[\w.%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/,
    except: [/^git@[\w.-]+:/, /^[\w.%+-]+@\d+\.\d+\./, /^[\w.%+-]+@[\w-]+\.(?:png|jpe?g|gif|webp|svg|avif)\b/],
  },
]

function matchesSecret({ pattern, except }: SecretPattern, body: string): boolean {
  if (!except) return pattern.test(body)
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`
  const search = new RegExp(pattern.source, flags)
  for (let found = search.exec(body); found; found = search.exec(body)) {
    const rest = body.slice(found.index)
    if (!except.some((exception) => exception.test(rest))) return true
    search.lastIndex = found.index + 1
  }
  return false
}

export function compileGuardRules(rules: readonly GuardRule[]): SecretPattern[] {
  return rules.map((r) => ({ label: r.label, pattern: new RegExp(r.pattern, r.flags) }))
}

/** Checks body length against the artifact cap and rejects secrets and pack-defined sensitive patterns. */
export function guardBody(body: string, maxLength: number, extraPatterns: readonly SecretPattern[] = []): GuardResult {
  if ([...body].length > maxLength) return { ok: false, reason: `body is over ${maxLength} characters` }
  const all = extraPatterns.length > 0 ? [...BASE_SECRET_PATTERNS, ...extraPatterns] : BASE_SECRET_PATTERNS
  const found = all.find((secret) => matchesSecret(secret, body))
  return found ? { ok: false, reason: `body looks like it contains ${found.label}` } : { ok: true }
}

/** Says which argument failed and why, without echoing its value. */
export function invalidArguments(error: z.ZodError): Refusal {
  const details = error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`.trim())
  return { ok: false, reason: `invalid arguments: ${details.join('; ')}` }
}
