#!/usr/bin/env node
/**
 * process-14.12: подъём практик-кандидатов наверх (один писатель на интеграции).
 *   node scripts/practices.mjs list
 *   node scripts/practices.mjs promote "<подстрока кандидата>"
 *   node scripts/practices.mjs promote-all
 * Вытесненные снизу записи уезжают в tasks/archive/practices-evicted.md (не удаляются молча).
 */
import fs from 'node:fs';
import path from 'node:path';

import { parsePractices, promoteAllCandidates, promoteCandidate, PRACTICES_MAX_ACTIVE, PRACTICES_MAX_KB } from '../guard/lib/practices.mjs';

const FILE = 'docs/practices.md';
const ARCHIVE = 'tasks/archive/practices-evicted.md';
const cmd = process.argv[2] || 'list';
const needle = process.argv.slice(3).join(' ').trim();

const text = fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8') : '';
if (cmd === 'list') {
  const p = parsePractices(text);
  console.log(`активных: ${p.active.length}/${PRACTICES_MAX_ACTIVE} · кандидатов: ${p.candidates.length} · размер: ${Math.round(Buffer.byteLength(text) / 1024 * 10) / 10}/${PRACTICES_MAX_KB} КБ`);
  for (const c of p.candidates) console.log('кандидат: [' + c.tag + '] ' + c.text.slice(0, 110));
  process.exit(0);
}
if (cmd !== 'promote-all' && (cmd !== 'promote' || !needle)) {
  console.error('использование: node scripts/practices.mjs list | promote "<подстрока кандидата>" | promote-all');
  process.exit(2);
}
const r = cmd === 'promote-all' ? promoteAllCandidates(text) : promoteCandidate(text, needle);
const promoted = Array.isArray(r.promoted) ? r.promoted : r.promoted ? [r.promoted] : [];
if (cmd === 'promote-all' && !promoted.length) {
  console.log('кандидатов нет');
  process.exit(0);
}
if (!promoted.length) {
  console.error('кандидат не найден в секции «Кандидаты»: ' + needle);
  process.exit(1);
}
fs.writeFileSync(FILE, r.text.endsWith('\n') ? r.text : r.text + '\n', 'utf8');
if (r.evicted.length) {
  const stamp = new Date().toISOString().slice(0, 10);
  const block = (fs.existsSync(ARCHIVE) ? '' : '# Вытесненные практики (архив)\n\n') + r.evicted.map((l) => `- ${stamp}: ${l.trim()}`).join('\n') + '\n';
  fs.mkdirSync(path.dirname(ARCHIVE), { recursive: true });
  fs.appendFileSync(ARCHIVE, block, 'utf8');
}
console.log('поднято: ' + promoted.length + (cmd === 'promote' ? ' · ' + promoted[0].slice(0, 120) : ''));
if (r.evicted.length) console.log('вытеснено в архив: ' + r.evicted.length);
