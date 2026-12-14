#!/usr/bin/env node
// Изолированный worktree для второго кодера (H25):
//   node scripts/worktree.mjs add <имя>      git worktree + junction node_modules + копия .env
//   node scripts/worktree.mjs remove <имя>   удалить worktree и ветку
// Зачем: spawn-guard не пускает второго кодера на грязное общее дерево, а в свежем
// worktree нет node_modules и .env - без обвязки агент не может гонять тесты.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const [cmd, name] = process.argv.slice(2);
const root = process.cwd();
const wt = path.resolve(root, '..', 'wt-' + name);
// nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- dev-скрипт агента: у агента и так есть права на команды; shell нужен для git/powershell обвязки
const run = (c, cwd = root) => execSync(c, { stdio: 'inherit', cwd });

if (!name) {
  console.log('использование: node scripts/worktree.mjs add|remove <имя>');
  process.exit(cmd ? 1 : 0);
}
if (cmd === 'add') {
  if (!fs.existsSync(wt)) run(`git worktree add "${wt}" -b ${name}`);
  const nm = path.join(wt, 'node_modules');
  if (!fs.existsSync(nm)) {
    const target = path.join(root, 'node_modules');
    execSync(`powershell -NoProfile -Command "New-Item -ItemType Junction -Path '${nm}' -Target '${target}' | Out-Null"`, { stdio: 'inherit' });
  }
  const env = path.join(wt, '.env');
  if (!fs.existsSync(env) && fs.existsSync(path.join(root, '.env'))) fs.copyFileSync(path.join(root, '.env'), env);
  // process-14.12 (P1-1): свежий worktree не остаётся без процессных хуков — guard/commit-msg
  // ставятся сразу, иначе кодер в изоляции работает без гейтов.
  run('node scripts/install-hooks.mjs', wt);
  // process-14.12: lease в common-dir — второй писатель сюда не встанет (spawn-guard проверяет).
  try { run(`node scripts/worktree-lease.mjs acquire --worktree "${wt}" --owner "${name}"`, root); } catch { /* lease необязателен для старого чекаута */ }
  console.log('worktree готов: ' + wt);
  console.log('в бриф добавь строку: Изоляция: worktree ' + wt.replace(/\\/g, '/'));
} else if (cmd === 'remove') {
  try { run(`node scripts/worktree-lease.mjs release --worktree "${wt}" --owner "${name}"`, root); } catch { /* нет lease */ }
  run(`git worktree remove "${wt}" --force`);
  try { run(`git branch -d ${name}`); } catch { console.log('ветка не удалена (не влита?)'); }
  console.log('worktree удалён: ' + wt);
} else {
  console.log('использование: node scripts/worktree.mjs add|remove <имя>');
  process.exit(1);
}
