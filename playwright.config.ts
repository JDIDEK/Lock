// Bout en bout : le build de production dans Chromium, avec le pont de dev/web-bridge.ts
// à la place de Tauri. `pnpm build` d'abord, puis `pnpm e2e`.
import { defineConfig } from '@playwright/test';

const PORT = 4180;

export default defineConfig({
  testDir: 'e2e',
  outputDir: '.dev-data/e2e',
  fullyParallel: true,
  timeout: 20_000,
  // Images de référence propres à une machine : vérifiées en local, pas dans la CI.
  ...(process.env.CI ? { grepInvert: /@visuel/ } : {}),
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.002, animations: 'disabled' } },
  snapshotPathTemplate: '{testDir}/reference/{arg}{ext}',
  use: {
    actionTimeout: 5_000,
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1440, height: 900 },
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    reducedMotion: 'reduce',
  },
  webServer: {
    command: `pnpm exec vite preview --mode web --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: !process.env.CI,
  },
});
