/**
 * CI-резерв: пул встал (CI красный / пул кончился) - временно расширяемся на размер пула
 * под CI-only карточки. Расширение не по памяти, а записью в журнал tasks/ci-reserve.jsonl:
 *   { "at": "<ISO>", "card": "k####", "reason": "почему CI-only", "releasedAt": "<ISO>" }
 *
 * guard проверяет: активных резервов не больше размера пула; резерв не висит на карточке
 * вне In Progress (после зелёного CI его закрывают); резерв только под CI/гейт-починку.
 * CLI (тот же файл):
 *   node scripts/lib/ci-reserve.mjs open --card k1 --reason "красный CI: job lint"
 *   node scripts/lib/ci-reserve.mjs close --card k1
 *   node scripts/lib/ci-reserve.mjs list
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { isCiGateRepairCard } from './process-card.mjs';
import { projectFs } from '../context.mjs';

export const CI_RESERVE_FILE = 'tasks/ci-reserve.jsonl';

/** Строки журнала: битые строки не роняют guard, а не считаются резервом. */
export function parseReserve(text = '') {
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

/**
 * k5954: настройка pool.ciReserve -> действующая конфигурация резерва.
 * enabled=false выключает расширение (лимит 0), journal задаёт путь журнала.
 */
export function ciReserveConfig(raw) {
  const cfg = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const journal = typeof cfg.journal === 'string' && cfg.journal.trim() ? cfg.journal.trim() : CI_RESERVE_FILE;
  const extra = typeof cfg.extra === 'string' && cfg.extra.trim() ? cfg.extra.trim() : 'pool.size';
  return { enabled: cfg.enabled !== false, journal, extra };
}

/** Сколько карточек можно добавить сверх пула: ровно размер пула (0 - резерв выключен). */
export function reserveLimit(pool = {}, reserve = {}) {
  if (reserve?.enabled === false) return 0;
  const size = Number(pool?.size);
  return Number.isFinite(size) && size > 0 ? Math.floor(size) : 0;
}

/**
 * k3964: потолок «сверх пула» - одна точка правила для guard (уже случившееся)
 * и spawn-guard (старт до этого). Сверх пула можно взять ровно reserveMax карточек:
 * excess > reserveMax - превышение.
 */
export function poolOverflow({ inProgress = 0, poolSize = 0, reserve = {} } = {}) {
  const size = Number(poolSize);
  const total = Number(inProgress);
  const base = Number.isFinite(size) && size > 0 ? size : 0;
  const count = Number.isFinite(total) && total > 0 ? total : 0;
  const excess = Math.max(0, count - base);
  const reserveMax = reserveLimit({ size: base }, reserve);
  return { excess, reserveMax, over: excess > reserveMax };
}

/** Открытые резервы: запись без releasedAt. */
export function activeReserve(records = []) {
  return (records ?? []).filter((r) => r && r.card && !r.releasedAt);
}

/** Сериализация журнала: по строке JSON на запись. */
export function serializeReserve(records = []) {
  return records.map((r) => JSON.stringify(r)).join('\n') + (records.length ? '\n' : '');
}

/** Проверки журнала для guard: [{rule,text,fix}] */
export function reserveProblems({ records = [], cards = [], pool = {}, reserve = {} } = {}) {
  const problems = [];
  const active = activeReserve(records);
  const limit = reserveLimit(pool, reserve);
  if (active.length > limit) {
    problems.push({ rule: 'CI-резерв', text: `активных CI-резервов ${active.length} > размера пула ${limit}`, fix: 'закрой лишние резервы: node scripts/lib/ci-reserve.mjs close --card <id>' });
  }
  const inProgress = new Set((cards ?? []).filter((c) => c && c.columnId === 'c2').map((c) => c.id));
  const seen = new Map();
  for (const r of active) {
    seen.set(r.card, (seen.get(r.card) ?? 0) + 1);
    if (!inProgress.has(r.card)) {
      problems.push({ rule: 'CI-резерв', text: `CI-резерв на ${r.card} открыт, а карточка не In Progress`, fix: `CI здоров - закрой резерв: node scripts/lib/ci-reserve.mjs close --card ${r.card}` });
    }
    const card = (cards ?? []).find((c) => c && c.id === r.card);
    if (card && !isCiGateRepairCard(card)) {
      problems.push({ rule: 'CI-резерв', text: `CI-резерв на ${r.card}, но это не CI/гейт-починка`, fix: 'резерв только под CI-only карточки; обычная работа идёт в основном пуле' });
    }
  }
  for (const [card, n] of seen) if (n > 1) problems.push({ rule: 'CI-резерв', text: `${card}: ${n} активных записей резерва - дубль`, fix: 'закрой лишние: node scripts/lib/ci-reserve.mjs close --card ' + card });
  return problems;
}

function isMainModule() {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(entry).href;
}

export function main(argv = process.argv.slice(2)) {
  const cmd = argv[0] ?? '';
  const arg = (name) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : ''; };
  const file = arg('file') || CI_RESERVE_FILE;
  const records = parseReserve(projectFs.existsSync(file) ? projectFs.readFileSync(file, 'utf8') : '');
  if (cmd === 'open') {
    const card = arg('card');
    const reason = arg('reason');
    if (!card || !reason) { console.error('нужно: open --card <id> --reason "<почему CI-only>"'); process.exit(2); }
    records.push({ at: new Date().toISOString(), card, reason });
  } else if (cmd === 'close') {
    const card = arg('card');
    const open = activeReserve(records).filter((r) => r.card === card);
    if (!card || !open.length) { console.error('нужно: close --card <id> (открытого резерва нет)'); process.exit(2); }
    const at = new Date().toISOString();
    for (const r of open) r.releasedAt = at;
  } else if (cmd !== 'list') {
    console.error('команды: open --card <id> --reason "…" | close --card <id> | list [--file <файл>]');
    process.exit(2);
  }
  if (cmd !== 'list') {
    projectFs.mkdirSync(path.dirname(file), { recursive: true });
    projectFs.writeFileSync(file, serializeReserve(records), 'utf8');
  }
  for (const r of (cmd === 'list' ? records : activeReserve(records))) console.log(`${r.card} ${r.releasedAt ? 'закрыт' : 'активен'} ${r.at ?? ''} ${r.reason ?? ''}`);
}

if (isMainModule()) main();
