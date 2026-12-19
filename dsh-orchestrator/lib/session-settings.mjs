/**
 * process-14.12: настройки процесса — в отслеживаемом scripts/process-config.json.
 *
 * Раньше пул и лимиты воркеров жили в tmp/ (gitignored): CI и worktree их не видели,
 * подставлялись дефолты (пул 2, processWipLimit 1) → ложные красные в CI и расхождение
 * между оркестратором и кодерами. Теперь единственный источник — process-config.json
 * (pool + workers), а legacy tmp/coder-pool.json и tmp/worker-settings.json читаются
 * только как фолбэк для существующих фикстур/старых деревьев.
 */
import fs from 'node:fs';

import { readSessionFile, sessionFileLabel } from './session-files.mjs';

export const PROCESS_CONFIG_FILE = 'scripts/process-config.json';
export const LEGACY_POOL_FILE = 'tmp/coder-pool.json';
export const LEGACY_WORKER_SETTINGS_FILE = 'tmp/worker-settings.json';

/** Содержимое process-config.json или {} (нет файла/битый — не падаем). */
export function loadProcessConfig() {
  try {
    const j = JSON.parse(fs.readFileSync(PROCESS_CONFIG_FILE, 'utf8'));
    return j && typeof j === 'object' ? j : {};
  } catch {
    return {};
  }
}

function section(name) {
  const cfg = loadProcessConfig();
  if (cfg[name] && typeof cfg[name] === 'object') {
    return { text: JSON.stringify(cfg[name]), source: `${PROCESS_CONFIG_FILE} → ${name}` };
  }
  return null;
}

/** Ветка цикла: pool.branch из process-config.json (k4373), дефолт main. */
export function poolBranch(config = loadProcessConfig()) {
  const branch = config?.pool?.branch;
  return typeof branch === 'string' && branch.trim() ? branch.trim() : 'main';
}

/** Текст пула (как для parsePool) + подпись источника. */
export function poolConfig() {
  const fromConfig = section('pool');
  if (fromConfig) return fromConfig;
  const legacy = readSessionFile(LEGACY_POOL_FILE);
  if (legacy != null) return { text: legacy, source: `${sessionFileLabel(LEGACY_POOL_FILE)} (legacy tmp)` };
  return { text: null, source: `${PROCESS_CONFIG_FILE} → pool (не задан)` };
}

/** Текст настроек воркеров (reviewWipLimit/reviewFirst/processWipLimit) + подпись источника. */
export function workerSettingsConfig() {
  const fromConfig = section('workers');
  if (fromConfig) return fromConfig;
  const legacy = readSessionFile(LEGACY_WORKER_SETTINGS_FILE);
  if (legacy != null) return { text: legacy, source: `${sessionFileLabel(LEGACY_WORKER_SETTINGS_FILE)} (legacy tmp)` };
  return { text: null, source: `${PROCESS_CONFIG_FILE} → workers (не задан)` };
}

/** Текст настроек ворот процесса (gates: unpushedMainMinutes) + подпись источника. */
export function gateConfig() {
  const fromConfig = section('gates');
  if (fromConfig) return fromConfig;
  return { text: null, source: `${PROCESS_CONFIG_FILE} → gates (не задан)` };
}
