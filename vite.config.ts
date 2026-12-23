/// <reference types="vitest/config" />
import { existsSync, readFileSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { waitUntil } from '@vercel/functions'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { gmailImporter } from './agent/appointments.ts'
import { followUpSuggesterFromEnv } from './agent/followUps.ts'
import { createApp, sharedDb } from './backend/app.ts'
import { userCalendar } from './backend/calendar.ts'
import { entitlementsFrom, paywallDisabled } from './backend/entitlement.ts'
import { createFeedbackNotifier } from './backend/feedbackEmail.ts'
import { googlePlayClient, playConfigFromEnv } from './backend/play.ts'
import { sharedStore } from './backend/sharedStore.ts'
import { stripeClient, stripeConfigFromEnv } from './backend/stripe.ts'

const CONFIG_DIR = dirname(fileURLToPath(import.meta.url))
const GIT_ENTRY = '.git'
const REF_PREFIX = 'ref: '
const GITDIR_PREFIX = 'gitdir: '
const UNKNOWN_SHA = 'nogit'
const SHORT_SHA_LENGTH = 7
// ISO "YYYY-MM-DDTHH:MM": the build minute in UTC, so two uncommitted builds still differ.
const ISO_MINUTE_LENGTH = 16

const readTrimmed = (path: string) => readFileSync(path, 'utf8').trim()

/** The git directory and the shared one holding refs: `.git` may be a "gitdir:" file in a worktree, with a commondir. */
function gitDirs(): { gitDir: string; commonDir: string } {
  const entry = join(CONFIG_DIR, GIT_ENTRY)
  const gitDir = statSync(entry).isFile() ? resolve(CONFIG_DIR, readTrimmed(entry).slice(GITDIR_PREFIX.length)) : entry
  const commondir = join(gitDir, 'commondir')
  return { gitDir, commonDir: existsSync(commondir) ? resolve(gitDir, readTrimmed(commondir)) : gitDir }
}

/** Reads a ref's commit from the loose file or packed-refs, without starting a git process. */
function refCommit(commonDir: string, ref: string): string {
  const loose = join(commonDir, ref)
  if (existsSync(loose)) return readTrimmed(loose)
  const line = readFileSync(join(commonDir, 'packed-refs'), 'utf8').split('\n').find((l) => l.trim().endsWith(` ${ref}`))
  return line?.split(' ')[0] ?? ''
}

/** The git short SHA for the build label: Vercel's when deployed there, else the repository's, else a fallback. */
function shortSha(): string {
  const fromVercel = process.env.VERCEL_GIT_COMMIT_SHA
  if (fromVercel) return fromVercel.slice(0, SHORT_SHA_LENGTH)
  try {
    const { gitDir, commonDir } = gitDirs()
    const head = readTrimmed(join(gitDir, 'HEAD'))
    const commit = head.startsWith(REF_PREFIX) ? refCommit(commonDir, head.slice(REF_PREFIX.length)) : head
    return commit.slice(0, SHORT_SHA_LENGTH) || UNKNOWN_SHA
  } catch {
    return UNKNOWN_SHA
  }
}

const buildStamp = () => `${new Date().toISOString().slice(0, ISO_MINUTE_LENGTH).replace('T', ' ')} UTC`

/**
 * Dev middleware: turns a Node request into a Fetch Request (forwarding the given headers), calls `handle`, writes its
 * JSON reply. `keepHost` keeps the real host and port in the URL, for routes that name their own address (/api/mcp).
 */
function jsonHandler(
  fallbackUrl: string,
  headersFor: (req: IncomingMessage) => Record<string, string>,
  handle: (request: Request) => Promise<Response>,
  keepHost = false,
) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    const out = await handle(
      new Request(`http://${keepHost ? (req.headers.host ?? 'localhost') : 'localhost'}${req.url ?? fallbackUrl}`, {
        method: req.method,
        headers: headersFor(req),
        body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
      }),
    )
    res.statusCode = out.status
    res.setHeader('content-type', 'application/json')
    const challenge = out.headers.get('www-authenticate')
    if (challenge) res.setHeader('www-authenticate', challenge)
    res.end(await out.text())
  }
}

/** Local dev: serve /api/agent with the same function Vercel runs, so no second process is needed. */
function vercelApi(): Plugin {
  return {
    name: 'calendaby-vercel-api',
    configureServer(server) {
      // Server-side settings (MODEL_NAME, OPENROUTER_API_KEY) from .env.local, for the dev functions only; never bundled.
      Object.assign(process.env, loadEnv(server.config.mode, process.cwd(), ''))
      server.middlewares.use(
        '/api/backend',
        jsonHandler('/', (req) => ({ authorization: req.headers.authorization ?? '' }), async (request) => {
          const config = playConfigFromEnv()
          const play = config && googlePlayClient(config)
          const stripeConfig = stripeConfigFromEnv()
          const stripe = stripeConfig && stripeClient(stripeConfig)
          const entitlements = !paywallDisabled() && (play || stripe) ? entitlementsFrom(sharedStore) : undefined
          return createApp(sharedDb(), {
            importer: gmailImporter,
            suggester: followUpSuggesterFromEnv(),
            calendar: userCalendar,
            shared: sharedStore,
            notifyFeedback: createFeedbackNotifier({ env: process.env, fetch, defer: waitUntil }),
            entitlements,
            play,
            stripe,
          }).fetch(request)
        }),
      )
      server.middlewares.use(
        '/api/stripe/webhook',
        jsonHandler('', (req) => ({ 'content-type': 'application/json', 'stripe-signature': String(req.headers['stripe-signature'] ?? '') }), async (request) => {
          const { POST } = await server.ssrLoadModule('/api/stripe/webhook.ts')
          return POST(request)
        }),
      )
      server.middlewares.use(
        '/api/mcp',
        jsonHandler(
          '',
          (req) => ({
            'content-type': 'application/json',
            accept: req.headers.accept ?? '',
            authorization: req.headers.authorization ?? '',
            ...(req.headers['mcp-protocol-version'] ? { 'mcp-protocol-version': String(req.headers['mcp-protocol-version']) } : {}),
          }),
          async (request) => {
            const { POST, GET } = await server.ssrLoadModule('/api/mcp.ts')
            return request.method === 'POST' ? POST(request) : GET()
          },
          true,
        ),
      )
      server.middlewares.use('/.well-known/oauth-protected-resource', async (req, res) => {
        const { GET } = await server.ssrLoadModule('/api/oauth-protected-resource.ts')
        const out: Response = GET(new Request(`http://${req.headers.host ?? 'localhost'}${req.originalUrl ?? '/'}`))
        res.statusCode = out.status
        res.setHeader('content-type', 'application/json')
        res.end(await out.text())
      })
      server.middlewares.use(
        '/api/home',
        jsonHandler('', (req) => ({ 'content-type': 'application/json', authorization: req.headers.authorization ?? '' }), async (request) => {
          const { POST } = await server.ssrLoadModule('/api/home.ts')
          return POST(request)
        }),
      )
      server.middlewares.use(
        '/api/agent',
        jsonHandler('', (req) => ({ 'content-type': 'application/json', origin: req.headers.origin ?? '', authorization: req.headers.authorization ?? '' }), async (request) => {
          const { POST } = await server.ssrLoadModule('/api/agent.ts')
          return POST(request)
        }),
      )
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  // Build label on the Family card (src/buildInfo.ts); tests read the same config, so the values exist there too.
  define: {
    __BUILD_SHA__: JSON.stringify(shortSha()),
    __BUILD_DATE__: JSON.stringify(buildStamp()),
  },
  plugins: [
    react(),
    vercelApi(),
    VitePWA({
      // 'prompt' keeps a new version waiting; src/pwa.ts applies it when the app is in the background, never mid-entry.
      registerType: 'prompt',
      // main.tsx registers it, and only in the browser: the native shells bundle their own files.
      injectRegister: false,
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'logo-96.png'],
      // Precache the SQLite engine too, so the app opens offline.
      // The install screenshots are only shown by the browser's install dialog, so they stay out of the offline cache.
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,wasm}'],
        globIgnores: ['screenshots/**'],
        ignoreURLParametersMatching: [/^v$/],
        maximumFileSizeToCacheInBytes: 3_000_000,
      },
      manifest: {
        // Keeps the app's identity fixed even if start_url changes later.
        id: '/',
        name: 'Calendaby',
        short_name: 'Calendaby',
        description: 'Baby tracker that logs from one sentence and hands off between caregivers.',
        theme_color: '#16131a',
        background_color: '#16131a',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png?v=2', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png?v=2', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // web+calendaby:join/ABC-123 opens the app on the join box (src/domain/openLink.ts). %s is the whole link.
        protocol_handlers: [{ protocol: 'web+calendaby', url: '/?open=%s' }],
        // Made by `npm run screenshots`. Wide ones are for the desktop install dialog, narrow ones for phones.
        screenshots: [
          { src: 'screenshots/today-wide.png', sizes: '1280x720', type: 'image/png', form_factor: 'wide', label: 'Today: next nap, last feed and diaper' },
          { src: 'screenshots/timeline-wide.png', sizes: '1280x720', type: 'image/png', form_factor: 'wide', label: 'Timeline of the day' },
          { src: 'screenshots/today-narrow.png', sizes: '540x960', type: 'image/png', form_factor: 'narrow', label: 'Today: next nap, last feed and diaper' },
          { src: 'screenshots/timeline-narrow.png', sizes: '540x960', type: 'image/png', form_factor: 'narrow', label: 'Timeline of the day' },
        ],
      },
    }),
  ],
  // SQLite WASM loads its own .wasm file; pre-bundling breaks that.
  resolve: {
    alias: {
      '@calendaby': join(CONFIG_DIR, 'src'),
    },
  },
  optimizeDeps: {
    entries: ['index.html'],
    exclude: ['@sqlite.org/sqlite-wasm'],
  },
  server: {
    watch: {
      ignored: ['**/android/**', '**/ios/**', '**/_*/**', '**/tools/**'],
    },
  },
  worker: {
    format: 'es',
  },
  ssr: {
    external: true,
  },
  test: {
    environment: 'node',
    setupFiles: ['backend/test-setup.ts'],
    exclude: ['node_modules', 'dist', 'e2e', '_*', 'tools/**'],
  },
})
