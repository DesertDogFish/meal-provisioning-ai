import { defineConfig } from 'vitest/config';

// Отдельный проект для тестов процессных скриптов (scripts/*.test.mjs и scripts/lib/**/*.test.mjs).
// Почему отдельно, а не в основном vitest.config.ts: основной конфиг — с happy-dom, react-плагином
// и порогами покрытия по src/. Скрипты — чистый Node, им нужен node-окружение и никакого покрытия
// (иначе пороги основного проекта начнут считать и их).
//
//   npx vitest run --config vitest.scripts.config.ts
export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    // k5921: учёт временных каталогов тестов — mkdtemp уходит в project-local tmp/test-tmp
    // и удаляется afterAll/exit (иначе 3870+ папок копились в %TEMP%).
    setupFiles: ['./scripts/tests/temp-hygiene.setup.mjs'],
    // Страховка: если прогон изменит реальную доску, весь прогон упадёт (см. файл).
    globalSetup: ['./scripts/tests/board-safety.setup.mjs', './scripts/tests/fixture-cleanup.setup.mjs'],
    // Только тесты процессных скриптов: сами скрипты и их lib-модули (scripts/lib/**).
    // scripts/parity/lib/*.test.mjs — отдельная подсистема со своими зависимостями;
    // включать её сюда нельзя (падала и красила весь прогон).
    include: ['scripts/*.test.mjs', 'scripts/lib/**/*.test.mjs', 'scripts/rules/**/*.test.mjs'],
    exclude: ['node_modules/**', 'tmp/**', 'scripts/parity/**'],
    testTimeout: 20000,
  },
});
