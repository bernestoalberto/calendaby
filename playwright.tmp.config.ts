import { defineConfig } from '@playwright/test'
import base from './playwright.config'

// A throwaway signed-out server on its own port, so a dev server already running is left alone.
export default defineConfig({
  ...base,
  timeout: 120000,
  expect: { timeout: 30000 },
  use: { ...base.use, baseURL: 'http://localhost:5199' },
  webServer: { command: 'npx vite --host --port 5199 --strictPort', url: 'http://localhost:5199', reuseExistingServer: false, env: { VITE_CLERK_PUBLISHABLE_KEY: '' } },
})
