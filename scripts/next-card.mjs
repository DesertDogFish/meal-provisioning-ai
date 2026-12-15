#!/usr/bin/env node
/**
 * process-14.12: машина решает, какую карточку взять следующей — «нет подходящей»
 * больше не может быть просто фразой в ретро.
 *   node scripts/next-card.mjs            записать tmp/next-card.json
 *   node scripts/next-card.mjs --print    только вывести
 * Критерии: Todo, файл задачи существует, нет маркера blocked, процессный WIP не занят.
 */
import fs from 'node:fs';
import { boardPath } from './lib/board.mjs';

import { parsePool } from './coder-pool.mjs';
import { CATEGORY_RANK, cardCategory, isProcessCard, processWipIssue } from './lib/process-card.mjs';
import { poolConfig, workerSettingsConfig } from './lib/session-settings.mjs';

const board = JSON.parse(fs.readFileSync(boardPath(), 'utf8'));
let settings = null;
try { settings = JSON.parse(workerSettingsConfig().text ?? ''); } catch { /* дефолт */ }
const wip = processWipIssue(board.cards || [], settings || {});
const poolInfo = parsePool(poolConfig().text);
const rank = { high: 0, medium: 1, low: 2 };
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
    || ((rank[a.priority] ?? 3) - (rank[b.priority] ?? 3))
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
