import { defineConfig } from 'vitest/config';
import { appHuelle, vorhanden } from './src/app/build.ts';
import { eineFassung } from './src/game/fassung-dateien.ts';

export default defineConfig(({ mode }) => ({
  base: './',
  // A build contains one edition: `mix`, or `pur` without any 'plus' folder (docs/VARIANTEN.md).
  plugins: [eineFassung(mode === 'pur' ? { nur: 'pur' } : {}), appHuelle({ ohnePlus: mode === 'pur' }), vorhanden({ ohnePlus: mode === 'pur' })],
  build: {
    target: 'esnext', chunkSizeWarningLimit: 6000,
    // The libraries in files of their own: 5 MB that a new version of the game then does not have to transfer again.
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'rapier', test: /node_modules[\\/]@dimforge/ }, { name: 'three', test: /node_modules[\\/]three[\\/]build/ }] } } },
  },
  server: {
    port: 5173, strictPort: false,
    // Without the optional package fsevents Vite polls every file ten times a second, and `watch: null` is ignored. The
    // Blender environment alone has 10,000 files; large models then took 14 s instead of 0.1 s. public/ has to stay in.
    watch: { ignored: ['**/pipeline/**', '**/.shots/**', '**/docs/**', '**/dist*/**'] },
  },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000, maxWorkers: 4 },
}));
