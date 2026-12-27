import { defineConfig, devices } from '@playwright/test'

const origin = 'http://127.0.0.1:18081'

export default defineConfig({
  testDir: './e2e',
  use: { ...devices['Desktop Chrome'], baseURL: origin, trace: 'retain-on-failure' },
  webServer: {
    command: 'java -jar target/precision-portfolio-1.0.0.jar --server.address=127.0.0.1 --server.port=18081',
    cwd: '..',
    url: origin + '/actuator/health',
    timeout: 60_000,
  },
})
