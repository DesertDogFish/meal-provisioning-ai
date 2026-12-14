#!/usr/bin/env node
/**
 * k2300: старт задания одной командой - spawn-guard ДО отправки.
 *   node scripts/dispatch.mjs --agent coder-x --card k2300 --brief tmp/brief-coder-x.md --task tmp/task.md
 * Зелёный spawn-guard: печатает сообщение и пишет tmp/dispatch-<agent>.json (свежесть для guard).
 * Красный: exit 1, сообщение не печатается.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

import { composeMessage, dispatchDecision } from './lib/dispatch.mjs';

/** process-14.12: machine-очередь обязательна, ручной выбор — только с явной причиной. */
export function dispatchEligible({ next = null, card = '', manual = '', now = Date.now() } = {}) {
  const fresh = Boolean(next && Array.isArray(next.cards) && now - Date.parse(String(next.at || '')) < 30 * 60000);
  if (fresh && next.cards.includes(card)) return { ok: true, reason: 'из machine-очереди' };
  if (manual.trim()) return { ok: true, reason: 'ручной выбор: ' + manual.trim() };
  return { ok: false, reason: 'карточка не из machine-очереди и нет --manual' };
}

const isMain = process.argv[1] && import.meta.url === new URL('file://' + process.argv[1].replace(/\\/g, '/')).href;
if (isMain) {
  const argv = process.argv.slice(2);
  const arg = (n, d = '') => {
    const i = argv.indexOf('--' + n);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
  };
  const agent = arg('agent');
  const card = arg('card');
  const brief = arg('brief');
  const taskFile = arg('task');
  const manual = arg('manual', '');

  // process-14.12: задание без текста и карточка не из machine-очереди — обход «сразу дать работу свободному».
  if (!taskFile || !fs.existsSync(taskFile) || fs.readFileSync(taskFile, 'utf8').trim().length < 20) {
    console.error('нужен --task <файл> с текстом задания (≥20 символов): dispatch без задания не отправляется');
    process.exit(2);
  }
  let next = null;
  try { next = JSON.parse(fs.readFileSync('tmp/next-card.json', 'utf8')); } catch { /* нет снимка */ }
  const eligible = dispatchEligible({ next, card, manual });
  if (!eligible.ok) {
    console.error(eligible.reason + ': сначала node scripts/next-card.mjs, либо --manual "<почему взяли не её>"');
    process.exit(3);
  }

  let guardCode = 0;
  let guardOut;
  try {
    guardOut = execFileSync('node', ['scripts/spawn-guard.mjs', '--agent', agent, '--card', card, '--brief', brief], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    guardCode = e.status || 1;
    guardOut = String((e.stdout || '') + (e.stderr || ''));
  }
  const decision = dispatchDecision({ guardCode, guardOut, card, agent });
  if (!decision.allowed) {
    console.error(decision.reason);
    process.exit(1);
  }
  const task = fs.readFileSync(taskFile, 'utf8');
  // process-14.12: инжект агенту — содержимое БРИФА (гипотеза + маркеры правил),
  // а не stdout spawn-guard: раньше в сообщение попадали только пул/CI-строки гарда,
  // и агент получал голое задание без правил.
  const briefText = brief && fs.existsSync(brief) ? fs.readFileSync(brief, 'utf8') : '';
  if (!briefText.trim()) {
    console.error('бриф пуст или не найден: ' + brief + ' — инжект не из чего собрать');
    process.exit(2);
  }
  // process-14.12: захват lease целевого worktree (spawn-guard уже проверил конфликт).
  if (!/^review/i.test(agent)) {
    try {
      const wt = (arg('worktree') && arg('worktree') !== 'true') ? arg('worktree') : (briefText.match(/Изоляция:\s*worktree\s+(\S+)/i)?.[1] || '');
      if (wt) {
        const leaseArgs = ['scripts/worktree-lease.mjs', 'acquire', '--worktree', wt, '--owner', agent, '--card', card];
        const force = arg('lease-force', '');
        if (force) leaseArgs.push('--force-reason', force);
        execFileSync('node', leaseArgs, { encoding: 'utf8', stdio: 'pipe' });
      }
    } catch (e) {
      console.error('lease worktree не захвачен: ' + String((e.stdout || '') + (e.stderr || e.message || '')).trim());
      process.exit(1);
    }
  }
  console.log(composeMessage({ inject: briefText, task }));
  fs.mkdirSync('tmp', { recursive: true });
  // новый запуск снимает старый ack: иначе правило k2529 маскируется прошлым запуском того же имени
  try { fs.rmSync(`tmp/spawned-${agent.replace(/[^\w.-]/g, '_')}.json`, { force: true }); } catch { /* нет ack */ }
  fs.writeFileSync('tmp/dispatch-' + agent + '.json', JSON.stringify({ at: new Date().toISOString(), agent, card, brief, manual: manual || null }) + '\n');
}
