/**
 * process-14.12: настройки процесса читаются из проекта через lib/config.
 *
 * Приоритет: .dsh-orchestrator.json > scripts/process-config.json (legacy на время
 * перехода) > tmp/*.json (старый legacy) > дефолты пакета. API прежний - строки секций
 * с подписью источника: guard, brief, dispatch и process-settings не знают, откуда
 * пришло значение, и не читают файлы сами.
 */
import { readSessionFile, sessionFileLabel } from './session-files.mjs';
import {
  DEFAULT_CONFIG, LEGACY_CONFIG_FILE, loadProjectConfig, sectionDeclared, sectionSource,
} from './config/index.mjs';

export const PROCESS_CONFIG_FILE = LEGACY_CONFIG_FILE;
export const LEGACY_POOL_FILE = 'tmp/coder-pool.json';
export const LEGACY_WORKER_SETTINGS_FILE = 'tmp/worker-settings.json';

/** Объявленная конфигурация (проект поверх legacy), без дефолтов пакета: {} - ничего не задано. */
export function loadProcessConfig() {
  return loadProjectConfig().declared;
}

/** Секция проекта с дефолтами пакета текстом (как её ждут parsePool/JSON.parse) или null. */
function section(name) {
  const loaded = loadProjectConfig();
  if (!sectionDeclared(name, loaded)) return null;
  return { text: JSON.stringify(loaded.config[name]), source: sectionSource(name, loaded) };
}

/** Ветка цикла: pool.branch из конфига проекта (k4373), дефолт пакета. */
export function poolBranch(config = loadProcessConfig()) {
  const branch = config?.pool?.branch;
  return typeof branch === 'string' && branch.trim() ? branch.trim() : DEFAULT_CONFIG.pool.branch;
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
