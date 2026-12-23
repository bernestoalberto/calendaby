import { z } from 'zod'

export interface NativeSignInConfig {
  /** Clerk's Frontend API, e.g. https://example.clerk.accounts.dev. */
  frontendApi: string
  /** The public Clerk OAuth application made for the Android app. */
  clientId: string
}

export const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().positive(),
})

export const userInfoSchema = z.object({
  sub: z.string().optional(),
  given_name: z.string().optional(),
  name: z.string().optional(),
  email: z.string().optional(),
})

export const nativeSessionSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  expiresAt: z.number(),
  /** Clerk's user id; missing from sign-ins stored before it was kept. */
  sub: z.string().optional(),
  /** Made on this phone when the profile gave neither `sub` nor email. */
  localId: z.string().optional(),
  name: z.string().optional(),
  email: z.string().optional(),
})

export type NativeSession = z.infer<typeof nativeSessionSchema>

export const pendingSignInSchema = z.object({ codeVerifier: z.string(), state: z.string() })

export interface HttpReply {
  status: number
  data: unknown
}

/** Requests go through the native layer, so Clerk's endpoints need no CORS for the app's origin. */
export interface NativeHttp {
  postForm: (url: string, form: Record<string, string>) => Promise<HttpReply>
  getJson: (url: string, accessToken: string) => Promise<HttpReply>
}
