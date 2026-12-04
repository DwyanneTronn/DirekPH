import { defineConfig } from '@playwright/test'

// End-to-end tests drive the real app (FastAPI + built frontend) in the installed Google Chrome.
// Run: npm run e2e   (starts the server if it isn't already running on :8000)
export default defineConfig({
  testDir: './e2e',
  timeout: 240_000,
  workers: 1,             // tests share one server and one creator's data, so run them in order
  reporter: [['list']],
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:8000',
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'cd .. && ./scripts/run.sh',
    url: 'http://localhost:8000/api/status',
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
