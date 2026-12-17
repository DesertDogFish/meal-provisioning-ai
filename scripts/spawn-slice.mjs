#!/usr/bin/env node
/**
 * k4579: один запуск потока вместо шести ручных шагов
 * (brief → изоляция → agent-timer start → spawn-guard → dispatch → subagent).
 *
 *   node scripts/spawn-slice.mjs --agent coder-x --card k4579 --model sub/subq-savant-1.4 --worktree D:/wt/coder-x
 *   node scripts/spawn-slice.mjs --agent review-1 --card k4579 --model sub/subq-savant-1.4 --role reviewer --json
 *
 * Что делает: собирает бриф через brief.mjs, дописывает строку изоляции, открывает замер
 * (если он уже не открыт), гоняет spawn-guard и вызывает dispatch.
 * Печатает готовый prompt для subagent (stdout), при --json - JSON с путями артефактов.
 * Красный spawn-guard: его текст печатается как есть, dispatch не вызывается.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import { agentAgeMinutes, maxSessionMinutes, nextAgentName, shouldRecreate } from './lib/agent-lifecycle.mjs';
import { readMetricsRawJournal } from './lib/metrics-raw.mjs';
import { loadProcessConfig } from './lib/session-settings.mjs';
import { timerStartArgs, timerStartNeeded } from './lib/dispatch.mjs';
import { worktreeName } from './lib/worktree-sync.mjs';

const argv = process.argv.slice(2);
const arg = (n, d = '') => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};

let agent = arg('agent');
const card = arg('card');
const model = arg('model');
const worktree = arg('worktree', '');
const role = (arg('role') || (/^review/i.test(agent) ? 'reviewer' : 'coder')).toLowerCase();
const hypothesis = arg('hypothesis', '');
const mode = arg('mode', '');
const asJson = argv.includes('--json');

if (!agent || !card) {
  console.error('нужно --agent <имя> и --card <id>');
  process.exit(2);
}
if (!model) {
  console.error('нужно --model <provider/model>: без модели spawn-guard откажет в старте');
  process.exit(2);
}

/** Node-скрипт шага: stdout/stderr врозь, ошибка не роняет весь запуск, а возвращается кодом. */
function runNode(args) {
  try {
    return { code: 0, out: execFileSync(process.execPath, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) ?? '' };
  } catch (e) {
    return { code: e.status ?? 1, out: String((e.stdout || '') + (e.stderr || '')) };
  }
}

// 0) TTL (k4603): старая жизнь агента не переезжает в новую карточку.
// Возраст - от первого start-замера в журнале: он переживает рестарты, dispatch-файл нет.
let records = [];
try { records = readMetricsRawJournal().records; } catch { /* журнала нет - агент молодой */ }
const maxMinutes = maxSessionMinutes(loadProcessConfig());
const ageMin = agentAgeMinutes({ agent, records });
let recreatedFrom = null;
if (shouldRecreate({ ageMin, maxMinutes })) {
  if (!worktree) {
    process.stderr.write(`spawn-slice: агент ${agent} живёт ${ageMin} мин ≥ ${maxMinutes} → пересоздание, но --worktree не задан: работаю как обычно\n`);
  } else {
    const newAgent = nextAgentName(agent, records.map((r) => r.agent).filter(Boolean));
    process.stderr.write(`spawn-slice: агент ${agent} живёт ${ageMin} мин ≥ ${maxMinutes} → пересоздание: ${newAgent}\n`);
    // Свой lease освобождаем; чужой acquire ниже не тронет и откажет с причиной.
    const released = runNode(['scripts/worktree-lease.mjs', 'release', '--worktree', worktree, '--owner', agent]);
    if (released.code !== 0) { process.stderr.write(released.out); process.exit(released.code); }
    const acquired = runNode(['scripts/worktree-lease.mjs', 'acquire', '--worktree', worktree, '--owner', newAgent, '--card', card]);
    if (acquired.code !== 0) {
      process.stderr.write(acquired.out);
      process.stderr.write(`spawn-slice: lease занят - чужой не снимаю, пересоздание ${agent} отменено\n`);
      process.exit(acquired.code);
    }
    const synced = runNode(['scripts/worktree.mjs', 'sync', worktreeName(worktree)]);
    if (synced.code !== 0) { process.stderr.write(synced.out); process.exit(synced.code); }
    recreatedFrom = agent;
    agent = newAgent;
  }
}

const briefPath = path.join('tmp', `brief-${agent}.md`);
fs.mkdirSync('tmp', { recursive: true });

// 1) бриф - тот же генератор, что у ручного пути: сам добавляет снимок фактов, правила, гипотезу.
const briefArgs = ['scripts/brief.mjs', '--card', card, '--agent', agent, '--out', briefPath];
if (role) briefArgs.push('--role', role);
if (hypothesis) briefArgs.push('--hypothesis', hypothesis);
if (mode) briefArgs.push('--mode', mode);
const brief = runNode(briefArgs);
if (brief.code !== 0) {
  process.stderr.write(brief.out);
  process.exit(brief.code);
}
process.stderr.write(`spawn-slice: бриф ${briefPath}\n`);

// 2) изоляция: строка в брифе - тот же вход для spawn-guard, что и --worktree.
if (worktree) fs.appendFileSync(briefPath, `\nИзоляция: worktree ${worktree}\n`);

// 3) замер: повторный запуск по той же карточке старт не плодит.
const branch = arg('branch') || (() => {
  try { return execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim(); } catch { return ''; }
})();
let timer = 'already-open';
if (timerStartNeeded({ records, agent, card })) {
  const started = runNode(timerStartArgs({ agent, card, model, brief: briefPath, role, worktree, branch }));
  if (started.code !== 0) {
    process.stderr.write(started.out);
    process.exit(started.code);
  }
  timer = 'started';
  process.stderr.write(`spawn-slice: замер открыт (${role} ${agent} на ${card})\n`);
}

// 4) spawn-guard: отказ печатается его же текстом, dispatch после отказа не зовётся.
const guardArgs = ['scripts/spawn-guard.mjs', '--agent', agent, '--card', card, '--brief', briefPath];
if (worktree) guardArgs.push('--worktree', worktree);
const guard = runNode(guardArgs);
if (guard.out.trim()) process.stderr.write(guard.out.endsWith('\n') ? guard.out : guard.out + '\n');
if (guard.code !== 0) {
  process.stderr.write('spawn-slice: spawn-guard не пропустил - dispatch не вызван\n');
  process.exit(guard.code);
}

// 5) dispatch: пишет tmp/dispatch-<agent>.json и отдаёт готовое сообщение агенту.
const taskPath = path.join('tmp', `task-${agent}.md`);
fs.writeFileSync(taskPath, [
  `Работай по брифу выше: карточка ${card}.`,
  'Верни отчёт по разделу «Отчёт» брифа: что изменено, числа прогонов, что не проверял.',
  'Не коммить в main.',
  '',
].join('\n'));
const dispatchArgs = ['scripts/dispatch.mjs', '--agent', agent, '--card', card, '--brief', briefPath, '--task', taskPath, '--model', model];
if (worktree) dispatchArgs.push('--worktree', worktree);
if (role) dispatchArgs.push('--role', role);
const dispatched = runNode(dispatchArgs);
if (dispatched.code !== 0) {
  process.stderr.write(dispatched.out);
  process.exit(dispatched.code);
}

if (asJson) {
  console.log(JSON.stringify({
    agent, card, role, model, worktree, branch,
    recreatedFrom, ageMin, maxMinutes,
    brief: briefPath,
    task: taskPath,
    timer,
    dispatch: path.join('tmp', `dispatch-${agent}.json`),
    prompt: dispatched.out,
  }, null, 2));
} else {
  process.stdout.write(dispatched.out);
}
