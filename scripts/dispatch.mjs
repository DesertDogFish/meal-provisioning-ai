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

const argv = process.argv.slice(2);
const arg = (n, d = '') => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};
const agent = arg('agent');
const card = arg('card');
const brief = arg('brief');
const taskFile = arg('task');

let guardCode = 0;
let guardOut = '';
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
const task = taskFile && fs.existsSync(taskFile) ? fs.readFileSync(taskFile, 'utf8') : '';
console.log(composeMessage({ inject: guardOut.trim(), task }));
fs.mkdirSync('tmp', { recursive: true });
  // новый запуск снимает старый ack: иначе правило k2529 маскируется прошлым запуском того же имени
  try { fs.rmSync(`tmp/spawned-${agent.replace(/[^\w.-]/g, '_')}.json`, { force: true }); } catch { /* нет ack */ }
fs.writeFileSync('tmp/dispatch-' + agent + '.json', JSON.stringify({ at: new Date().toISOString(), agent, card, brief }) + '\n');
