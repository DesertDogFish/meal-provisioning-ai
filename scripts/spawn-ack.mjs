#!/usr/bin/env node
// k2529: подтверждение, что задание реально ушло ЖИВОМУ агенту.
// 13.12.2026: dispatch.mjs отработал, замер открылся, а сабагента не создали - задание ушло
// в пустоту, worktree стоял пустой. guard не видел этого: бумаги были корректны.
// Теперь после tools.subagent(...) оркестратор пишет ack, и открытый замер без ack - проблема.
//
//   node scripts/spawn-ack.mjs --agent coder-27 --card k2445
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const get = (k) => {
  const i = args.indexOf('--' + k);
  return i >= 0 ? args[i + 1] : '';
};
const agent = get('agent');
const card = get('card');
const session = get('session');
const worktree = get('worktree');
if (!agent || !card || !/^ses/.test(session)) {
  console.error('использование: node scripts/spawn-ack.mjs --agent <имя> --card <id> --session <ses…> (sessionID из tools.subagent)');
  process.exit(2);
}
const dir = path.join(process.cwd(), 'tmp');
fs.mkdirSync(dir, { recursive: true });
const rec = { agent, card, session, ...(worktree ? { worktree } : {}), at: new Date().toISOString() };
const file = path.join(dir, 'spawned-' + agent.replace(/[^\w.-]/g, '_') + '.json');
fs.writeFileSync(file, JSON.stringify(rec, null, 2) + '\n', 'utf8');
console.log('ack: ' + path.relative(process.cwd(), file));
