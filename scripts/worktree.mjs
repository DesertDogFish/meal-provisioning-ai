#!/usr/bin/env node
// Изолированный worktree для второго кодера (H25):
//   node scripts/worktree.mjs add <имя>      git worktree + junction node_modules + копия .env
//   node scripts/worktree.mjs sync <имя>     fetch + merge origin/main в worktree (k4191)
//   node scripts/worktree.mjs remove <имя>   удалить worktree и ветку
// Зачем: spawn-guard не пускает второго кодера на грязное общее дерево, а в свежем
// worktree нет node_modules и .env - без обвязки агент не может гонять тесты.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { appendRemoval } from './lib/worktree-journal.mjs';
import { parseWorktrees, pickUpstream, worktreeName } from './lib/worktree-sync.mjs';

const [cmd, name] = process.argv.slice(2);
const root = process.cwd();
const wt = path.resolve(root, '..', 'wt-' + name);
// nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- dev-скрипт агента: у агента и так есть права на команды; shell нужен для git/powershell обвязки
const run = (c, cwd = root) => execSync(c, { stdio: 'inherit', cwd });

if (!name) {
  console.log('использование: node scripts/worktree.mjs add|sync|remove <имя>');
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
  run('node scripts/install-hooks.mjs', wt);
  try { run(`node scripts/worktree-lease.mjs acquire --worktree "${wt}" --owner "${name}"`, root); } catch { /* lease необязателен для старого чекаута */ }
  console.log('worktree готов: ' + wt);
  console.log('в бриф добавь строку: Изоляция: worktree ' + wt.replace(/\\/g, '/'));
} else if (cmd === 'sync') {
  // k4191: worktree, срезанный со старого коммита, читает чужие журналы и доску - guard краснеет.
  let dir = '';
  try {
    const list = parseWorktrees(execSync('git worktree list --porcelain', { encoding: 'utf8', cwd: root }));
    dir = list.find((w) => worktreeName(w.path) === name || w.branch === name)?.path ?? '';
  } catch { /* не git-репозиторий - остаётся путь по имени */ }
  if (!dir) dir = path.resolve(root, '..', 'wt-' + name);
  if (!fs.existsSync(dir)) {
    console.error('worktree не найден: ' + name + ' (искал ' + dir + ')');
    process.exit(2);
  }
  const git = (args) => execSync('git ' + args, { cwd: dir, encoding: 'utf8' }).trim();
  const hasRef = (ref) => { try { git('rev-parse --verify --quiet ' + ref); return true; } catch { return false; } };
  let dirty;
  try {
    dirty = git('status --porcelain=v1').split(/\r?\n/).filter(Boolean);
  } catch (e) {
    console.error('не git-worktree: ' + dir + ' (' + String(e.message).split(/\r?\n/)[0] + ')');
    process.exit(2);
  }
  if (dirty.length) {
    console.error('отказ: в worktree ' + name + ' ' + dirty.length + ' незакоммиченных изменений - сначала закоммить или спрячь:');
    for (const line of dirty.slice(0, 5)) console.error('  ' + line);
    process.exit(2);
  }
  // fetch ДО расчёта отставания: устаревший origin/main давал ложное «отставание 0» (k4191, review-40).
  const hasOrigin = (() => { try { return git('remote').split(/\r?\n/).includes('origin'); } catch { return false; } })();
  if (hasOrigin) {
    try {
      git('fetch origin');
    } catch (e) {
      console.warn('fetch origin не удался, сравниваю с локальным origin/main: ' + String(e.message).split(/\r?\n/)[0]);
    }
  }
  const upstream = pickUpstream({ originMain: hasRef('origin/main'), main: hasRef('main') });
  if (!upstream) {
    console.error('нет ни origin/main, ни main - синхронизировать не с чем (сделай git fetch origin)');
    process.exit(2);
  }
  const before = Number(git('rev-list --count HEAD..' + upstream)) || 0;
  if (!before) {
    console.log('worktree ' + name + ' уже содержит ' + upstream + ': отставание 0');
    process.exit(0);
  }
  console.log('worktree ' + name + ' отстал от ' + upstream + ' на ' + before + ' - синхронизирую');
  try {
    const merge = execSync('git merge ' + upstream + ' --no-edit', { cwd: dir, encoding: 'utf8' });
    console.log(merge.trim().split(/\r?\n/).slice(0, 3).join('\n'));
  } catch (e) {
    console.error('merge не прошёл: ' + String(e.stdout || e.message).trim().split(/\r?\n/).slice(0, 5).join('\n'));
    console.error('разбери конфликт в ' + dir + ' или отмени: git -C "' + dir + '" merge --abort');
    process.exit(1);
  }
  const after = Number(git('rev-list --count HEAD..' + upstream)) || 0;
  console.log('worktree ' + name + ': отставание ' + before + ' -> ' + after);
} else if (cmd === 'remove') {
  try { run(`node scripts/worktree-lease.mjs release --worktree "${wt}" --owner "${name}"`, root); } catch { /* нет lease */ }
  run(`git worktree remove "${wt}" --force`);
  try { run(`git branch -d ${name}`); } catch { console.log('ветка не удалена (не влита?)'); }
  try {
    appendRemoval(root, { worktree: wt.replace(/\\/g, '/'), branch: name });
  } catch (e) {
    console.warn('журнал сноса worktree не записан: ' + e.message);
  }
  console.log('worktree удалён: ' + wt);
} else {
  console.log('использование: node scripts/worktree.mjs add|sync|remove <имя>');
  process.exit(1);
}
