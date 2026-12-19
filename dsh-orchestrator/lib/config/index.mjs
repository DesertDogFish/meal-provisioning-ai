/**
 * Конфигурация режима из проекта: один читатель для бандла и проектных скриптов.
 *
 * Приоритет (сильнее - выше): .dsh-orchestrator.json > scripts/process-config.json > дефолты пакета.
 * Старый файл живёт до полного перехода: проектный конфиг выигрывает по каждому ключу, поэтому
 * удалять process-config.json можно только после проверки нового файла. Отсутствие файла - норма,
 * битый JSON не роняет режим: секция остаётся дефолтной, а причина попадает в problems.
 */
import fs from 'node:fs';
import path from 'node:path';

import { CONFIG_SCHEMA, DEFAULT_CONFIG } from './defaults.mjs';

export * from './defaults.mjs';

/** Проектный конфиг: отслеживаемый файл в корне проекта (переопределяет дефолты пакета). */
export const PROJECT_CONFIG_FILE = '.dsh-orchestrator.json';
/** Legacy-конфиг на время перехода: читается, но проектный файл сильнее. */
export const LEGACY_CONFIG_FILE = 'scripts/process-config.json';

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Глубокий merge слоёв: объекты сливаются по ключам, массивы и скаляры заменяются целиком. */
export function mergeConfig(...layers) {
  const merged = {};
  for (const layer of layers) {
    if (!isPlainObject(layer)) continue;
    for (const [key, value] of Object.entries(layer)) {
      merged[key] = isPlainObject(value) && isPlainObject(merged[key])
        ? mergeConfig(merged[key], value)
        : value;
    }
  }
  return merged;
}

/** JSON-файл конфига: { file, value, missing, problem }; нет файла - норма, битый JSON - problem. */
export function readConfigFile(file, { root = process.cwd() } = {}) {
  const full = path.isAbsolute(file) ? file : path.resolve(root, file);
  let text;
  try {
    text = fs.readFileSync(full, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return { file: full, value: null, missing: true, problem: null };
    return { file: full, value: null, missing: false, problem: { level: 'error', path: file, message: 'не прочитан: ' + error.message } };
  }
  try {
    return { file: full, value: JSON.parse(text), missing: false, problem: null };
  } catch (error) {
    return { file: full, value: null, missing: false, problem: { level: 'error', path: file, message: 'битый JSON (' + error.message + ')' } };
  }
}

/** Проверка значения по схеме: [{ level: 'error', path: '<секция>.<ключ>', message }]. */
export function validateConfig(value) {
  if (value === null || value === undefined) return [];
  if (!isPlainObject(value)) return [{ level: 'error', path: '', message: 'ожидается JSON-объект' }];
  const problems = [];
  for (const [section, checks] of Object.entries(CONFIG_SCHEMA)) {
    const data = value[section];
    if (data === undefined) continue;
    if (!isPlainObject(data)) {
      problems.push({ level: 'error', path: section, message: 'ожидается объект' });
      continue;
    }
    for (const [key, check] of Object.entries(checks)) {
      if (data[key] === undefined) continue;
      const verdict = check(data[key]);
      if (verdict !== true) problems.push({ level: 'error', path: section + '.' + key, message: String(verdict) });
    }
  }
  return problems;
}

/** Проблемы файла с именем файла в пути: два источника в одном списке различимы. */
const fileProblems = (file, value) => validateConfig(value)
  .map((problem) => ({ ...problem, path: file + (problem.path ? ':' + problem.path : '') }));

/**
 * Разрешённая конфигурация: config - дефолты пакета под объявленным, declared - только
 * написанное файлами (без дефолтов): старые читатели так отличают «не задано» от «задано».
 */
export function loadProjectConfig({ root = process.cwd() } = {}) {
  const project = readConfigFile(PROJECT_CONFIG_FILE, { root });
  const legacy = readConfigFile(LEGACY_CONFIG_FILE, { root });
  const problems = [project.problem, legacy.problem,
    ...fileProblems(LEGACY_CONFIG_FILE, legacy.value),
    ...fileProblems(PROJECT_CONFIG_FILE, project.value),
  ].filter(Boolean);
  const declared = mergeConfig(legacy.value, project.value);
  return {
    config: mergeConfig(DEFAULT_CONFIG, declared),
    declared,
    project: isPlainObject(project.value) ? project.value : {},
    legacy: isPlainObject(legacy.value) ? legacy.value : {},
    problems,
  };
}

/** Источник секции: файл, который её объявил, иначе дефолты пакета. */
export function sectionSource(name, loaded = loadProjectConfig()) {
  if (isPlainObject(loaded.project[name])) return PROJECT_CONFIG_FILE + ' → ' + name;
  if (isPlainObject(loaded.legacy[name])) return LEGACY_CONFIG_FILE + ' → ' + name;
  return 'дефолты пакета (lib/config/defaults.mjs) → ' + name;
}

/** Объявлена ли секция хоть одним файлом (дефолт не считается объявлением). */
export function sectionDeclared(name, loaded = loadProjectConfig()) {
  return isPlainObject(loaded.project[name]) || isPlainObject(loaded.legacy[name]);
}

/** Листовых ключей в конфиге - для отчёта импорта. */
const countKeys = (value) => (isPlainObject(value)
  ? Object.values(value).reduce((sum, item) => sum + countKeys(item), 0)
  : 1);

/** Одноразовый импорт legacy -> .dsh-orchestrator.json без потерь; отказ без источника, схемы или force. */
export function initProjectConfig({ root = process.cwd(), from = LEGACY_CONFIG_FILE, force = false, dryRun = false } = {}) {
  const source = readConfigFile(from, { root });
  if (source.value === null) {
    return { ok: false, message: 'нет источника: ' + from + (source.problem ? ' (' + source.problem.message + ')' : '') };
  }
  const problems = validateConfig(source.value).filter((problem) => problem.level === 'error');
  if (problems.length) {
    return { ok: false, message: 'источник не прошёл схему: ' + problems.map((p) => (p.path || 'config') + ': ' + p.message).join('; '), problems };
  }
  const file = path.resolve(root, PROJECT_CONFIG_FILE);
  if (fs.existsSync(file) && !force) {
    return { ok: false, message: PROJECT_CONFIG_FILE + ' уже существует - перезапись только с --force' };
  }
  if (!dryRun) fs.writeFileSync(file, JSON.stringify(source.value, null, 2) + '\n', 'utf8');
  return { ok: true, file, from, keys: countKeys(source.value), dryRun };
}
