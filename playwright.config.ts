import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  // A cold dev server can take more than the default 5 s to open the app, which shows "Opening…" until its database is ready.
  timeout: 60_000,
  expect: { timeout: 20_000 },
  use: { baseURL: 'http://localhost:5173', channel: 'chrome', viewport: { width: 400, height: 800 } },
  // The specs expect the app signed out. Empty Clerk keys win over the .env files, for the page and the local API; a server already on the port keeps its own.
  webServer: { command: 'npx vite --host', url: 'http://localhost:5173', reuseExistingServer: true, env: { VITE_CLERK_PUBLISHABLE_KEY: '', CLERK_SECRET_KEY: '' } },
})
