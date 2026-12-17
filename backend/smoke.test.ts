import { afterAll, beforeAll, expect, it } from 'vitest'
import { createServer, type ViteDevServer } from 'vite'

// One literal address on both sides. `localhost` binds to ::1 only, and while a cold compile keeps this thread busy
// Node can give up on ::1 and try 127.0.0.1, where nothing listens.
const HOST = '127.0.0.1'

let server: ViteDevServer
let base: string

beforeAll(async () => {
  process.env.DB_PATH = ':memory:'
  server = await createServer({ logLevel: 'silent', server: { host: HOST, port: 0 } })
  delete process.env.CLERK_SECRET_KEY // the dev server loads .env.local
  await server.listen()
  const address = server.httpServer?.address()
  base = `http://${HOST}:${typeof address === 'object' && address ? address.port : ''}`
})

afterAll(() => server.close())

// The first request makes Vite compile the app cold, which is slow while the whole suite runs in parallel.
const SMOKE_TIMEOUT_MS = 30_000

it('serves the app and the backend', { timeout: SMOKE_TIMEOUT_MS }, async () => {
  expect((await fetch(base)).status).toBe(200)
  // Signed out, so the route answers by asking for sign-in, which shows the backend is mounted.
  const res = await fetch(`${base}/api/backend/listAppointments`, { method: 'POST', body: '{}' })
  expect([res.status, await res.json()]).toEqual([401, { error: 'Sign in required' }])
  // Sharing routes (pullChanges, etc.) must also be mounted in dev, not 404.
  const syncRes = await fetch(`${base}/api/backend/pullChanges`, { method: 'POST', body: '{"since":0}' })
  expect([syncRes.status, await syncRes.json()]).toEqual([401, { error: 'Sign in required' }])
})
