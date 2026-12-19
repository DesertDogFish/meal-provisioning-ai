/**
 * k5877: настройки процесса читаются из store - единственного источника.
 *
 * Рантайм (.dsh/orchestrator.db) отдаёт секции pool/workers/gates/liteWork/agents/
 * ownerApprovals; scripts/process-config.json - только формат импорта/экспорта
 * (lib/config/cli.mjs import|export). API прежний - строки секций с подписью источника:
 * guard, brief, dispatch и process-settings не знают, откуда пришло значение, и не
 * читают файлы сами.
 */
import {
  DEFAULT_CONFIG, PROCESS_CONFIG_FILE, loadProjectConfig, sectionDeclared, sectionSource,
} from './config/index.mjs';
import { readSessionFile, sessionFileLabel } from './session-files.mjs';

export { PROCESS_CONFIG_FILE };
export const LEGACY_POOL_FILE = 'tmp/coder-pool.json';
export const LEGACY_WORKER_SETTINGS_FILE = 'tmp/worker-settings.json';

/** Объявленная конфигурация (store), без дефолтов пакета: {} - ничего не задано. */
export function loadProcessConfig({ root } = {}) {
  return loadProjectConfig({ root }).declared;
}

/** Секция из store с дефолтами пакета текстом (как её ждут parsePool/JSON.parse) или null. */
function section(name, root) {
  const loaded = loadProjectConfig({ root });
  if (!sectionDeclared(name, loaded)) return null;
  return { text: JSON.stringify(loaded.config[name]), source: sectionSource(name, loaded) };
}

/** Ветка цикла: pool.branch из store (k4373), дефолт пакета. */
export function poolBranch(config = loadProcessConfig()) {
  const branch = config?.pool?.branch;
  return typeof branch === 'string' && branch.trim() ? branch.trim() : DEFAULT_CONFIG.pool.branch;
}

/** Текст пула (как для parsePool) + подпись источника; tmp - только старый фолбэк. */
export function poolConfig({ root } = {}) {
  const fromStore = section('pool', root);
  if (fromStore) return fromStore;
  const legacy = readSessionFile(LEGACY_POOL_FILE);
  if (legacy != null) return { text: legacy, source: `${sessionFileLabel(LEGACY_POOL_FILE)} (legacy tmp)` };
  return { text: null, source: 'store → pool (не задан)' };
}

/** Текст настроек воркеров (reviewWipLimit/reviewFirst/processWipLimit) + подпись источника. */
export function workerSettingsConfig({ root } = {}) {
  const fromStore = section('workers', root);
  if (fromStore) return fromStore;
  const legacy = readSessionFile(LEGACY_WORKER_SETTINGS_FILE);
  if (legacy != null) return { text: legacy, source: `${sessionFileLabel(LEGACY_WORKER_SETTINGS_FILE)} (legacy tmp)` };
  return { text: null, source: 'store → workers (не задан)' };
}

/** Текст настроек ворот процесса (gates: unpushedMainMinutes) + подпись источника. */
export function gateConfig({ root } = {}) {
  return section('gates', root) ?? { text: null, source: 'store → gates (не задан)' };
}
