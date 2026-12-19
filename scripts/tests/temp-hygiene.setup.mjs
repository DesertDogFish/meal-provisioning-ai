// k5921: setup-файл vitest.scripts.config.ts — учёт временных каталогов тестов scripts/.
// setupFiles исполняется в воркере до импорта каждого тестового файла, поэтому
// перехват mkdtemp видит и именованные импорты (import { mkdtempSync } from 'node:fs').
// afterAll убирает каталоги файла сразу; exit/SIGINT/SIGTERM — страховка на падении/обрыве.
import { afterAll } from 'vitest';

import { cleanupAll, installTempTracking } from '../../dsh-orchestrator/testlib/temp.mjs';

installTempTracking();

afterAll(() => {
  cleanupAll();
});
