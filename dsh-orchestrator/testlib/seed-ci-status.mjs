// Тестовая заводка статуса CI в store: рантайм читает статус из БД, а не из tmp-файла (k5843).
// Это тестовый мост, а не рантайм-фолбэк: продовый статус пишет scripts/ci-status.mjs.
import fs from 'node:fs';
import path from 'node:path';

import { openStore } from '../lib/store/index.mjs';

/** Ветка, которую прочитает рантайм: process-config.json, затем legacy tmp/coder-pool.json, иначе main. */
function branchOf(dir) {
  for (const parts of [['scripts', 'process-config.json'], ['tmp', 'coder-pool.json']]) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(dir, ...parts), 'utf8'));
      const branch = String(data?.pool?.branch ?? data?.branch ?? '').trim();
      if (branch) return branch;
    } catch { /* файла нет - пробуем следующий источник */ }
  }
  return 'main';
}

/** .dsh/ в git-exclude: рантайм-store не должен делать дерево теста грязным. */
function ignoreRuntime(dir) {
  try {
    const file = path.join(dir, '.git', 'info', 'exclude');
    if (!/^\.dsh\/$/m.test(fs.readFileSync(file, 'utf8'))) fs.appendFileSync(file, '\n.dsh/\n');
  } catch { /* не git-проект - нечего исключать */ }
}

/**
 * Записать статус CI в store проекта теста. Ветка по умолчанию - та, которую видит рантайм;
 * status.branch перебивает её, если тест проверяет другую ветку.
 */
export function seedCiStatus({ dir, status = {}, branch = branchOf(dir) }) {
  ignoreRuntime(dir);
  const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
  try {
    return store.ciStatus.save({ branch, ...status });
  } finally {
    store.close();
  }
}
