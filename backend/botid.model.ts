import type { Verifier } from './auth.model.js'

interface BotIdVerdict {
  isHuman: boolean
  isBot: boolean
  isVerifiedBot: boolean
  bypassed: boolean
}

interface BotIdCheckOptions {
  advancedOptions?: {
    checkLevel?: 'basic' | 'deepAnalysis'
    extraAllowedHosts?: string[]
    headers?: Record<string, string | string[] | undefined>
  }
}

export interface BotIdGuardDeps {
  isVercel?: boolean
  extraAllowedHosts?: string[]
  check?: (opts?: BotIdCheckOptions) => Promise<BotIdVerdict>
  /** Clerk session verifier for native requests. Defaults to one built from CLERK_SECRET_KEY. */
  verify?: Verifier
}
