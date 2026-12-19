import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Макет-эталон дизайна панели (k5885): витрина экранов с mock-транспортом для сверки вида.
 * Живой код панели DSH живёт в dsh-orchestrator/client-src/ и собирается в
 * dsh-orchestrator/client.js командой `npm run build:client` в dsh-orchestrator/.
 * Своей сборки client.js у макета нет.
 */
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: false,
  },
});
