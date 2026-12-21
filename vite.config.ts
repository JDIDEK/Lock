import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { webBridge } from './dev/web-bridge.ts';

// Tauri attend un port fixe et gère lui-même l'écran d'erreur.
export default defineConfig(({ mode }) => ({
  // `--mode web` : l'application dans un navigateur, sans Tauri (docs/13).
  plugins: [react(), tailwindcss(), ...(mode === 'web' ? [webBridge()] : [])],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  build: {
    // WebView2 (Windows) est un Chromium à jour.
    target: 'chrome120',
    sourcemap: false,
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
}));
