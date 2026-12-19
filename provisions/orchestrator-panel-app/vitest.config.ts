import Module from 'node:module';
import path from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/* k4913: @testing-library/react лежит в корневом node_modules и требует
   react/react-dom нативным require - мимо resolve.alias/dedupe. Сводим все
   загрузки React к копии панели: этот же файл подключён setup-файлом, поэтому
   патч выполняется и в воркере тестов (прогон запускается из каталога панели). */
const requireFromPanel = Module.createRequire(path.join(process.cwd(), 'package.json'));
type ResolveFilename = (request: string, parent: unknown, isMain: boolean, options?: unknown) => string;
const moduleInternals = Module as unknown as { _resolveFilename: ResolveFilename };
const originalResolveFilename = moduleInternals._resolveFilename;
moduleInternals._resolveFilename = function (request, parent, isMain, options) {
  if (/^react(?:-dom)?(?:\/|$)/.test(request)) {
    try {
      return requireFromPanel.resolve(request);
    } catch {
      /* оставляем штатное разрешение, если локальной копии нет */
    }
  }
  return originalResolveFilename.call(this, request, parent, isMain, options);
};

export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom'],
  },
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    setupFiles: ['./vitest.config.ts'],
  },
});
