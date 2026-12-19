/**
 * Git-хуки от бандла (k5806): установка, снятие и бэкап чужих хуков.
 *
 * Хуки живут в общем git-каталоге (--git-common-dir), поэтому worktree и главный
 * checkout видят один набор. Каждый установленный хук помечен OWNER_MARKER и зовёт
 * CLI пакета, а не scripts/ проекта; чужой хук перед заменой копируется байт-в-байт
 * и возвращается на место при снятии.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const HOOK_NAMES = Object.freeze(['pre-commit', 'commit-msg', 'pre-push']);
export const OWNER_MARKER = '# dsh-orchestrator';
const BACKUP_SUFFIX = '.dsh-backup';

/** CLI пакета (bin/cli.mjs от lib/tools/hooks.mjs): хук зовёт его, а не scripts/ проекта. */
export const CLI_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'bin', 'cli.mjs');

/** Путь в тексте sh-хука: git исполняет его через sh и на Windows, где обратный слэш - спецсимвол. */
const shellPath = (file) => String(file).replace(/\\/g, '/');

export const HOOK_ERROR_CODES = Object.freeze({
  CONFIG: 'CONFIG',
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  HOOK_CONFLICT: 'HOOK_CONFLICT',
});

export class HookToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'HookToolError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new HookToolError(code, message);
};

/** git в каталоге: stdout строкой; отказ - CONFIG с командой и stderr. */
function git(cwd, args) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (error) {
    const detail = String(error?.stderr ?? error?.message ?? '').trim();
    return fail(HOOK_ERROR_CODES.CONFIG, 'git ' + args.join(' ') + ' в ' + cwd + ': ' + (detail || 'не удался'));
  }
}

/**
 * Общий git-каталог проекта: один набор хуков на все worktree.
 *
 * @param {string} root каталог проекта или worktree.
 * @returns {string} абсолютный путь общего git-каталога.
 */
export function gitCommonDir(root) {
  if (typeof root !== 'string' || !root.trim()) {
    fail(HOOK_ERROR_CODES.INVALID_ARGUMENT, 'gitCommonDir.root: непустой путь обязателен');
  }
  const dir = path.resolve(root);
  if (!fs.existsSync(dir)) fail(HOOK_ERROR_CODES.CONFIG, 'gitCommonDir: каталога нет: ' + dir);
  const resolved = path.resolve(dir, git(dir, ['rev-parse', '--git-common-dir']));
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    fail(HOOK_ERROR_CODES.CONFIG, 'gitCommonDir: общий git-каталог не найден: ' + resolved);
  }
  return resolved;
}

/**
 * Тело управляемого хука: маркер владельца и вызов CLI пакета по его пути.
 * Путь, а не имя команды: bin пакета не попадает в PATH обычного git-хука.
 *
 * @param {'pre-commit'|'commit-msg'|'pre-push'} name имя хука.
 * @returns {string} исполняемый текст хука.
 */
export function hookBody(name) {
  if (!HOOK_NAMES.includes(name)) {
    fail(HOOK_ERROR_CODES.INVALID_ARGUMENT, 'hookBody.name: один из ' + HOOK_NAMES.join(', ') + ', получено ' + name);
  }
  return [
    '#!/bin/sh',
    OWNER_MARKER + ': управляемый хук - ставит и снимает плагин, вручную не редактировать.',
    'exec node "' + shellPath(CLI_PATH) + '" hook ' + name + ' "$@"',
    '',
  ].join('\n');
}

const readOrNull = (file) => {
  try {
    return fs.readFileSync(file);
  } catch {
    return null;
  }
};

/** Свой хук узнаётся по строке маркера, а не по упоминанию в чужом тексте. */
const isManaged = (bytes) => bytes !== null && /^# dsh-orchestrator\b/m.test(bytes.toString('utf8'));

/** Запись хука с правом исполнения: на Windows chmod может не работать. */
function writeHook(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  try {
    fs.chmodSync(file, 0o755);
  } catch { /* Windows не всегда умеет */ }
}

/**
 * Инструменты хуков над общим git-каталогом проекта. Git разрешается лениво:
 * фабрика живёт в реестре всех инструментов, и не-git workspace не должен красить
 * вызовы, не связанные с хуками.
 *
 * @param {{root: string}} params root - каталог проекта или worktree.
 */
export function createHookTools({ root } = {}) {
  let resolved = null;
  const gitDir = () => (resolved ??= gitCommonDir(root));
  const hooksDir = () => path.join(gitDir(), 'hooks');
  const hookPath = (name) => path.join(hooksDir(), name);
  const backupPath = (name) => hookPath(name) + BACKUP_SUFFIX;

  /**
   * install: чужой хук один раз копируется в бэкап, затем пишется управляемый.
   * Повтор не трогает бэкап; если после установки хук подменили чужим - отказ.
   */
  const hookInstall = () => {
    const hooks = HOOK_NAMES.map((name) => {
      const file = hookPath(name);
      const backup = backupPath(name);
      const current = readOrNull(file);
      const saved = readOrNull(backup);
      if (current !== null && !isManaged(current) && saved === null) {
        fs.mkdirSync(hooksDir(), { recursive: true });
        fs.copyFileSync(file, backup);
      } else if (current !== null && !isManaged(current) && !current.equals(saved)) {
        fail(HOOK_ERROR_CODES.HOOK_CONFLICT,
          name + ': чужой хук изменён после установки - не перезаписываю (бэкап ' + backup + ')');
      }
      writeHook(file, hookBody(name));
      return { name, backup: fs.existsSync(backup) ? backup : null };
    });
    return { ok: true, gitDir: gitDir(), hooksDir: hooksDir(), hooks };
  };

  /**
   * uninstall: бэкап восстанавливается байт-в-байт и удаляется; свой хук без
   * бэкапа удаляется; чужой хук без бэкапа не трогается.
   */
  const hookUninstall = () => {
    const hooks = HOOK_NAMES.map((name) => {
      const file = hookPath(name);
      const backup = backupPath(name);
      const current = readOrNull(file);
      const saved = readOrNull(backup);
      if (saved !== null) {
        if (current !== null && !isManaged(current) && !current.equals(saved)) {
          return { name, action: 'skipped', reason: 'чужой хук изменён после установки: бэкап оставлен' };
        }
        fs.writeFileSync(file, saved);
        try {
          fs.chmodSync(file, 0o755);
        } catch { /* Windows не всегда умеет */ }
        fs.rmSync(backup);
        return { name, action: 'restored' };
      }
      if (isManaged(current)) {
        fs.rmSync(file);
        return { name, action: 'removed' };
      }
      return { name, action: 'untouched' };
    });
    return { ok: true, gitDir: gitDir(), hooksDir: hooksDir(), hooks };
  };

  return Object.freeze({ gitCommonDir: gitDir, hooksDir, hookInstall, hookUninstall });
}
