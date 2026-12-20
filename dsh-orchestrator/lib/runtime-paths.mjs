/**
 * k5977: пути рантайма бандла - свои модули вместо CLI-обёрток продукта.
 *
 * Рантайм не знает раскладку продукта: процессные команды запускают модули бандла
 * (lib/...), а продуктовые скрипты и файлы данных - только по явной настройке
 * product.scriptsDir (productScript, productFile, productRel).
 * Пустая строка в настройке означает изоляцию: продуктовый файл не читается и не запускается.
 * Раскладку пакета знает только этот модуль: остальные зовут bundleModule/bundleArgs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_CONFIG, loadProjectConfig } from './config/index.mjs';
import { currentProjectRoot } from './project-root.mjs';

/** Корень пакета бандла (каталог dsh-orchestrator). */
export const BUNDLE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** CLI бандла - точка входа git-хуков и команд процесса. */
export const BUNDLE_CLI = path.join(BUNDLE_ROOT, 'bin', 'cli.mjs');

/** Абсолютный путь модуля бандла: 'cli/kanban' -> <bundle>/lib/cli/kanban.mjs. */
export function bundleModule(rel) {
  const clean = String(rel).replace(/\\/g, '/').replace(/^lib\//, '').replace(/\.mjs$/, '');
  return path.join(BUNDLE_ROOT, 'lib', ...clean.split('/')) + '.mjs';
}

/** Аргументы запуска модуля бандла через node: [<модуль>, ...args]. */
export function bundleArgs(rel, args = []) {
  return [bundleModule(rel), ...args.map(String)];
}

/** Та же команда строкой для shell-вызова (execSync): путь модуля и аргументы в кавычках по нужде. */
export function bundleCommand(rel, args = []) {
  const quote = (value) => {
    const text = String(value);
    return /^[\w./:@,-]+$/.test(text) ? text : '"' + text.replace(/"/g, '\\"') + '"';
  };
  return ['node', quote(bundleModule(rel)), ...args.map(quote)].join(' ');
}

/** Читатель настроек (store.settings): get(key, fallback), а не снимок-объект. */
const isSettingsReader = (value) => Boolean(value) && typeof value.get === 'function';

/**
 * Секция product из store (или дефолтов пакета); settings - явный снимок для тестов
 * или читатель store. Пустой объект-снимок означает «ничего не задано», а не дефолты.
 */
export function productConfig({ root = currentProjectRoot(), settings } = {}) {
  if (isSettingsReader(settings)) {
    const config = { ...DEFAULT_CONFIG.product };
    for (const key of Object.keys(config)) {
      const value = settings.get('product.' + key, undefined);
      if (value !== undefined) config[key] = value;
    }
    return config;
  }
  if (settings && typeof settings === 'object') return settings;
  return loadProjectConfig({ root }).config.product ?? {};
}

/** Каталог продуктовых скриптов из product.scriptsDir; '' - продуктовые скрипты запрещены. */
export function productScriptsDir(options = {}) {
  return String(productConfig(options).scriptsDir ?? '').trim();
}

/**
 * Путь продуктового файла внутри настроенного каталога или null в изоляции.
 * Каталог - product.scriptsDir; имя - любое (JSON, markdown, .mjs), вложенность через '/'.
 */
export function productFile(name, { root = currentProjectRoot(), settings } = {}) {
  const dir = productScriptsDir({ root, settings });
  if (!dir) return null;
  return path.resolve(root, dir, String(name).replace(/\\/g, '/'));
}

/** Путь продуктового файла относительно корня проекта (POSIX) или null в изоляции: для git и подписей. */
export function productRel(name, { root = currentProjectRoot(), settings } = {}) {
  const file = productFile(name, { root, settings });
  return file ? path.relative(root, file).split(path.sep).join('/') : null;
}

/** Продуктовый скрипт по имени из настроенного каталога или null, если он не настроен/нет файла. */
export function productScript(name, options = {}) {
  const file = productFile(String(name) + '.mjs', options);
  return file && fs.existsSync(file) ? file : null;
}

/** Команда продуктового скрипта для печати в подсказке; '' - не настроен. */
export function productCommand(name, { root = currentProjectRoot(), settings } = {}) {
  const dir = productScriptsDir({ root, settings });
  return dir ? 'node ' + path.posix.join(dir.replace(/\\/g, '/'), String(name) + '.mjs') : '';
}

/** Каталог проектных (доменных) скилов из product.skillsDir; '' отключает проектную подсказку. */
export function productSkillsDir(options = {}) {
  const value = productConfig(options).skillsDir;
  return value == null ? 'skills' : String(value).trim();
}

/** Имена продуктовых проверок pre-push из product.prePush. */
export function productPrePush(options = {}) {
  const list = productConfig(options).prePush;
  return Array.isArray(list) ? list.map(String).filter(Boolean) : [];
}

/** Строки настройки: массив строк без пустых; не массив - пусто. */
export function textList(value) {
  return Array.isArray(value) ? value.map(String).map((item) => item.trim()).filter(Boolean) : [];
}

const textSetting = (value) => (value == null ? '' : String(value).trim());

/** Имя проекта для подписей и User-Agent; '' - проект не назван. */
export function productProjectName(options = {}) {
  return textSetting(productConfig(options).projectName);
}

/** Префиксы продукт-путей (src/, backend/…): по ним guard и scope отличают продукт от процесса. */
export function productSourcePrefixes(options = {}) {
  return textList(productConfig(options).sourcePrefixes);
}

/** Денежные точки правды: их правка всегда требует ревью. */
export function productMoneyPaths(options = {}) {
  return textList(productConfig(options).moneyPaths);
}

/** Файлы правил и гейтов: их правка всегда требует ревью. */
export function productRulePaths(options = {}) {
  return textList(productConfig(options).rulePaths);
}

/** Префикс каталога миграций БД; '' - миграции не выделяются отдельным риском. */
export function productMigrationPath(options = {}) {
  return textSetting(productConfig(options).migrationPath);
}

/** Стороны продукта: префиксы путей, команда тестов, каталог, env и разбор вывода. */
export function productTestCommands(options = {}) {
  const list = productConfig(options).testCommands;
  return Array.isArray(list) ? list.filter((entry) => entry && typeof entry === 'object') : [];
}

/** Include-шаблоны файлов для typecheck своего среза. */
export function productTypecheckInclude(options = {}) {
  return textList(productConfig(options).typecheckInclude);
}

/** Файлы конфигурации покрытия, которые проверяет coverage-include. */
export function productCoverageInclude(options = {}) {
  return textList(productConfig(options).coverageInclude);
}
