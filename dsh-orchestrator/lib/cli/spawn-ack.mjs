#!/usr/bin/env node
// k2529: подтверждение, что задание реально ушло ЖИВОМУ агенту.
// 13.12.2026: dispatch.mjs отработал, замер открылся, а сабагента не создали - задание ушло
// в пустоту, worktree стоял пустой. guard не видел этого: бумаги были корректны.
// Теперь после tools.subagent(...) оркестратор пишет ack, и открытый замер без ack - проблема.
//
// k4553 (P-10): sessionID не принимается как текст - он сверяется с runtime-хранилищем DSH
// ($DSH_HOME/sessions/<workspace>/<session-…|uuid>). Ответ tools.subagent id не несёт,
// поэтому единственный машинный источник - хранилище сессий самого рантайма.
//
//   node scripts/spawn-ack.mjs --agent coder-27 --card k2445 --session session-<uuid>
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** id сессии в имени каталога runtime-хранилища: `session-<uuid>` или голый uuid. */
const SESSION_DIR_RE = /^(?:session-)?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** Все реальные sessionID из $DSH_HOME/sessions (обход каталогов рабочих пространств). */
export function knownSessionIds({ root = process.env.DSH_HOME ? path.join(process.env.DSH_HOME, 'sessions') : '', maxDepth = 4 } = {}) {
  const ids = new Set();
  const walk = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const m = e.name.match(SESSION_DIR_RE);
      if (m) ids.add(m[1].toLowerCase());
      if (depth < maxDepth) walk(path.join(dir, e.name), depth + 1);
    }
  };
  if (root) walk(root, 0);
  return ids;
}

/** Проверка sessionID против runtime-хранилища; { ok, reason }. */
export function sessionProblem(session, { known = knownSessionIds(), dshHome = process.env.DSH_HOME } = {}) {
  if (!session) return { ok: false, reason: 'нужен --session <session-…>: реальный sessionID сабагента' };
  if (!dshHome) return { ok: false, reason: 'DSH_HOME не задан - sessionID не с чем сверить: ack не пишу (это не «агент создан»)' };
  const normalized = String(session).replace(/^session-/, '').toLowerCase();
  if (!known.has(normalized)) {
    return { ok: false, reason: 'sessionID ' + session + ' не найден в runtime-хранилище DSH: сверь с реально созданным сабагентом, а не с текстом' };
  }
  return { ok: true, reason: '' };
}

function main() {
  const args = process.argv.slice(2);
  const get = (k) => {
    const i = args.indexOf('--' + k);
    return i >= 0 ? args[i + 1] : '';
  };
  const agent = get('agent');
  const card = get('card');
  const session = get('session');
  const worktree = get('worktree');
  if (!agent || !card) {
    console.error('использование: node scripts/spawn-ack.mjs --agent <имя> --card <id> --session <session-…> (реальный sessionID сабагента)');
    return 2;
  }
  const check = sessionProblem(session);
  if (!check.ok) {
    console.error(check.reason);
    return session ? 1 : 2;
  }
  const dir = path.join(process.cwd(), 'tmp');
  fs.mkdirSync(dir, { recursive: true });
  const rec = { agent, card, session, ...(worktree ? { worktree } : {}), at: new Date().toISOString() };
  const file = path.join(dir, 'spawned-' + agent.replace(/[^\w.-]/g, '_') + '.json');
  fs.writeFileSync(file, JSON.stringify(rec, null, 2) + '\n', 'utf8');
  console.log('ack: ' + path.relative(process.cwd(), file));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main());
}
