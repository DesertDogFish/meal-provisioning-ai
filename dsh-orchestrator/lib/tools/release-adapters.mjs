/**
 * Хост-адаптеры релиза: команды проверок и git-пуш исполняются на машине хоста.
 *
 * Один владелец для панели (services/panel-routes.mjs) и чат-инструментов (tools/registry.mjs):
 * инструменты §12 только ведут правила, побочные процессы остаются за этой границей.
 */
import { exec, execFile } from 'node:child_process';
import { promisify } from 'node:util';

/** Таймаут команды проверки, если у неё нет своего timeoutMin (реестр §O.6 требует его, это запас). */
export const RELEASE_COMMAND_TIMEOUT_MIN = 10;
export const RELEASE_PUSH_TIMEOUT_MS = 5 * 60_000;

/** Потолок вывода команды проверки: длинные логи не должны ронять процесс по памяти. */
const RELEASE_CHECK_MAX_BUFFER = 8 * 1024 * 1024;

/**
 * Собрать адаптеры для createReleaseTools/createReleaseRuntime в корне проекта.
 *
 * @param {string} root - корень проекта (cwd команд проверок и git-пуша)
 * @returns {{runChecks: Function, pushBranch: Function}}
 */
export function createReleaseAdapters(root) {
  if (typeof root !== 'string' || !root.trim()) {
    throw new TypeError('createReleaseAdapters.root: непустой путь к корню проекта обязателен');
  }
  const execAsync = promisify(exec);
  const execFileAsync = promisify(execFile);

  /** Прогон проверок релиза: release.checks[i].command в корне проекта, итог - ok/numbers/секунды (§12.4). */
  const runChecks = async ({ checks }) => {
    const results = [];
    for (const check of checks) {
      const startedAt = Date.now();
      let ok = false;
      try {
        await execAsync(check.command, {
          cwd: root,
          timeout: Math.max(1, Number(check.timeoutMin) || RELEASE_COMMAND_TIMEOUT_MIN) * 60_000,
          maxBuffer: RELEASE_CHECK_MAX_BUFFER,
          windowsHide: true,
        });
        ok = true;
      } catch {
        // Ненулевой код, таймаут и отсутствие команды - одинаково «проверка не прошла», причина в ok.
        ok = false;
      }
      results.push({ name: check.name, ok, numbers: {}, durationSec: Math.round((Date.now() - startedAt) / 1000) });
    }
    return results;
  };

  /** Пуш релизной ветки: git push origin <branch> в корне проекта; отказ - строкой для PUSH_FAILED. */
  const pushBranch = async ({ branch }) => {
    try {
      const { stdout, stderr } = await execFileAsync('git', ['push', 'origin', branch], {
        cwd: root, timeout: RELEASE_PUSH_TIMEOUT_MS, windowsHide: true,
      });
      return { pushed: true, message: (stdout + stderr).trim() || undefined };
    } catch (error) {
      return { pushed: false, message: String(error?.stderr ?? error?.message ?? error).trim() };
    }
  };

  return { runChecks, pushBranch };
}
