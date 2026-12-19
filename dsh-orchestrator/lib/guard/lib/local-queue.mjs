/**
 * Локальная очередь (k4004): явный режим при внешнем блокере (нет пуша/CI).
 *
 * Журнал tasks/local-queue.jsonl хранит события open/close с причиной:
 *   { "at": "<ISO>", "event": "open", "reason": "…", "blocker": "push/ci", "author": "…" }
 *   { "at": "<ISO>", "event": "close", "reason": "…", "author": "…" }
 * Пока режим активен, guard и spawn-guard не применяют reviewWipLimit.
 * Выход из режима - по свежему зелёному CI, либо stale-close: если все карточки
 * из причины уже закрыты (или их нет на доске), а запись старше N часов, причина
 * устарела и зелёный CI не нужен.
 *
 * CLI:
 *   node scripts/lib/local-queue.mjs open --reason "…" [--blocker push/ci] [--author <кто>]
 *   node scripts/lib/local-queue.mjs close [--reason "…"] [--branch main] [--stale-hours N]
 *   node scripts/lib/local-queue.mjs list|status [--file <файл>] [--stale-hours N]
 *
 * Доска для stale-close - store (.dsh/orchestrator.db): файловая .dsh-kanban.json
 * в рантайме не читается, она осталась только форматом импорта/экспорта.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { readBoardSourceSafe } from './board-source.mjs';
import { projectExecFileSync, projectFs } from '../context.mjs';
import { readCiStatus } from '../../store/ci-status.mjs';
import { poolBranch } from '../../session-settings.mjs';

export const LOCAL_QUEUE_FILE = 'tasks/local-queue.jsonl';
/** Сколько часов запись должна провисеть, чтобы устаревшая причина разрешала stale-close. */
export const DEFAULT_STALE_HOURS = 4;
/** Колонка Done по умолчанию - то же умолчание, что у board-source.mjs и guard. */
const DEFAULT_DONE_COLUMN = 'c4';
/** Ссылка на карточку доски в тексте причины: k4337. */
const CARD_REF_RE = /\bk\d{3,}\b/gi;
const REF_LABEL = { closed: 'закрыта', missing: 'нет на доске', open: 'в работе', unknown: 'доска не прочитана' };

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

/** Карточки, упомянутые в причине записи: уникальные id в порядке упоминания. */
export function queueCardRefs(reason = '') {
  const refs = [];
  for (const m of String(reason ?? '').matchAll(CARD_REF_RE)) {
    const id = m[0].toLowerCase();
    if (!refs.includes(id)) refs.push(id);
  }
  return refs;
}

/** Состояние карточки на доске: closed (Done), open, missing или unknown (доска не прочитана). */
export function cardRefState(board, id) {
  if (!board || !Array.isArray(board.cards)) return 'unknown';
  const card = board.cards.find((c) => c && String(c.id).toLowerCase() === id);
  if (!card) return 'missing';
  return card.columnId === (board.completedColumnId || DEFAULT_DONE_COLUMN) ? 'closed' : 'open';
}

/** Возраст записи в часах или null, если дата не читается. */
export function queueAgeHours(record, now = new Date()) {
  const at = Date.parse(String(record?.at || ''));
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  if (!Number.isFinite(at) || !Number.isFinite(nowMs)) return null;
  return Math.max(0, (nowMs - at) / 3600000);
}

/**
 * Устарела ли причина активной записи: все упомянутые карточки закрыты или
 * отсутствуют на доске, и запись старше staleHours. Нет ссылок или нет доски -
 * не устарела: доказательства нет, закрытие остаётся строгим (по зелёному CI).
 */
export function staleQueueState({ open = null, board = null, now = new Date(), staleHours = DEFAULT_STALE_HOURS } = {}) {
  const refs = open ? queueCardRefs(open.reason).map((id) => ({ id, state: cardRefState(board, id) })) : [];
  const ageHours = open ? queueAgeHours(open, now) : null;
  const refuse = (why) => ({ stale: false, why, refs, ageHours });
  if (!open) return refuse('нет активной записи');
  if (!refs.length) return refuse('в причине нет ссылок на карточки');
  if (refs.some((r) => r.state === 'unknown')) return refuse('доска не прочитана');
  const live = refs.filter((r) => r.state === 'open');
  if (live.length) return refuse('карточки ещё в работе: ' + live.map((r) => r.id).join(', '));
  if (ageHours == null) return refuse('у записи нет читаемой даты');
  if (ageHours <= staleHours) return refuse(`запись моложе ${staleHours} ч (${ageHours.toFixed(1)} ч)`);
  const refsText = refs.map((r) => `${r.id}: ${REF_LABEL[r.state]}`).join(', ');
  return {
    stale: true,
    why: `все упомянутые карточки закрыты или отсутствуют (${refsText}), запись старше ${staleHours} ч`,
    refs,
    ageHours,
  };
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
  const records = parseQueue(projectFs.existsSync(file) ? projectFs.readFileSync(file, 'utf8') : '');
  return localQueueState({ records, ciStatus, now, headSha });
}

function isMainModule() {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(entry).href;
}

export function main(argv = process.argv.slice(2)) {
  const cmd = argv[0] ?? '';
  const arg = (name) => {
    const i = argv.indexOf('--' + name);
    return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : '';
  };
  const file = arg('file') || LOCAL_QUEUE_FILE;
  const records = parseQueue(projectFs.existsSync(file) ? projectFs.readFileSync(file, 'utf8') : '');
  const author = arg('author') || process.env.AGENT_NAME || 'orchestrator';
  const branch = arg('branch') || poolBranch();
  const ciStatus = readCiStatus({ branch });
  let headSha;
  try { headSha = projectExecFileSync('git', ['rev-parse', '--verify', branch], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null; } catch { headSha = null; }
  const now = new Date();
  const state = localQueueState({ records, ciStatus, now, headSha });
  const isList = cmd === 'list' || cmd === 'status';
  const staleHoursArg = arg('stale-hours');
  const staleHours = staleHoursArg ? Number(staleHoursArg) : DEFAULT_STALE_HOURS;
  if (!Number.isFinite(staleHours) || staleHours <= 0) {
    console.error('--stale-hours: нужно положительное число часов');
    process.exit(2);
  }
  /**
   * Доска для stale-close - только store. Пустая bootstrap-доска (store нет или
   * миграция не отмечена) не доказательство: в ней карточки выглядят отсутствующими,
   * поэтому stale-close остаётся строгим, пока доска не прочитана из store.
   */
  const staleOf = (open) => {
    const info = readBoardSourceSafe();
    const migrated = Boolean(info.board) && info.source === 'store';
    if (!migrated) {
      const why = info.storeError || ('store не мигрирован (нет маркера migration.complete): ' + info.path);
      console.error('предупреждение: доска не читается: ' + why);
    }
    return staleQueueState({ open, board: migrated ? info.board : null, now, staleHours });
  };
  let closeReason = '';

  if (cmd === 'open') {
    const reason = arg('reason');
    if (!reason) { console.error('нужно: open --reason "<почему внешний блокер>"'); process.exit(2); }
    if (state.active) { console.error('локальная очередь уже активна: ' + state.reason); process.exit(1); }
    records.push({ at: now.toISOString(), event: 'open', reason, blocker: arg('blocker') || 'push/ci', author });
  } else if (cmd === 'close') {
    if (!state.active && !records.some((r) => r.event === 'open')) {
      console.error('локальная очередь не открыта'); process.exit(2);
    }
    const green = freshGreenCi({ status: ciStatus, now, headSha });
    const stale = green ? null : staleOf(state.open);
    if (!green && !(stale && stale.stale)) {
      console.error('нельзя закрыть локальную очередь: нужен свежий зелёный CI по ' + (headSha ? branch : 'main') + ' (node scripts/ci-status.mjs)');
      if (stale) console.error('stale-close не сработал: ' + stale.why);
      process.exit(1);
    }
    closeReason = arg('reason') || (green ? 'зелёный CI' : 'stale: ' + stale.why);
    records.push({ at: now.toISOString(), event: 'close', reason: closeReason, author, ...(green ? {} : { stale: true }) });
  } else if (!isList) {
    console.error('команды: open --reason "…" [--blocker push/ci] | close [--reason "…"] [--stale-hours N] | list|status [--stale-hours N]');
    process.exit(2);
  }

  if (!isList) {
    projectFs.mkdirSync(path.dirname(file), { recursive: true });
    projectFs.writeFileSync(file, serializeQueue(records), 'utf8');
    const action = cmd === 'open' ? 'открыта' : 'закрыта' + (closeReason ? ' — ' + closeReason : '');
    console.log('локальная очередь: ' + action + ' (' + file + ')');
  } else {
    for (const r of records) console.log(`${r.event} ${r.at ?? ''} ${r.reason ?? ''}`);
    const openRecord = activeQueue(records);
    if (!openRecord) {
      console.log('локальная очередь: не активна');
    } else {
      console.log(state.active ? `локальная очередь: активна — ${state.reason}` : 'локальная очередь: не активна (зелёный CI), запись open не закрыта');
      const stale = staleOf(openRecord);
      console.log(`  возраст: ${stale.ageHours == null ? '?' : stale.ageHours.toFixed(1) + ' ч'} (stale-порог ${staleHours} ч)`);
      if (stale.refs.length) console.log('  ссылки: ' + stale.refs.map((r) => `${r.id} — ${REF_LABEL[r.state]}`).join(', '));
      console.log('  stale-close: ' + (stale.stale ? 'доступен — ' + stale.why : 'недоступен — ' + stale.why));
    }
  }
}

if (isMainModule()) main();
