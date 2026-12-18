#!/usr/bin/env node
/**
 * k4579: Git-bash первым в PATH на Windows.
 *
 * Зачем: системный \`bash\` на Windows - это WSL-заглушка (C:\\WINDOWS\\system32\\bash.exe),
 * а scripts-тесты гоняют POSIX-команды через \`bash -lc\`. Без Git-bash в PATH прогон падает
 * не по коду, а по окружению (ext4.vhdx не найден / чужой файловый namespace).
 *
 * Использование:
 *   node scripts/git-bash-path.mjs vitest run --config vitest.scripts.config.ts
 *   node scripts/git-bash-path.mjs node -e "console.log(process.env.PATH.split(require('path').delimiter)[0])"
 *
 * На не-Windows и без установленного Git поведение прежнее: команда идёт как есть.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/** Ключ PATH в env: на Windows встречается и 'Path' - имена переменных нечувствительны к регистру. */
export function pathKey(env = process.env) {
  return Object.keys(env).find((k) => /^path$/i.test(k)) || 'PATH';
}

/**
 * Каталог Git-bash (<Git>/bin с bash.exe) или null: не Windows либо Git не установлен.
 * Источники по очереди: GIT_BASH, git.exe из PATH, стандартные каталоги установки Git.
 */
export function findGitBash({ platform = process.platform, env = process.env, exists = fs.existsSync } = {}) {
  if (platform !== 'win32') return null;
  // Windows-пути разбираем семантикой Windows на любой ОС: функция - про Windows, а тесты идут и на Linux.
  const p = path.win32;
  const candidates = [];
  if (env.GIT_BASH) candidates.push(env.GIT_BASH);
  const pathValue = String(env[pathKey(env)] ?? '');
  const gitExe = pathValue
    .split(p.delimiter)
    .filter(Boolean)
    .map((dir) => p.join(dir, 'git.exe'))
    .find((exe) => exists(exe));
  // Git для Windows: <Git>/cmd/git.exe рядом с <Git>/bin/bash.exe.
  if (gitExe) candidates.push(p.join(p.dirname(gitExe), '..', 'bin'));
  for (const base of [
    env.ProgramFiles,
    env['ProgramFiles(x86)'],
    env.LOCALAPPDATA && p.join(env.LOCALAPPDATA, 'Programs'),
    env.USERPROFILE,
  ]) {
    if (base) candidates.push(p.join(base, 'Git', 'bin'));
  }
  for (const dir of candidates) {
    const resolved = p.resolve(dir);
    if (exists(p.join(resolved, 'bash.exe'))) return resolved;
  }
  return null;
}

/** PATH с Git-bash первым (без дубля). added - добавленный каталог или null, если менять нечего. */
export function withGitBashPath(env = process.env, dir) {
  if (!dir) return { env, added: null };
  const key = pathKey(env);
  const parts = String(env[key] ?? '').split(path.delimiter).filter(Boolean);
  const norm = (p) => path.resolve(p).toLowerCase();
  if (parts.length && norm(parts[0]) === norm(dir)) return { env, added: null };
  const next = [dir, ...parts.filter((p) => norm(p) !== norm(dir))].join(path.delimiter);
  return { env: { ...env, [key]: next }, added: dir };
}

/** Мутирует env (по умолчанию process.env): Git-bash первым в PATH. Возвращает каталог или null. */
export function applyGitBashPath(env = process.env, opts = {}) {
  const dir = findGitBash({ ...opts, env });
  const { env: next, added } = withGitBashPath(env, dir);
  if (added) Object.assign(env, next);
  return added;
}

/** Команда для запуска: node/vitest берём своими путями, остальное - как есть (на Windows через shell). */
function resolveCommand(cmd, rest) {
  if (cmd === 'node') return { file: process.execPath, args: rest };
  if (cmd === 'vitest') {
    const local = path.join('node_modules', 'vitest', 'vitest.mjs');
    if (fs.existsSync(local)) return { file: process.execPath, args: [local, ...rest] };
  }
  return { file: cmd, args: rest, shell: process.platform === 'win32' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd) {
    console.error('нужно: node scripts/git-bash-path.mjs <команда> [аргументы]');
    process.exit(2);
  }
  const added = applyGitBashPath();
  if (added) console.error('Git-bash в PATH: ' + added);
  const run = resolveCommand(cmd, rest);
  // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true -- Windows: npm/npx - .cmd-обёртки, spawnSync без shell их не запускает (ENOENT); команда и аргументы - из собственной командной строки разработчика (dev-обёртка), не из недоверенного ввода
  const res = spawnSync(run.file, run.args, { stdio: 'inherit', env: process.env, shell: run.shell });
  if (res.error) {
    console.error('не удалось запустить ' + cmd + ': ' + res.error.message);
    process.exit(1);
  }
  process.exit(res.status ?? 1);
}
