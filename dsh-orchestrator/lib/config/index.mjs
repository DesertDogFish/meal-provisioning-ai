/**
 * Конфигурация режима из store: единственный читатель настроек процесса (k5877).
 *
 * Канон - таблица settings в .dsh/orchestrator.db (реестр lib/store/settings.mjs).
 * scripts/process-config.json и .dsh-orchestrator.json - только форматы импорта/экспорта:
 * рантайм их не читает. Импорт идемпотентен (пишутся лишь изменённые ключи), экспорт -
 * снимок store. Отсутствие БД - норма: работают дефолты пакета.
 */
import fs from 'node:fs';
import path from 'node:path';

import { currentProjectRoot } from '../project-root.mjs';
import { readSettingsSnapshot, runtimeDbPath, stableStringify } from '../store/db.mjs';
import { openStore } from '../store/index.mjs';
import { PROCESS_SETTING_KEYS } from '../store/settings.mjs';
import { CONFIG_SCHEMA, DEFAULT_CONFIG } from './defaults.mjs';

export * from './defaults.mjs';

/** Формат импорта/экспорта процесса: рантайм файл не читает (k5877). */
export const PROCESS_CONFIG_FILE = 'scripts/process-config.json';
/** Прежний проектный файл: тот же импорт/экспорт, отдельного рантайм-пути больше нет. */
export const PROJECT_CONFIG_FILE = '.dsh-orchestrator.json';
/** Алиас имени формата: старые вызовы знали файл как legacy. */
export const LEGACY_CONFIG_FILE = PROCESS_CONFIG_FILE;

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Секции конфига, которые живут в settings store: процесс плюс пути журналов итерации. */
const CONFIG_SECTIONS = new Set(['pool', 'workers', 'gates', 'liteWork', 'agents', 'autoIteration', 'ownerApprovals', 'journals', 'product']);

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

/** Путь БД проекта: явный файл важнее корня; в worktree - store главного checkout. */
function storeFileOf({ root = currentProjectRoot(), storeFile = '' } = {}) {
  return runtimeDbPath({ root, file: storeFile });
}

/** Значение по пути 'a.b.c' или undefined. */
function valueAt(object, key) {
  let node = object;
  for (const part of key.split('.')) {
    if (node === null || typeof node !== 'object') return undefined;
    node = node[part];
  }
  return node;
}

/** Плоская настройка store -> вложенный объект конфига ('workers.reviewWipLimit' -> workers.reviewWipLimit). */
function nestSetting(target, key, value) {
  const parts = key.split('.');
  let node = target;
  for (let index = 0; index < parts.length - 1; index += 1) {
    if (!isPlainObject(node[parts[index]])) node[parts[index]] = {};
    node = node[parts[index]];
  }
  node[parts[parts.length - 1]] = value;
}

/**
 * Снимок settings -> объявленный конфиг: секции процесса и пути журналов итерации.
 * review.wipLimit - прежний ключ лимита Review, канон файла - workers.reviewWipLimit:
 * старый ключ читается как алиас, пока его не заменит новый.
 */
export function configFromSettings(snapshot = {}) {
  const declared = {};
  for (const [key, value] of Object.entries(snapshot)) {
    if (!CONFIG_SECTIONS.has(key.split('.')[0])) continue;
    nestSetting(declared, key, value);
  }
  if (declared.workers?.reviewWipLimit === undefined && typeof snapshot['review.wipLimit'] === 'number') {
    declared.workers = { ...(declared.workers ?? {}), reviewWipLimit: snapshot['review.wipLimit'] };
  }
  return declared;
}

/** Объект конфига процесса -> плоские настройки store: только переносимые PROCESS_SETTING_KEYS. */
export function settingsFromConfig(config = {}) {
  const settings = {};
  for (const key of PROCESS_SETTING_KEYS) {
    const value = valueAt(config, key);
    if (value !== undefined) settings[key] = value;
  }
  return settings;
}

/** Плоские настройки -> вложенный объект конфига ('workers.reviewWipLimit' -> workers.reviewWipLimit). */
function nestFlatSettings(flat) {
  const config = {};
  for (const [key, value] of Object.entries(flat)) nestSetting(config, key, value);
  return config;
}

/**
 * Объявленный конфиг процесса из снимка store (k5916): только PROCESS_SETTING_KEYS,
 * без путей журналов и чужих store-ключей. Один владелец проекции для show/export/import.
 */
export function processConfigFromSnapshot(snapshot = {}) {
  return nestFlatSettings(settingsFromConfig(configFromSettings(snapshot ?? {})));
}

/**
 * Плоские процессные ключи из снимка store с действующим значением и источником:
 * [{ key, value, source: 'store' | 'defaults' }]. Ключи без значения и без дефолта опускаются.
 */
export function processKeysWithSources(snapshot = {}) {
  const storeFlat = settingsFromConfig(configFromSettings(snapshot ?? {}));
  const effective = mergeConfig(DEFAULT_CONFIG, nestFlatSettings(storeFlat));
  const keys = [];
  for (const key of PROCESS_SETTING_KEYS) {
    const value = valueAt(effective, key);
    if (value === undefined) continue;
    keys.push({ key, value, source: Object.hasOwn(storeFlat, key) ? 'store' : 'defaults' });
  }
  return keys;
}

/** Источник секций процесса: 'store', если хоть один её процессный ключ записан в store, иначе 'defaults'. */
export function processSectionSources(snapshot = {}) {
  const storeFlat = settingsFromConfig(configFromSettings(snapshot ?? {}));
  const sections = [...new Set(PROCESS_SETTING_KEYS.map((key) => key.split('.')[0]))];
  return Object.fromEntries(sections.map((name) => [
    name, Object.keys(storeFlat).some((key) => key.startsWith(name + '.')) ? 'store' : 'defaults',
  ]));
}

/**
 * План импорта по уже разобранному значению файла и снимку store: проверка схемы,
 * классификация ключей на applied [{key, old, new}] и unchanged [key]. Общий для CLI и инструмента.
 */
export function planProjectConfigImport(value, snapshot = {}) {
  const problems = validateConfig(value).filter((problem) => problem.level === 'error');
  if (problems.length) {
    return {
      ok: false,
      message: 'источник не прошёл схему: ' + problems.map((p) => (p.path || 'config') + ': ' + p.message).join('; '),
      problems,
    };
  }
  const wanted = settingsFromConfig(value ?? {});
  const applied = [];
  const unchanged = [];
  for (const [key, next] of Object.entries(wanted)) {
    if (Object.hasOwn(snapshot, key) && stableStringify(snapshot[key]) === stableStringify(next)) unchanged.push(key);
    else applied.push({ key, old: snapshot[key] ?? null, new: next });
  }
  return { ok: true, wanted, applied, unchanged };
}

/**
 * Разрешённая конфигурация из store: config - дефолты пакета под объявленным,
 * declared - только записанное в store (без дефолтов): старые читатели так отличают
 * «не задано» от «задано». store=false - БД ещё нет, работают дефолты.
 */
export function loadProjectConfig({ root = currentProjectRoot(), storeFile = '' } = {}) {
  const file = storeFileOf({ root, storeFile });
  const snapshot = readSettingsSnapshot({ file });
  const declared = configFromSettings(snapshot ?? {});
  const problems = validateConfig(declared).map((problem) => ({
    ...problem,
    path: 'store' + (problem.path ? ':' + problem.path : ''),
  }));
  return {
    config: mergeConfig(DEFAULT_CONFIG, declared),
    declared,
    problems,
    store: snapshot !== null,
    storeFile: file,
  };
}

/** Источник секции: store, если секция записана там, иначе дефолты пакета. */
export function sectionSource(name, loaded = loadProjectConfig()) {
  return isPlainObject(loaded.declared[name])
    ? 'store → ' + name
    : 'дефолты пакета (lib/config/defaults.mjs) → ' + name;
}

/** Объявлена ли секция в store (дефолт не считается объявлением). */
export function sectionDeclared(name, loaded = loadProjectConfig()) {
  return isPlainObject(loaded.declared[name]);
}

/**
 * Импорт файла процесса в store: файл - источник импорта, не рантайм (k5877).
 * Сначала весь файл проверяется схемой (ничего не пишется при ошибке), затем ключи
 * PROCESS_SETTING_KEYS сравниваются с БД и одной транзакцией пишутся только изменившиеся.
 * Идемпотентен: повтор ничего не пишет. dryRun=true (по умолчанию false) только строит план.
 * Возврат: applied [{key, old, new}], unchanged [key], file - куда писали.
 */
export function importProjectConfig({ root = currentProjectRoot(), storeFile = '', from = PROCESS_CONFIG_FILE, dryRun = false } = {}) {
  const source = readConfigFile(from, { root });
  if (source.value === null) {
    return { ok: false, message: 'нет источника: ' + from + (source.problem ? ' (' + source.problem.message + ')' : '') };
  }
  const file = storeFileOf({ root, storeFile });
  // План строится по снимку: dry-run не создаёт БД и ничего не открывает на запись.
  const snapshot = readSettingsSnapshot({ file }) ?? {};
  const planned = planProjectConfigImport(source.value, snapshot);
  if (!planned.ok) return { ok: false, message: planned.message, problems: planned.problems };
  const { wanted, applied, unchanged } = planned;
  const plan = { ok: true, file, from: source.file, dryRun, keys: Object.keys(wanted).length, applied, unchanged };
  if (dryRun || !applied.length) return plan;
  let store;
  try {
    store = openStore({ file });
  } catch (error) {
    return { ok: false, message: 'store не открылся: ' + (error?.message ?? error), file };
  }
  try {
    store.transaction(() => {
      for (const change of applied) store.settings.set(change.key, change.new);
    });
    return plan;
  } finally {
    store.close();
  }
}

/**
 * Экспорт настроек процесса из store в файл (или только в значение, to='').
 * dryRun=true ничего не пишет; to - путь файла, по умолчанию только возврат объекта.
 * Экспортируется ровно то, что знает PROCESS_SETTING_KEYS: метаданные файла (заметки,
 * approvedBy) настройками не являются и в store не живут.
 */
export function exportProjectConfig({ root = currentProjectRoot(), storeFile = '', to = '', dryRun = false } = {}) {
  const file = storeFileOf({ root, storeFile });
  const snapshot = readSettingsSnapshot({ file });
  if (snapshot === null) return { ok: false, message: 'store не найден: ' + file, file };
  const config = processConfigFromSnapshot(snapshot);
  const target = to ? path.resolve(root, to) : '';
  if (target && !dryRun) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, JSON.stringify(config, null, 2) + '\n', 'utf8');
  }
  return {
    ok: true, file, target: target || null, dryRun, config, keys: Object.keys(settingsFromConfig(config)).length,
  };
}
