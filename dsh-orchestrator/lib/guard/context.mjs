/**
 * k5805: корень проекта для guard и его библиотек.
 *
 * Guard синхронный: runGuard выполняется до конца без await, поэтому текущий
 * корень в модуле безопасен - параллельного переключения в одном потоке нет.
 * withProjectRoot всегда восстанавливает прежний корень в finally.
 *
 * Проектные данные (tasks/, scripts/process-budget.json, e2e/flakes.json, tmp/)
 * читаются от корня проекта, а не от каталога пакета: в бандле их нет.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, execSync } from 'node:child_process';

import { currentProjectRoot, withProjectRoot as withSharedProjectRoot } from '../project-root.mjs';
import { mainCheckoutRoot } from '../session-files.mjs';

/** Текущий корень проекта (по умолчанию cwd процесса). */
export function projectRoot() {
  return currentProjectRoot();
}

/**
 * k5965: корень ГЛАВНОГО checkout - общие данные проекта (store .dsh/orchestrator.db,
 * tmp/, tasks/) живут там, а не в worktree кодера. Guard из worktree обязан читать тот же
 * store, что и главный checkout: иначе открытый замер не виден и свой же старт красится
 * в «In Progress без открытого замера».
 */
export function mainProjectRoot() {
  return mainCheckoutRoot(projectRoot());
}

/** Выполнить fn с корнем проекта root; прежний корень восстанавливается. */
export function withProjectRoot(rootDir, fn) {
  return withSharedProjectRoot(rootDir, fn);
}

/** Путь относительно корня проекта; абсолютный путь не трогается. */
export function projectPath(file) {
  return typeof file === 'string' && !path.isAbsolute(file) ? path.resolve(currentProjectRoot(), file) : file;
}

/** fs с проектными путями: первый аргумент разрешается от корня, остальные не трогаются. */
export const projectFs = {
  closeSync: (fd) => fs.closeSync(fd),
  copyFileSync: (from, to, ...rest) => fs.copyFileSync(projectPath(from), projectPath(to), ...rest),
  existsSync: (file) => fs.existsSync(projectPath(file)),
  mkdirSync: (file, ...rest) => fs.mkdirSync(projectPath(file), ...rest),
  openSync: (file, ...rest) => fs.openSync(projectPath(file), ...rest),
  readFileSync: (file, ...rest) => fs.readFileSync(projectPath(file), ...rest),
  readSync: (fd, buffer, ...rest) => fs.readSync(fd, buffer, ...rest),
  readdirSync: (file, ...rest) => fs.readdirSync(projectPath(file), ...rest),
  renameSync: (from, to) => fs.renameSync(projectPath(from), projectPath(to)),
  rmSync: (file, ...rest) => fs.rmSync(projectPath(file), ...rest),
  statSync: (file, ...rest) => fs.statSync(projectPath(file), ...rest),
  unlinkSync: (file, ...rest) => fs.unlinkSync(projectPath(file), ...rest),
  writeFileSync: (file, data, ...rest) => fs.writeFileSync(projectPath(file), data, ...rest),
};

/** execSync с cwd корня проекта (явный opts.cwd сильнее). */
export function projectExecSync(command, options = {}) {
  return execSync(command, { cwd: currentProjectRoot(), ...options });
}

/** execFileSync с cwd корня проекта (явный opts.cwd сильнее). */
export function projectExecFileSync(file, args, options = {}) {
  return execFileSync(file, args, { cwd: currentProjectRoot(), ...options });
}
