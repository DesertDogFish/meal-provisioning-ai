#!/usr/bin/env node
/**
 * k4670: гигиена tmp/ - TTL-очистка эфемерного рантайма.
 *
 *   node scripts/tmp-clean.mjs                 # старше 24 ч, живое не трогает
 *   node scripts/tmp-clean.mjs --dry-run       # только показать, ничего не удаляет
 *   node scripts/tmp-clean.mjs --hours 48      # свой TTL
 *   node scripts/tmp-clean.mjs --all           # без TTL: всё, кроме живого и зарезервированного
 *
 * Живое = открытый замер (start без finish), активный dispatch или живой worktree-lease:
 * их файлы (dispatch-<agent>.json, brief-<agent>.md, task-<agent>.md, spawned-<agent>.json
 * и всё, на что ссылается dispatch) не удаляются. Свежесть - по mtime, принадлежность -
 * по dispatch-файлам и журналу замеров (readMetricsRawJournal).
 *
 * Файлы в подкаталогах тоже чистятся: удаляются только файлы, каталоги остаются.
 */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { execSync } from 'node:child_process';

import { dispatchedAgents, readMetricsRawJournal } from './metrics-raw.mjs';
import { mainCheckoutRoot } from '../../session-files.mjs';
import { isLeaseLive, leaseFileIn, readLeases } from '../../worktree-lease.mjs';
import { liveTimers } from '../rules/timer-journal.mjs';
import { projectExecSync, projectFs } from '../context.mjs';

/** TTL по умолчанию, часы: сутки - мусор старше этого уже не нужен. */
export const TTL_HOURS = 24;
/** Порог предупреждения guard, МБ: tmp больше - пора чистить. */
export const TMP_WARN_MB = 200;
/** Имена, которые не удаляем: замок стенда и файлы, на которые смотрит guard. */
export const RESERVED_NAMES = /^(stand-lock|kanban-valid-backup|owner-approvals)/;
const AGENT_FILE = /^(?:dispatch|brief|task|spawned)-(.+?)(?:\.json|\.md)$/;

/** Живые агенты: открытые замеры + активные dispatch + живые lease. */
export function liveAgents({ records = [], leases = [], dispatchDir = null, now = new Date() } = {}) {
  const agents = new Set(liveTimers(records).started.keys());
  if (dispatchDir) for (const a of dispatchedAgents(records, { tmpDir: dispatchDir, now: now.getTime() })) agents.add(a);
  for (const l of leases ?? []) if (l?.owner && isLeaseLive(l, now)) agents.add(l.owner);
  return agents;
}

/**
 * Файл принадлежит живому агенту. Имена расходятся суффиксами запусков и TTL-пересоздания
 * (coder-1k, coder-1-2), поэтому сравниваем слот: точное имя или продолжение через дефис.
 */
function reservedForAgent(name, agents) {
  const m = AGENT_FILE.exec(name);
  if (!m) return false;
  const agent = m[1];
  for (const live of agents) {
    if (agent === live || agent.startsWith(live + '-') || live.startsWith(agent + '-')) return true;
  }
  return false;
}

/** Файлы, на которые ссылается dispatch живого агента (бриф, задание): их удалять нельзя. */
function liveDispatchRefs(dispatchDir, agents) {
  const refs = new Set();
  let files;
  try { files = projectFs.readdirSync(dispatchDir).filter((f) => /^dispatch-.*\.json$/.test(f)); } catch { return refs; }
  for (const f of files) {
    const agent = /^dispatch-(.+)\.json$/.exec(f)?.[1];
    if (!agent || !agents.has(agent)) continue;
    try {
      const d = JSON.parse(projectFs.readFileSync(path.join(dispatchDir, f), 'utf8'));
      for (const key of ['brief', 'task', 'prompt', 'out']) {
        const v = d?.[key];
        if (typeof v === 'string' && v.trim()) refs.add(path.basename(v.replace(/\\/g, '/')));
      }
    } catch { /* битый dispatch живость не доказывает */ }
  }
  return refs;
}

/** Все файлы дерева (каталоги не возвращаются). */
function walk(dir) {
  const out = [];
  let entries;
  try { entries = projectFs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (e.isFile()) out.push(p);
  }
  return out;
}

/** Зарезервировано по имени/пути, независимо от возраста. */
function reservedName(file) {
  const name = path.basename(file);
  if (RESERVED_NAMES.test(name)) return 'зарезервирован';
  if (file.split(/[\\/]/).includes('flow')) return 'флоу карточки';
  return null;
}

/**
 * Очистка tmp: удаляет файлы старше hours (или все при all), кроме живых и зарезервированных.
 * dryRun только считает. Возвращает { files, scannedBytes, removed, kept, bytes }.
 */
export function cleanTmp({
  dir = 'tmp', hours = TTL_HOURS, all = false, dryRun = false,
  now = Date.now(), records = [], leases = [], dispatchDir = null,
} = {}) {
  const agents = liveAgents({ records, leases, dispatchDir: dispatchDir ?? dir, now: new Date(now) });
  const refs = liveDispatchRefs(dispatchDir ?? dir, agents);
  const ttlMs = hours * 3600 * 1000;
  const files = walk(dir);
  const removed = [];
  const kept = [];
  let scannedBytes = 0;
  let bytes = 0;
  for (const file of files) {
    let st;
    try { st = projectFs.statSync(file); } catch { continue; }
    scannedBytes += st.size;
    const name = path.basename(file);
    if (!all && now - st.mtimeMs <= ttlMs) { kept.push({ file: name, reason: 'свежий' }); continue; }
    const reserved = reservedName(file);
    if (reserved) { kept.push({ file: name, reason: reserved }); continue; }
    if (reservedForAgent(name, agents) || refs.has(name)) { kept.push({ file: name, reason: 'живой замер/dispatch' }); continue; }
    if (!dryRun) {
      try { projectFs.unlinkSync(file); } catch (e) { kept.push({ file: name, reason: 'не удалился: ' + (e.code || e.message) }); continue; }
    }
    removed.push({ file, bytes: st.size });
    bytes += st.size;
  }
  return { dir, files: files.length, scannedBytes, removed, kept, bytes, dryRun, hours, all };
}

const mb = (bytes) => Math.round((bytes / (1024 * 1024)) * 10) / 10;

/** Строка отчёта tmp-clean: что сделано и почему что-то оставлено. */
export function formatClean(r) {
  const reasons = {};
  for (const k of r.kept) reasons[k.reason] = (reasons[k.reason] || 0) + 1;
  const keptLine = Object.entries(reasons).map(([k, n]) => k + ': ' + n).join(' · ');
  const ttl = r.all ? 'TTL нет (--all)' : 'TTL ' + r.hours + ' ч';
  const action = r.dryRun ? 'будет удалено' : 'удалено';
  return [
    'tmp-clean' + (r.dryRun ? ' (dry-run)' : '') + ': файлов ' + r.files + ', ' + mb(r.scannedBytes) + ' МБ; ' + ttl,
    action + ': ' + r.removed.length + ' файлов (' + mb(r.bytes) + ' МБ)' + (keptLine ? ' · оставлено: ' + keptLine : ''),
  ].join('\n');
}

/**
 * Предупреждение guard: tmp больше maxMb или в нём есть файлы старше hours.
 * Возвращает { note: null } для чистого tmp - предупреждение не «на всякий случай».
 */
export function tmpHygiene({ dir = 'tmp', hours = TTL_HOURS, maxMb = TMP_WARN_MB, now = Date.now() } = {}) {
  const files = walk(dir);
  if (!files.length) return { note: null, sizeMb: 0, files: 0, old: 0 };
  const ttlMs = hours * 3600 * 1000;
  let bytes = 0;
  let old = 0;
  for (const file of files) {
    try {
      const st = projectFs.statSync(file);
      bytes += st.size;
      if (now - st.mtimeMs > ttlMs) old++;
    } catch { /* файл исчез между обходом и stat - не считаем */ }
  }
  const sizeMb = mb(bytes);
  const reasons = [];
  if (sizeMb > maxMb) reasons.push(sizeMb + ' МБ > ' + maxMb + ' МБ');
  if (old) reasons.push(old + ' шт. старше ' + hours + ' ч');
  if (!reasons.length) return { note: null, sizeMb, files: files.length, old };
  return { note: 'tmp: ' + reasons.join(' и ') + ' - почисти: node scripts/tmp-clean.mjs', sizeMb, files: files.length, old };
}

function isMainModule() {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(entry).href;
}

export function main(argv = process.argv.slice(2)) {
  const val = (name) => {
    const i = argv.indexOf('--' + name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const hoursRaw = val('hours');
  const hours = hoursRaw === undefined ? TTL_HOURS : Number(hoursRaw);
  if (!Number.isFinite(hours) || hours <= 0) {
    console.error('--hours: положительное число часов');
    process.exit(2);
  }
  let records = [];
  try { records = readMetricsRawJournal().records; } catch { /* журнала нет - живых замеров нет */ }
  let leases = [];
  try {
    const common = projectExecSync('git rev-parse --git-common-dir', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    leases = readLeases(leaseFileIn(path.resolve(common)));
  } catch { /* вне git - lease нет */ }
  const result = cleanTmp({
    hours,
    all: argv.includes('--all'),
    dryRun: argv.includes('--dry-run'),
    records,
    leases,
    dispatchDir: path.join(mainCheckoutRoot(), 'tmp'),
  });
  console.log(formatClean(result));
}

if (isMainModule()) main();
