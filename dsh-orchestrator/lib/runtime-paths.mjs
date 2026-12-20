/**
 * k5977: пути рантайма бандла - свои модули вместо CLI-обёрток продукта.
 *
 * Рантайм не знает раскладку продукта: процессные команды запускают модули бандла
 * (lib/...), а продуктовые скрипты - только по явной настройке product.scriptsDir.
 * Пустая строка в настройке означает изоляцию: продуктовый скрипт не вызывается.
 * Раскладку пакета знает только этот модуль: остальные зовут bundleModule/bundleArgs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadProjectConfig } from './config/index.mjs';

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

/** Секция product из store (или дефолтов пакета); settings - явный снимок для тестов. */
export function productConfig({ root = process.cwd(), settings } = {}) {
  if (settings && typeof settings === 'object') return settings;
  return loadProjectConfig({ root }).config.product ?? {};
}

/** Каталог продуктовых скриптов из product.scriptsDir; '' - продуктовые скрипты запрещены. */
export function productScriptsDir(options = {}) {
  return String(productConfig(options).scriptsDir ?? '').trim();
}

/** Продуктовый скрипт по имени из настроенного каталога или null, если он не настроен/нет файла. */
export function productScript(name, { root = process.cwd(), settings } = {}) {
  const dir = productScriptsDir({ root, settings });
  if (!dir) return null;
  const file = path.resolve(root, dir, String(name) + '.mjs');
  return fs.existsSync(file) ? file : null;
}

/** Команда продуктового скрипта для печати в подсказке; '' - не настроен. */
export function productCommand(name, { root = process.cwd(), settings } = {}) {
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
