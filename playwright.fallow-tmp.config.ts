import { defineConfig } from '@playwright/test'
import base from './playwright.config'

// Temporary, for the fallow clean-up: its own port so other running servers are left alone.
export default defineConfig({
  ...base,
  timeout: 240000,
  expect: { timeout: 30000 },
  use: { ...base.use, baseURL: 'http://localhost:5198' },
  webServer: { command: 'npx vite --host --port 5198 --strictPort', url: 'http://localhost:5198', reuseExistingServer: false, env: { VITE_CLERK_PUBLISHABLE_KEY: '' } },
})
