/**
 * Локальная очередь (k4004): явный режим при внешнем блокере (нет пуша/CI).
 *
 * Журнал tasks/local-queue.jsonl хранит события open/close с причиной:
 *   { "at": "<ISO>", "event": "open", "reason": "…", "blocker": "push/ci", "author": "…" }
 *   { "at": "<ISO>", "event": "close", "reason": "…", "author": "…" }
 * Пока режим активен, guard и spawn-guard не применяют reviewWipLimit.
 * Выход из режима — по свежему зелёному CI (или явный close, который без него откажет).
 *
 * CLI:
 *   node scripts/lib/local-queue.mjs open --reason "…" [--blocker push/ci] [--author <кто>]
 *   node scripts/lib/local-queue.mjs close [--reason "…"] [--branch main]
 *   node scripts/lib/local-queue.mjs list
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const LOCAL_QUEUE_FILE = 'tasks/local-queue.jsonl';

/** Строки журнала: битые строки не роняют guard и не считаются записью режима. */
export function parseQueue(text = '') {
  const records = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    try {
      const r = JSON.parse(t);
      if (r && typeof r === 'object') records.push(r);
    } catch { /* битая строка - пропускаем */ }
  }
  return records;
}

export function serializeQueue(records = []) {
  return records.map((r) => JSON.stringify(r)).join('\n') + (records.length ? '\n' : '');
}

/** Активная запись open (после неё не было close и у неё есть причина). */
export function activeQueue(records = []) {
  let active = null;
  for (const r of records ?? []) {
    if (!r || typeof r !== 'object') continue;
    if (r.event === 'open') {
      active = typeof r.reason === 'string' && r.reason.trim() ? r : null;
    } else if (r.event === 'close') {
      active = null;
    }
  }
  return active;
}

/** Свежий зелёный CI (тот же порог суток, что и в ci-red.mjs); без sha не доказан. */
export function freshGreenCi({ status = null, now = new Date(), headSha = null } = {}) {
  if (!status || typeof status !== 'object') return false;
  const at = Date.parse(String(status.at || ''));
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  if (!Number.isFinite(at) || !Number.isFinite(nowMs) || nowMs - at > 86400000) return false;
  if (status.red) return false;
  if (!/^success$/i.test(String(status.conclusion || ''))) return false;
  const sha = String(status.sha || '');
  if (!sha) return false;
  if (headSha && sha.toLowerCase() !== String(headSha).toLowerCase()) return false;
  return true;
}

export function localQueueState({ records = [], ciStatus = null, now = new Date(), headSha = null } = {}) {
  const open = activeQueue(records);
  if (!open) return { active: false, open: null, closedByCi: false, reason: '' };
  const green = freshGreenCi({ status: ciStatus, now, headSha });
  return { active: !green, open, closedByCi: green, reason: open.reason || '' };
}

/** Прочитать журнал и вычислить состояние режима (для guard/spawn-guard). */
export function readLocalQueue({ file = LOCAL_QUEUE_FILE, ciStatus = null, now = new Date(), headSha = null } = {}) {
  const records = parseQueue(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
  return localQueueState({ records, ciStatus, now, headSha });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const argv = process.argv.slice(2);
  const cmd = argv[0] ?? '';
  const arg = (name) => {
    const i = argv.indexOf('--' + name);
    return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : '';
  };
  const file = arg('file') || LOCAL_QUEUE_FILE;
  const records = parseQueue(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
  const author = arg('author') || process.env.AGENT_NAME || 'orchestrator';
  let ciStatus = null;
  let headSha = null;
  try { ciStatus = JSON.parse(fs.readFileSync('tmp/ci-status.json', 'utf8')); } catch { ciStatus = null; }
  const branch = arg('branch') || 'main';
  try { headSha = execFileSync('git', ['rev-parse', '--verify', branch], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null; } catch { headSha = null; }
  const state = localQueueState({ records, ciStatus, now: new Date(), headSha });

  if (cmd === 'open') {
    const reason = arg('reason');
    if (!reason) { console.error('нужно: open --reason "<почему внешний блокер>"'); process.exit(2); }
    if (state.active) { console.error('локальная очередь уже активна: ' + state.reason); process.exit(1); }
    records.push({ at: new Date().toISOString(), event: 'open', reason, blocker: arg('blocker') || 'push/ci', author });
  } else if (cmd === 'close') {
    if (!state.active && !records.some((r) => r.event === 'open')) {
      console.error('локальная очередь не открыта'); process.exit(2);
    }
    if (!freshGreenCi({ status: ciStatus, now: new Date(), headSha })) {
      console.error('нельзя закрыть локальную очередь: нужен свежий зелёный CI по ' + (headSha ? branch : 'main') + ' (node scripts/ci-status.mjs)');
      process.exit(1);
    }
    records.push({ at: new Date().toISOString(), event: 'close', reason: arg('reason') || 'зелёный CI', author });
  } else if (cmd !== 'list') {
    console.error('команды: open --reason "…" [--blocker push/ci] | close [--reason "…"] | list [--file <файл>]');
    process.exit(2);
  }

  if (cmd !== 'list') {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, serializeQueue(records), 'utf8');
    console.log('локальная очередь: ' + (cmd === 'open' ? 'открыта' : 'закрыта') + ' (' + file + ')');
  } else {
    for (const r of records) console.log(`${r.event} ${r.at ?? ''} ${r.reason ?? ''}`);
    console.log(state.active ? `локальная очередь: активна — ${state.reason}` : `локальная очередь: не активна${state.closedByCi ? ' (зелёный CI)' : ''}`);
  }
}
