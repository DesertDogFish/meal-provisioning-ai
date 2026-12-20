/**
 * k2501: чтение журнала замеров tasks/metrics-raw.jsonl одной точкой.
 *
 * Привязка stage → start: этап принадлежит последнему start своего агента до этапа
 * (start → следующий start этого же агента). Так этапы не путаются между карточками
 * и между заходами одного агента. Раньше эта логика жила внутри metric.mjs, теперь
 * её использует и iteration-close (автосбор гейтов и модели), чтобы числа не расходились.
 */

import fs from 'node:fs';
import path from 'node:path';
import { mainCheckoutRoot } from '../../session-files.mjs';
import { liveTimers } from '../rules/timer-journal.mjs';
import { mainProjectRoot, projectFs, projectRoot } from '../context.mjs';

/** Записи журнала: по строке JSON; битая строка пропускается, а не роняет разбор. */
export function parseRawRecords(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter(Boolean);
}

/**
 * Путь журнала замеров: ОДИН для всех деревьев - главный checkout, где его пишет agent-timer
 * (k2529). В worktree своя копия ветки устаревает и судит живые замеры как закрытые (k3949).
 */
export function metricsRawPath(cwd = projectRoot()) {
  return path.join(mainCheckoutRoot(cwd), 'tasks', 'metrics-raw.jsonl');
}

/**
 * Журнал замеров с источником: записи, путь и mtime. Нет файла - пусто и mtime null,
 * это не падение. Путь и mtime печатает guard, чтобы расхождение источников было видно сразу.
 */
export function readMetricsRawJournal(cwd = projectRoot()) {
  const file = metricsRawPath(cwd);
  try {
    const stat = projectFs.statSync(file);
    return { path: file, mtime: stat.mtime.toISOString(), records: parseRawRecords(projectFs.readFileSync(file, 'utf8')) };
  } catch {
    return { path: file, mtime: null, records: [] };
  }
}

function startsByAgent(records) {
  const map = new Map();
  for (const r of records) {
    if (r.kind !== 'start' || !r.agent) continue;
    if (!map.has(r.agent)) map.set(r.agent, []);
    map.get(r.agent).push({ ts: Date.parse(r.ts), card: r.card });
  }
  for (const list of map.values()) list.sort((a, b) => a.ts - b.ts);
  return map;
}

/**
 * Stage-записи, привязанные к карточке: у записи есть агент, валидное время и секунды > 0,
 * а её владелец (последний start агента) - start этой карточки.
 */
export function stagesForCard(records, card) {
  const starts = startsByAgent(records ?? []);
  const out = [];
  for (const r of records ?? []) {
    if (r.kind !== 'stage' || !r.agent) continue;
    const ts = Date.parse(r.ts);
    const sec = Number(r.sec) || 0;
    if (!Number.isFinite(ts) || sec <= 0) continue;
    let owner = null;
    for (const s of starts.get(r.agent) || []) { if (s.ts <= ts) owner = s; else break; }
    if (!owner || owner.card !== card) continue;
    out.push(r);
  }
  return out;
}

/**
 * Активные агенты на конец журнала: последний start без finish (в порядке журнала).
 * staleMin - тот же порог «замер без движения», что у guard: иначе дашборд считает занятым
 * слот, который гейт уже считает зависшим.
 */
/** Открытые start-записи (без finish) с исходными полями: модель, сложность, оценка. */
export function openStartRecords(records, { staleMin = null, now = Date.now() } = {}) {
  const { started, lastMove } = liveTimers(records);
  const out = [];
  for (const [agent, r] of started) {
    const moved = Date.parse(lastMove.get(agent) || r.ts);
    const minutes = Number.isFinite(moved) ? Math.round((now - moved) / 60000) : 0;
    if (staleMin != null && minutes > staleMin) continue;
    out.push({ ...r, agent, minutes });
  }
  return out;
}

export function activeAgents(records, opts = {}) {
  return openStartRecords(records, opts).map((r) => ({ agent: r.agent, card: r.card, role: r.role || 'coder', minutes: r.minutes }));
}

/**
 * k4086: агенты, которым задание выдано и ещё не закрыто: dispatch-файл новее последнего
 * finish агента и не старше maxAgeMin. Дерево агентов скриптам недоступно, а
 * tmp/dispatch-<агент>.json виден из всех деревьев (main checkout) - это файловый
 * признак «агент работает», по нему drift не считает живой замер мёртвым стартом.
 */
export function dispatchedAgents(records, { tmpDir = path.join(mainProjectRoot(), 'tmp'), now = Date.now(), maxAgeMin = 180 } = {}) {
  const lastFinish = new Map();
  for (const r of records ?? []) {
    if (!r || r.kind !== 'finish' || !r.agent) continue;
    const ts = Date.parse(r.ts ?? '') || 0;
    if (ts > (lastFinish.get(r.agent) || 0)) lastFinish.set(r.agent, ts);
  }
  const out = new Set();
  let files;
  try { files = projectFs.readdirSync(tmpDir); } catch { return out; }
  for (const f of files) {
    const m = /^dispatch-(.+)\.json$/.exec(f);
    if (!m) continue;
    try {
      const d = JSON.parse(projectFs.readFileSync(path.join(tmpDir, f), 'utf8'));
      const at = Date.parse(d.at ?? '') || 0;
      if (!d.agent || !at || at <= (lastFinish.get(d.agent) || 0)) continue;
      if (now - at > maxAgeMin * 60000) continue;
      out.add(d.agent);
    } catch { /* битый dispatch живость не доказывает */ }
  }
  return out;
}

/**
 * Минуты ревью по карточке из finish-записей роли reviewer.
 * work_min честнее total_min (без разгона), но при null берём total.
 * Нет замеров — null, а не 0: «ревью не было» и «ревью было, но не замерено» — разные факты.
 */
export function reviewerMinutesForCard(records, card) {
  let sum = 0;
  let found = false;
  for (const r of records ?? []) {
    if (r.kind !== 'finish' || r.role !== 'reviewer' || r.card !== card) continue;
    const n = Number(r.work_min ?? r.total_min);
    if (!Number.isFinite(n) || n < 0) continue;
    sum += n;
    found = true;
  }
  return found ? Math.round(sum * 10) / 10 : null;
}

/** Последний start карточки (в порядке журнала): модель, бриф, оценка. */
export function lastStartForCard(records, card) {
  let last = null;
  for (const r of records ?? []) if (r.kind === 'start' && r.card === card) last = r;
  return last;
}
