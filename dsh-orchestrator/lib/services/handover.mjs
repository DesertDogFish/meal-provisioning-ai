/**
 * k5931: штатный перехват зависшего потока (handover).
 *
 * Зависший агент не должен стоить сделанной работы: карточка передаётся новому
 * агенту В ТОМ ЖЕ worktree, lease переходит новому владельцу, замеры старого
 * агента закрываются (пауза), новый продолжает работу с сохранением оценки и
 * сложности, незакоммиченные правки остаются на месте, а список файлов/диффа
 * пишется в tmp/handover-<card>.md для нового агента.
 *
 * Модуль не трогает DSH-сессию напрямую: остановку старой сессии делает
 * инструмент/адаптер (ctx.subagents.interrupt). Здесь - состояние store,
 * worktree и lease, поэтому сервис проверяется на временном репозитории без хоста.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import { nextAgentName } from '../agent-lifecycle.mjs';
import { dropLiveAgentsSnapshot } from '../live-agents-snapshot.mjs';
import { mainCheckoutRoot } from '../session-files.mjs';
import {
  acquireLease, isLeaseLive, leaseFileIn, normalizeWorktree, readLeases, releaseLease,
} from '../worktree-lease.mjs';

/** Дефолт настройки agents.stallMin: сколько минут тишины считать зависанием. */
export const DEFAULT_STALL_MIN = 20;

/** Коды отказа сервиса перехвата (инструмент переводит их в SpawnToolError). */
export const HANDOVER_ERROR_CODES = Object.freeze({
  CARD_NOT_FOUND: 'CARD_NOT_FOUND',
  CARD_NOT_ACTIVE: 'CARD_NOT_ACTIVE',
  NO_ACTIVE_AGENT: 'NO_ACTIVE_AGENT',
  HANDOVER_SELF: 'HANDOVER_SELF',
  AGENT_BUSY: 'AGENT_BUSY',
  WORKTREE_NOT_FOUND: 'WORKTREE_NOT_FOUND',
  WORKTREE_BUSY: 'WORKTREE_BUSY',
});

export class HandoverError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'HandoverError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new HandoverError(code, message);
};

const toDate = (now) => (now instanceof Date ? now : new Date(now));
const iso = (now) => toDate(now).toISOString();

/** Значение настройки из объекта/репозитория настроек store. */
function settingOf(store, settings, key, fallback) {
  if (settings && typeof settings === 'object' && Object.hasOwn(settings, key)) {
    const value = settings[key];
    return value === undefined || value === null ? fallback : value;
  }
  if (settings && typeof settings.get === 'function') {
    const value = settings.get(key, fallback);
    return value === undefined || value === null ? fallback : value;
  }
  const value = store?.settings?.get?.(key, fallback);
  return value === undefined || value === null ? fallback : value;
}

/** Порог зависания agents.stallMin: целое > 0, мусор - дефолт. */
export function stallMinOf(store, settings = null) {
  const raw = Number(settingOf(store, settings, 'agents.stallMin', DEFAULT_STALL_MIN));
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULT_STALL_MIN;
}

/** git-вызов без shell: возвращает stdout или null при ошибке. */
function gitRun(args, cwd) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

/** Файл lease общего git-каталога проекта; null, если root не git-репозиторий. */
export function resolveLeaseFile(root) {
  if (typeof root !== 'string' || !root.trim()) return null;
  try {
    const main = path.resolve(mainCheckoutRoot(root));
    const common = execFileSync('git', ['rev-parse', '--git-common-dir'], {
      cwd: main, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (!common) return null;
    return leaseFileIn(path.resolve(main, common));
  } catch {
    return null;
  }
}

/** Разбор git status --porcelain=v1 -z: пары новых/старых имён для переименований. */
export function parsePorcelainZ(text) {
  const parts = String(text ?? '').split('\0');
  const files = [];
  for (let i = 0; i < parts.length; i += 1) {
    const entry = parts[i];
    if (!entry || entry.length < 4) continue;
    const xy = entry.slice(0, 2);
    const filePath = entry.slice(3);
    if (/[RC]/.test(xy)) i += 1;
    files.push({ status: xy.trim() || xy, path: filePath });
  }
  return files;
}

function statMtimeMs(file) {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return null;
  }
}

/**
 * Состояние worktree: ветка, изменённые/неотслеживаемые файлы, время последнего
 * изменения файлов (max mtime по изменённым файлам), diff --stat и патч (с ограничением).
 */
export function worktreeStatus(worktree, { patchLimit = 20000 } = {}) {
  const dir = path.resolve(String(worktree ?? ''));
  if (!String(worktree ?? '').trim() || !fs.existsSync(dir)) {
    return {
      ok: false, path: dir, branch: null, files: [], lastChangeAt: null,
      lastChangeMs: null, lastCommitAt: null, diffStat: '', diff: '',
    };
  }
  const statusText = gitRun(['status', '--porcelain=v1', '-z', '-uall'], dir);
  const files = statusText === null ? [] : parsePorcelainZ(statusText);
  let lastChangeMs = null;
  for (const file of files) {
    const ms = statMtimeMs(path.join(dir, file.path));
    if (ms !== null && (lastChangeMs === null || ms > lastChangeMs)) {
      file.mtimeAt = new Date(ms).toISOString();
      lastChangeMs = ms;
    }
  }
  const branchRaw = gitRun(['rev-parse', '--abbrev-ref', 'HEAD'], dir);
  const branch = branchRaw === null ? null : branchRaw.trim() || null;
  const commitRaw = gitRun(['log', '-1', '--format=%cI'], dir);
  const lastCommitAt = commitRaw === null ? null : commitRaw.trim() || null;
  const commitMs = lastCommitAt ? Date.parse(lastCommitAt) : NaN;
  const lastCommitMs = Number.isFinite(commitMs) ? commitMs : null;
  const hasHead = gitRun(['rev-parse', '--verify', '--quiet', 'HEAD'], dir) !== null;
  let diffStat = '';
  let diff = '';
  if (hasHead) {
    diffStat = (gitRun(['diff', '--stat', 'HEAD'], dir) ?? '').trim();
    const rawDiff = gitRun(['diff', '--no-color', 'HEAD'], dir) ?? '';
    diff = rawDiff.length > patchLimit ? rawDiff.slice(0, patchLimit) + '\n… (патч обрезан)\n' : rawDiff;
  }
  return {
    ok: true, path: dir, branch, files, lastChangeAt: lastChangeMs === null ? null : new Date(lastChangeMs).toISOString(),
    lastChangeMs, lastCommitAt, lastCommitMs, diffStat, diff,
  };
}

/** Найти worktree агента по lease (приоритет - карточка), либо null. */
function findAgentLease(leases, agent, cardId) {
  const own = (leases ?? []).filter((lease) => lease && lease.owner === agent);
  if (!own.length) return null;
  const sameCard = own.filter((lease) => lease.card === cardId);
  const pool = sameCard.length ? sameCard : own;
  return [...pool].sort((a, b) => Date.parse(b.heartbeat ?? '') - Date.parse(a.heartbeat ?? ''))[0] ?? null;
}

function isClosedColumn(store, card) {
  if (card.columnId === 'done' || card.columnId === 'archive') return true;
  const title = String(store.columns?.get?.(card.columnId)?.title ?? store.columns?.list?.().find((c) => c.id === card.columnId)?.title ?? '').trim().toLowerCase();
  return title === 'done' || title === 'archive';
}

function latestMs(values) {
  let best = null;
  for (const value of values) {
    if (value === null || value === undefined || value === '') continue;
    const ms = typeof value === 'number' ? value : Date.parse(String(value));
    if (Number.isFinite(ms) && (best === null || ms > best)) best = ms;
  }
  return best;
}

/**
 * Зависшие агенты: карточка в работе (running, не Done), у агента нет ни одного
 * признака активности дольше agents.stallMin минут: событий/действий/замера,
 * изменения файлов его worktree. Пауза/стоп (board.stop, статус карточки
 * suspended/blocked/waiting/failed) и retired/dead агенты зависшими не считаются.
 */
export function detectStalled({ store, now = new Date(), settings = null, leases = null, leaseFile = null, stallMin = null } = {}) {
  if (!store) throw new TypeError('detectStalled.store: хранилище обязательно');
  if (typeof store.agents?.listActive !== 'function' || typeof store.cards?.list !== 'function') return [];
  const at = toDate(now);
  const nowMs = at.getTime();
  if (!Number.isFinite(nowMs)) throw new TypeError('detectStalled.now: дата не разобрана');
  if (settingOf(store, settings, 'board.stop', false) === true) return [];
  const threshold = Number.isFinite(Number(stallMin)) && Number(stallMin) > 0 ? Math.floor(Number(stallMin)) : stallMinOf(store, settings);
  const allLeases = Array.isArray(leases) ? leases : (leaseFile ? readLeases(leaseFile) : []);
  const cards = store.cards.list();
  const out = [];
  for (const agent of store.agents.listActive()) {
    if (agent.status === 'dead') continue;
    const card = cards.find((item) => item.currentAgent === agent.name && !isClosedColumn(store, item));
    if (!card) continue;
    if (card.status !== 'running') continue;
    const eventsByAgent = typeof store.events?.list === 'function'
      ? store.events.list({ agent: agent.name, limit: 1 })
      : [];
    const eventsByCard = typeof store.events?.list === 'function'
      ? store.events.list({ cardId: card.id, limit: 50 }).filter((event) => event.agent === agent.name)
      : [];
    const lastEvent = latestMs([eventsByAgent[0]?.ts, ...eventsByCard.map((e) => e.ts)]);
    const measurements = typeof store.measurements?.list === 'function'
      ? store.measurements.list({ agent: agent.name, limit: 50 })
      : [];
    const lease = findAgentLease(allLeases, agent.name, card.id);
    const wt = lease?.worktree ? worktreeStatus(lease.worktree) : null;
    const worktreeMs = wt?.ok ? latestMs([wt.lastChangeMs]) : null;
    const lastActivityMs = latestMs([
      agent.lastActionAt, agent.lastSeenAt, lastEvent, card.updatedAt,
      ...measurements.map((m) => m.startTs), ...measurements.map((m) => m.finishTs),
      worktreeMs,
    ]);
    if (lastActivityMs === null) continue;
    const idleMin = Math.max(0, (nowMs - lastActivityMs) / 60000);
    if (idleMin < threshold) continue;
    const minutes = Math.floor(idleMin);
    out.push({
      agent: agent.name,
      cardId: card.id,
      model: agent.model ?? card.currentModel ?? null,
      worktree: lease?.worktree ?? wt?.path ?? null,
      branch: wt?.branch ?? null,
      stallMin: threshold,
      stallMinutes: minutes,
      minutes,
      lastActivityAt: new Date(lastActivityMs).toISOString(),
      lastEventAt: lastEvent === null ? null : new Date(lastEvent).toISOString(),
      lastFileChangeAt: worktreeMs === null ? null : new Date(worktreeMs).toISOString(),
      files: wt?.files?.map((f) => f.path) ?? [],
      reason: 'no_activity_files_report',
    });
  }
  return out;
}

/** Имя нового агента для перехвата: следующий суффикс после старого/живущих имён. */
export function nextHandoverAgentName(oldAgent, existingNames = []) {
  return nextAgentName(oldAgent, existingNames);
}

/**
 * k5931: закрыть в legacy-журнале tasks/metrics-raw.jsonl открытые start-записи старого
 * агента finish-записью (с тем же start_ts). Иначе guard/drift после перехвата видел бы
 * старый start мёртвым стартом. Нет файла/записей - 0; ошибка файла не роняет handover.
 */
function closeLegacyRawStarts({ root, agent, cardId, nowIso, model = null }) {
  if (typeof root !== 'string' || !root.trim()) return 0;
  const file = path.join(path.resolve(root), 'tasks', 'metrics-raw.jsonl');
  if (!fs.existsSync(file)) return 0;
  const text = fs.readFileSync(file, 'utf8');
  const records = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { records.push(JSON.parse(line)); } catch { /* битая строка не мешает закрыть известные старты */ }
  }
  const open = [];
  for (const record of records) {
    if (!record || typeof record !== 'object') continue;
    if (record.kind === 'start' && record.agent === agent) {
      open.push(record);
    } else if (record.kind === 'finish') {
      if (record.start_ts) {
        const index = open.findIndex((start) => start.ts === record.start_ts);
        if (index >= 0) open.splice(index, 1);
      } else if (record.agent === agent) {
        const index = open.findIndex((start) => record.card && start.card === record.card);
        if (index >= 0) open.splice(index, 1);
        else if (open.length) open.pop();
      }
    }
  }
  if (!open.length) return 0;
  const nowMs = Date.parse(nowIso);
  const additions = open.map((start) => {
    const startMs = Date.parse(start.ts ?? '');
    const minutes = Number.isFinite(startMs) && Number.isFinite(nowMs)
      ? Math.max(0, Math.round(((nowMs - startMs) / 60000) * 10) / 10) : null;
    const record = {
      kind: 'finish', ts: nowIso, start_ts: start.ts, agent, card: start.card ?? cardId,
    };
    if (start.role) record.role = start.role;
    if (minutes !== null) { record.total_min = minutes; record.work_min = minutes; }
    if (start.estimate_min !== undefined && start.estimate_min !== null) record.estimate_min = start.estimate_min;
    if (start.complexity !== undefined && start.complexity !== null) record.complexity = start.complexity;
    if (start.model ?? model) record.model = start.model ?? model;
    return record;
  });
  const separator = text && !text.endsWith('\n') ? '\n' : '';
  fs.appendFileSync(file, separator + additions.map((record) => JSON.stringify(record)).join('\n') + '\n', 'utf8');
  return additions.length;
}

function handoverText({
  card, fromAgent, toAgent, reason, worktree, branch, status, now, wipCommit, stopSession,
}) {
  const files = status.files ?? [];
  const fence = String.fromCharCode(96).repeat(3);
  const lines = [
    '# Перехват карточки ' + card.id + ' — ' + (card.title || ''),
    '',
    '- время: ' + iso(now),
    '- карточка: ' + card.id + ' · колонка ' + card.columnId + ' · статус ' + (card.status ?? '?'),
    '- было → стало: ' + fromAgent + ' → ' + toAgent,
    '- причина: ' + (reason || 'не указана'),
    '- worktree: ' + (worktree || '—') + (branch ? ' (ветка ' + branch + ')' : ''),
    '- незакоммиченные правки сохранены на месте: ' + files.length + ' файл(ов)',
  ];
  if (wipCommit) lines.push('- WIP-коммит: ' + wipCommit);
  if (stopSession) lines.push('- старая сессия останавливается (interrupt/cancel)');
  lines.push('', '## Изменённые файлы', '');
  if (files.length) {
    for (const file of files) lines.push('- ' + file.path + ' (' + file.status + (file.mtimeAt ? ', ' + file.mtimeAt : '') + ')');
  } else {
    lines.push('- изменённых файлов нет');
  }
  if (status.diffStat) lines.push('', '## diff --stat', '', fence, status.diffStat, fence);
  if (status.diff) lines.push('', '## diff', '', fence + 'diff', status.diff.replaceAll(fence, '+++'), fence);
  lines.push(
    '',
    '## Что делать новому агенту',
    '',
    '- работай в ТОМ ЖЕ worktree и ветке; не создавай новый worktree и не переключай ветку;',
    '- правки уже на месте — проверь git status/diff и продолжай с места остановки;',
    '- старый агент остановлен и выведен (retired): его события/выводы только для контекста;',
    '- перед сдачей прогони проверки и закоммить срез в эту же ветку.',
    '',
  );
  return lines.join('\n');
}

/**
 * Перехватить карточку у зависшего агента и передать её новому в том же worktree.
 *
 * Состояние store меняется одной транзакцией: старые открытые замеры старого
 * агента закрываются (finishTs = now, этапы и оценка/сложность сохраняются),
 * открывается один замер нового агента с той же оценкой/сложностью, карточка
 * переводится на нового агента, старый помечается retired, lease worktree
 * переходит новому. Права/незакоммиченные файлы не трогаются (кроме
 * опционального WIP-коммита wipCommit=true).
 */
export function handover({
  store, cardId, toAgent = null, reason = null, worktree = null, leaseFile = null, root = null,
  now = new Date(), model = null, actor = 'lead', rulesVersion = '', wipCommit = false,
  stopSession = false,
} = {}) {
  if (!store?.cards?.get || !store?.cards?.update || !store?.agents?.register || !store?.events?.append) {
    throw new TypeError('handover.store: нужен открытый store (cards, agents, events)');
  }
  const card = typeof cardId === 'string' && cardId.trim() ? store.cards.get(cardId) : null;
  if (!card) fail(HANDOVER_ERROR_CODES.CARD_NOT_FOUND, 'agent_handover.card: карточка «' + cardId + '» не найдена');
  if (isClosedColumn(store, card)) fail(HANDOVER_ERROR_CODES.CARD_NOT_ACTIVE, 'agent_handover: карточка ' + card.id + ' уже закрыта (' + card.columnId + ')');
  const oldAgentName = card.currentAgent;
  if (typeof oldAgentName !== 'string' || !oldAgentName.trim()) {
    fail(HANDOVER_ERROR_CODES.NO_ACTIVE_AGENT, 'agent_handover: у карточки ' + card.id + ' нет текущего агента для перехвата');
  }
  const oldAgent = store.agents.get(oldAgentName);
  if (oldAgent?.retiredAt) {
    fail(HANDOVER_ERROR_CODES.NO_ACTIVE_AGENT, 'agent_handover: агент ' + oldAgentName + ' уже выведен (retired)');
  }
  const at = toDate(now);
  const atIso = iso(at);
  const wanted = typeof toAgent === 'string' && toAgent.trim() ? toAgent.trim() : null;
  const newAgentName = wanted ?? nextHandoverAgentName(oldAgentName, store.agents.list().map((a) => a.name));
  if (newAgentName === oldAgentName) fail(HANDOVER_ERROR_CODES.HANDOVER_SELF, 'agent_handover: новый агент совпадает со старым (' + newAgentName + ')');
  const existingNew = store.agents.get(newAgentName);
  const busyCard = store.cards.list().find((c) => c.id !== card.id && c.currentAgent === newAgentName && !isClosedColumn(store, c) && c.status === 'running');
  const busyMeasurement = typeof store.measurements?.list === 'function'
    ? store.measurements.list({ agent: newAgentName, open: true, limit: 100 }).some((m) => m.cardId !== card.id)
    : false;
  if (busyCard || busyMeasurement) {
    fail(HANDOVER_ERROR_CODES.AGENT_BUSY, 'agent_handover: агент ' + newAgentName + ' уже занят' + (busyCard ? ' карточкой ' + busyCard.id : ' открытым замером'));
  }
  const newModel = (typeof model === 'string' && model.trim() ? model.trim() : null) ?? oldAgent?.model ?? card.currentModel ?? null;
  const baseName = oldAgent?.baseName ?? (String(oldAgentName).replace(/-\d+$/, '') || String(oldAgentName));

  const leasePath = leaseFile || resolveLeaseFile(root);
  const leases = leasePath ? readLeases(leasePath) : [];
  const lease = worktree
    ? leases.find((item) => normalizeWorktree(item.worktree) === normalizeWorktree(path.resolve(worktree))) ?? null
    : findAgentLease(leases, oldAgentName, card.id);
  const targetWorktree = worktree ? path.resolve(worktree) : lease?.worktree ?? null;
  if (!targetWorktree) {
    fail(HANDOVER_ERROR_CODES.WORKTREE_NOT_FOUND, 'agent_handover: не найден worktree агента ' + oldAgentName + ' (укажи worktree или lease)');
  }
  if (!fs.existsSync(targetWorktree)) {
    fail(HANDOVER_ERROR_CODES.WORKTREE_NOT_FOUND, 'agent_handover: worktree не существует: ' + targetWorktree);
  }
  if (lease && lease.owner !== oldAgentName && isLeaseLive(lease, at) && lease.owner !== newAgentName) {
    fail(HANDOVER_ERROR_CODES.WORKTREE_BUSY, 'agent_handover: worktree ' + targetWorktree + ' занят владельцем ' + lease.owner);
  }

  const status = worktreeStatus(targetWorktree);
  const warnings = [];
  let wipCommitSha = null;
  if (wipCommit === true && status.files.length) {
    const add = gitRun(['add', '-A'], targetWorktree);
    const message = 'chore(' + card.id + '): wip handover from ' + oldAgentName;
    const commit = add === null ? null : gitRun(['commit', '-m', message], targetWorktree);
    if (commit === null) {
      warnings.push('WIP-коммит не создан (git add/commit отказал); правки остались на месте');
    } else {
      const head = gitRun(['rev-parse', 'HEAD'], targetWorktree);
      wipCommitSha = head === null ? null : head.trim() || null;
    }
  }

  const text = handoverText({
    card, fromAgent: oldAgentName, toAgent: newAgentName, reason, worktree: targetWorktree,
    branch: status.branch, status, now: at, wipCommit: wipCommitSha, stopSession,
  });
  let handoverFile = null;
  if (typeof root === 'string' && root.trim()) {
    try {
      const dir = path.join(path.resolve(root), 'tmp');
      fs.mkdirSync(dir, { recursive: true });
      const safeCard = String(card.id).replace(/[^\w.-]+/g, '_');
      handoverFile = path.join(dir, 'handover-' + safeCard + '.md');
      fs.writeFileSync(handoverFile, text, 'utf8');
    } catch (error) {
      warnings.push('handover-файл не записан: ' + (error?.message ?? error));
      handoverFile = null;
    }
  }

  let closedMeasurementIds = [];
  let measurementId = null;
  let event = null;
  let transferredLease = null;
  store.transaction(() => {
    const openOld = typeof store.measurements?.list === 'function'
      ? store.measurements.list({ agent: oldAgentName, open: true, limit: 1000 })
      : [];
    const allOld = typeof store.measurements?.list === 'function'
      ? store.measurements.list({ agent: oldAgentName, limit: 50 })
      : [];
    const reference = allOld.find((m) => m.cardId === card.id) ?? allOld[0] ?? null;
    for (const measurement of openOld) {
      store.measurements.finish(measurement.id, { finishTs: atIso });
      closedMeasurementIds.push(measurement.id);
    }
    if (existingNew?.retiredAt && typeof store.agents.revive === 'function') store.agents.revive(newAgentName);
    store.agents.register({ name: newAgentName, baseName, model: newModel, createdAt: atIso });
    const estimateMin = card.estimateMin ?? reference?.estimateMin ?? null;
    const complexity = card.complexity ?? reference?.complexity ?? null;
    let continued = null;
    if (typeof store.measurements?.continueForHandover === 'function') {
      continued = store.measurements.continueForHandover({
        cardId: card.id, agent: newAgentName, model: newModel, startTs: atIso,
        estimateMin, complexity, closedMeasurementIds: [...closedMeasurementIds],
      });
    } else if (typeof store.measurements?.add === 'function') {
      const alreadyOpen = store.measurements.list({ agent: newAgentName, open: true, limit: 100 });
      continued = alreadyOpen.find((m) => m.cardId === card.id) ?? store.measurements.add({
        cardId: card.id, agent: newAgentName, model: newModel, startTs: atIso,
        estimateMin, complexity, stages: [], stagesSource: 'agent',
      });
    }
    measurementId = continued?.id ?? continued?.measurementId ?? null;
    store.cards.update(card.id, { currentAgent: newAgentName, currentModel: newModel, status: 'running' });
    store.agents.retire(oldAgentName, atIso);
    if (leasePath) {
      if (lease) releaseLease({ file: leasePath, worktree: targetWorktree, owner: lease.owner });
      else releaseLease({ file: leasePath, worktree: targetWorktree, owner: oldAgentName });
      const acquired = acquireLease({ file: leasePath, worktree: targetWorktree, owner: newAgentName, card: card.id, now: at });
      if (!acquired.ok) {
        throw new HandoverError(HANDOVER_ERROR_CODES.WORKTREE_BUSY, 'agent_handover: lease worktree не передан: ' + (acquired.conflict?.owner ?? '?'));
      }
      transferredLease = acquired.lease;
    }
    event = store.events.append({
      kind: 'agent_handover',
      ts: atIso,
      cardId: card.id,
      agent: newAgentName,
      model: newModel,
      actor,
      rulesVersion,
      payload: {
        fromAgent: oldAgentName,
        toAgent: newAgentName,
        reason: typeof reason === 'string' && reason.trim() ? reason.trim() : null,
        worktree: targetWorktree,
        branch: status.branch,
        files: status.files.map((file) => file.path),
        closedMeasurementIds,
        measurementId,
        handoverFile,
        wipCommit: wipCommitSha,
        stopSession: stopSession === true,
        model: newModel,
      },
    });
  });

  let legacyRawClosed = 0;
  if (typeof root === 'string' && root.trim()) {
    try { legacyRawClosed = closeLegacyRawStarts({ root, agent: oldAgentName, cardId: card.id, nowIso: atIso, model: newModel }); } catch (error) {
      warnings.push('metrics-raw: старый старт не закрыт - ' + (error?.message ?? error));
    }
    try { dropLiveAgentsSnapshot({ root, names: [oldAgentName], now: at.getTime() }); } catch { /* снимок обновится тиком */ }
  }

  return {
    ok: true,
    legacyRawClosed,
    cardId: card.id,
    fromAgent: oldAgentName,
    toAgent: newAgentName,
    model: newModel,
    worktree: targetWorktree,
    branch: status.branch,
    files: status.files.map((file) => file.path),
    changedFiles: status.files,
    diffStat: status.diffStat,
    handoverFile,
    handoverText: text,
    closedMeasurementIds,
    measurementId,
    lease: transferredLease,
    wipCommit: wipCommitSha,
    warnings,
    eventId: event?.id ?? null,
  };
}
