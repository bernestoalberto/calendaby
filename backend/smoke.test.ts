import { afterAll, beforeAll, expect, it } from 'vitest'
import { createServer, type ViteDevServer } from 'vite'

let server: ViteDevServer
let base: string

beforeAll(async () => {
  process.env.DB_PATH = ':memory:'
  server = await createServer({ logLevel: 'silent', server: { port: 0 } })
  delete process.env.CLERK_SECRET_KEY // the dev server loads .env.local
  await server.listen()
  const address = server.httpServer?.address()
  base = `http://localhost:${typeof address === 'object' && address ? address.port : ''}`
})

afterAll(() => server.close())

it('serves the app and the backend', async () => {
  expect((await fetch(base)).status).toBe(200)
  // Signed out, so the route answers by asking for sign-in, which shows the backend is mounted.
  const res = await fetch(`${base}/api/backend/listAppointments`, { method: 'POST', body: '{}' })
  expect([res.status, await res.json()]).toEqual([401, { error: 'Sign in required' }])
  // Sharing routes (pullChanges, etc.) must also be mounted in dev, not 404.
  const syncRes = await fetch(`${base}/api/backend/pullChanges`, { method: 'POST', body: '{"since":0}' })
  expect([syncRes.status, await syncRes.json()]).toEqual([401, { error: 'Sign in required' }])
})
