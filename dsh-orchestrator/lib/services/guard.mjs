/**
 * k5805: guard как сервис тика - кеш вердикта и событие gate_run при его изменении.
 *
 * Кеш - оптимизация, не источник правды: ключ - корень и опции, отпечаток - mtime/size
 * наблюдаемых файлов и HEAD, страховка - maxAgeMs. Событие пишется только при смене
 * набора правил вердикта: тик каждые 60 с не должен заливать журнал одним и тем же.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import { runGuard } from '../guard/index.mjs';
import { productFile } from '../runtime-paths.mjs';

/**
 * Файлы проекта, изменение которых меняет вердикт guard: постоянные плюс продуктовые
 * из product.scriptsDir (в изоляции их нет). process-config.json не входит - он только
 * формат импорта/экспорта, рантайм его не читает.
 */
function watchedFiles(root) {
  return [
    path.join(root, 'docs/practices.md'),
    path.join(root, 'e2e/flakes.json'),
    ...['process-budget.json', 'inject-template.md'].map((name) => productFile(name, { root })).filter(Boolean),
  ];
}

/** Каталоги проекта: берём только то, что читает guard. */
const WATCHED_DIRS = Object.freeze([
  ['tasks', /\.(md|jsonl)$/],
  ['tmp', /^dispatch-.+\.json$/],
]);

/** Хэш набора правил вердикта: порядок проблем не важен. */
export function verdictDigest(problems = []) {
  const rules = problems.flatMap((problem) => problem.rules ?? [problem.rule]).map(String).sort();
  return crypto.createHash('sha256').update(JSON.stringify(rules)).digest('hex');
}

/** HEAD проекта или '' вне git - отпечаток не падает на пустом каталоге. */
function gitHead(root) {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

/**
 * Отпечаток состояния проекта для кеша guard.
 *
 * @param {string} root корень проекта.
 * @param {object} [io] подмена stat/readdir/gitHead в тестах.
 */
export function guardFingerprint(root, { stat = (file) => fs.statSync(file), readdir = (dir) => fs.readdirSync(dir), head = gitHead } = {}) {
  const parts = [];
  const add = (file) => {
    try {
      const info = stat(file);
      parts.push(file + ':' + info.mtimeMs + ':' + info.size);
    } catch {
      parts.push(file + ':absent');
    }
  };
  add(path.join(root, '.dsh', 'orchestrator.db'));
  for (const file of watchedFiles(root)) add(file);
  for (const [dir, pattern] of WATCHED_DIRS) {
    try {
      for (const name of readdir(path.join(root, dir)).sort()) if (pattern.test(name)) add(path.join(root, dir, name));
    } catch { /* каталога нет - в отпечатке он отсутствует */ }
  }
  parts.push('head:' + head(root));
  return crypto.createHash('sha256').update(parts.join('\n')).digest('hex');
}

/**
 * Сервис вердикта guard.
 *
 * @param {object} [deps] run - прогон guard, fingerprint - отпечаток, maxAgeMs - потолок кеша, now - часы.
 */
export function createGuardService({ run = runGuard, fingerprint = guardFingerprint, maxAgeMs = 300000, now = () => Date.now() } = {}) {
  let last = null;
  return {
    /**
     * Прогнать guard (или отдать кеш) и записать gate_run при смене вердикта.
     *
     * @param {object} params root - корень проекта; emit - писатель события тика; остальное - опции guard.
     * @returns {object|null} вердикт guard или null без корня.
     */
    check({ root, emit = () => {}, ...options } = {}) {
      if (!root) return null;
      const projectRoot = path.resolve(root);
      const key = projectRoot + '|' + JSON.stringify(options);
      const print = fingerprint(projectRoot);
      if (last && last.key === key && last.print === print && now() - last.at < maxAgeMs) return last.verdict;
      const startedAt = now();
      const verdict = run({ root: projectRoot, ...options, write: () => {} });
      const digest = verdictDigest(verdict.problems);
      if (last?.key !== key || last.digest !== digest) {
        emit({
          kind: 'gate_run',
          payload: {
            name: 'guard',
            ok: verdict.problems.length === 0,
            numbers: { problems: verdict.problems.length, byRule: verdict.counts?.byRule ?? {} },
            durationSec: Math.max(0, Math.round((now() - startedAt) / 1000)),
          },
        });
      }
      last = { key, print, at: now(), digest, verdict };
      return verdict;
    },
  };
}

const services = new WeakMap();

/**
 * Шаг тика: guard по проекту store. Без store.file (stub в тестах) шаг пропускается -
 * корень проекта неизвестен, а угадывать его нельзя.
 *
 * @param {{store: object, emit: Function, config?: object}} ctx контекст тика.
 */
/**
 * Корень проекта по файлу store: только <root>/.dsh/orchestrator.db.
 * Store вне .dsh (временный файл в тестах) корня проекта не даёт - guard пропускается.
 */
export function projectRootOfStore(store) {
  const file = store?.file;
  if (typeof file !== 'string' || !path.isAbsolute(file)) return '';
  const stateDir = path.dirname(file);
  return path.basename(stateDir) === '.dsh' ? path.dirname(stateDir) : '';
}

export function checkGuard({ store, emit, config }) {
  const root = config?.guardRoot ?? projectRootOfStore(store);
  if (!root) return;
  let service = services.get(store);
  if (!service) {
    service = createGuardService({ maxAgeMs: config?.guardMaxAgeMs });
    services.set(store, service);
  }
  service.check({ root, emit, ci: config?.guardCi === true });
}
