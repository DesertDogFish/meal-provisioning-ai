#!/usr/bin/env node
/**
 * process-14.12: машина решает, какую карточку взять следующей — «нет подходящей»
 * больше не может быть просто фразой в ретро.
 *   node scripts/next-card.mjs            записать tmp/next-card.json
 *   node scripts/next-card.mjs --print    только вывести
 * Критерии: Todo, файл задачи существует, нет маркера blocked, процессный WIP не занят.
 */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

import { boardPath } from '../guard/lib/board.mjs';
import { parsePool } from '../guard/lib/coder-pool.mjs';
import { CATEGORY_RANK, cardCategory, isProcessCard, processWipIssue } from '../guard/lib/process-card.mjs';
import { poolConfig, workerSettingsConfig } from '../session-settings.mjs';

/** Канонический порядок приоритетов store: чем меньше индекс, тем срочнее. */
const PRIORITY_ORDER = Object.freeze(['P0', 'P1', 'P2', 'P3']);
/** Миграционный маппинг старых данных доски в store: high→P0, medium→P1, low→P2. */
const LEGACY_PRIORITY = Object.freeze({ high: 'P0', medium: 'P1', low: 'P2' });

/**
 * Приоритет карточки в каноническом виде P0..P3: store отдаёт P0..P3, старые данные - high/medium/low.
 * Пусто и незнакомое - P2, как у store по умолчанию.
 */
export function normalizePriority(value) {
  const text = String(value ?? '').trim();
  const canonical = text.toUpperCase();
  if (PRIORITY_ORDER.includes(canonical)) return canonical;
  return LEGACY_PRIORITY[text.toLowerCase()] ?? 'P2';
}

/** Ранг приоритета для сортировки: P0 → 0 … P3 → 3. */
export function priorityRank(value) {
  return PRIORITY_ORDER.indexOf(normalizePriority(value));
}

function main() {
  const board = JSON.parse(fs.readFileSync(boardPath(), 'utf8'));
  let settings = null;
  try { settings = JSON.parse(workerSettingsConfig().text ?? ''); } catch { /* дефолт */ }
  const wip = processWipIssue(board.cards || [], settings || {});
  const poolInfo = parsePool(poolConfig().text);
  const eligible = (board.cards || [])
    .filter((c) => c.columnId === 'c1')
    .filter((c) => {
      const file = String(c.note || '').match(/tasks\/[A-Za-z0-9_.-]+\.md/)?.[0];
      return Boolean(file && fs.existsSync(file));
    })
    .filter((c) => !/заблокирован|blocked/i.test([c.title, c.note].join(' ')))
    .filter((c) => !(wip && isProcessCard(c)))
    .sort((a, b) =>
      (CATEGORY_RANK[cardCategory(a)] - CATEGORY_RANK[cardCategory(b)])
      || (priorityRank(a.priority) - priorityRank(b.priority))
      || String(a.createdAt).localeCompare(String(b.createdAt)));

  const report = {
    at: new Date().toISOString(),
    free: Math.max(0, poolInfo.pool.size - (board.cards || []).filter((c) => c.columnId === 'c2').length),
    poolSize: poolInfo.pool.size,
    cards: eligible.map((c) => c.id),
    categories: Object.fromEntries(eligible.map((c) => [c.id, cardCategory(c)])),
    processWip: wip ? wip.ids : [],
  };
  if (!process.argv.includes('--print')) {
    fs.mkdirSync('tmp', { recursive: true });
    fs.writeFileSync('tmp/next-card.json', JSON.stringify(report) + '\n');
  }
  console.log(`следующая работа: ${report.cards.slice(0, 5).join(', ') || 'нет подходящей'} · кандидатов ${report.cards.length} · свободных слотов ${report.free}`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) main();
