import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/* D4 · тесты панели: компоненты рендерятся в happy-dom, JSX - через React-плагин.
   Без этого конфига vitest подхватывал vite.config.ts и шёл в node-окружение,
   где падали хуки-тесты D5 (document is not defined). */
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
  },
});
