#!/usr/bin/env node
// Контекст карточки одним вызовом: что уже делалось, какие файлы трогались, где искать.
//
//   node scripts/card-context.mjs --card k1697            текст в бриф
//   node scripts/card-context.mjs --card k1697 --json
//   node scripts/card-context.mjs --card k1697 --patch    дописать блок в бриф (tmp/brief-*.md)
//
// Зачем (этап study — 16 % времени, самый дорогой после implement): агент тратит первые
// минуты на разведку — «а это уже сделано?», «где похожие правки?». Всё это выводимо
// из git и файлов задачи ДО запуска агента; H11 подтверждена (карта файлов: study 3,5–7 мин
// против 15), но карту каждый раз писали руками.

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { boardPath } from '../guard/lib/board.mjs';

const argv = process.argv.slice(2);
const has = (f) => argv.includes('--' + f);
const arg = (n, d = '') => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};

const cardId = arg('card');
if (!cardId) {
  console.error('нужен --card <id>');
  process.exit(2);
}

function sh(cmd) {
  try {
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- dev-скрипт: команды - git из констант
    return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

let board;
try {
  board = JSON.parse(fs.readFileSync(boardPath(), 'utf8'));
} catch (e) {
  console.error('доска не читается: ' + e.message);
  process.exit(3);
}
const card = board.cards.find((c) => c.id === cardId);
if (!card) {
  console.error(`карточки ${cardId} нет в доске`);
  process.exit(3);
}

const taskMatch = (card.note || '').match(/tasks\/[A-Za-z0-9_.-]+\.md/);
const taskFile = taskMatch && fs.existsSync(taskMatch[0]) ? taskMatch[0] : null;
const taskText = taskFile ? fs.readFileSync(taskFile, 'utf8') : '';
const status = (taskText.match(/^Status:\**\s*([A-Za-z_ ]+)/m) || [])[1] || '—';

// Пути, упомянутые в задаче — это и есть карта файлов (H11).
const pathHits = [...new Set([...taskText.matchAll(/(?:^|[\s`(])(src\/[A-Za-z0-9_./-]+|backend\/src\/[A-Za-z0-9_./-]+)(?=[\s`),.:]|$)/gm)].map((m) => m[1]))];

// Коммиты по этой карточке: сначала k-id в сообщении, затем пути из задачи.
const byId = sh(`git log --oneline -8 --grep="${cardId}"`).split('\n').filter(Boolean);
const byPaths = pathHits.length
  ? sh(`git log --oneline -5 -- ${pathHits.slice(0, 8).join(' ')}`).split('\n').filter(Boolean)
  : [];
// «Уже сделано?» — ищем упоминания k-id в текущем коде (как при сверке дрейфа).
const idInCode = pathHits.length ? sh(`git grep -l "${cardId}" -- ${pathHits.slice(0, 8).join(' ')}`).split('\n').filter(Boolean) : [];

// Соседние карточки того же файла задачи (пачки багов: 1–10 на файл).
const siblings = board.cards
  .filter((c) => c.id !== card.id && taskFile && (c.note || '').includes(taskFile))
  .map((c) => `${c.id} (${c.columnId})`);

const ctx = {
  card: card.id,
  title: card.title,
  column: card.columnId,
  label: card.label || null,
  priority: card.priority || null,
  task: taskFile,
  taskStatus: status,
  pathHits,
  commits: byId,
  commitsByPaths: byPaths.filter((l) => !byId.includes(l)).slice(0, 5),
  cardMentionedInCode: idInCode,
  siblings,
  lastComment: (card.comments || []).slice(-1)[0]?.content?.slice(0, 200) || null,
};

if (has('json')) {
  process.stdout.write(JSON.stringify(ctx) + '\n');
  process.exit(0);
}

const lines = [];
lines.push(`контекст ${ctx.card}: ${ctx.title.slice(0, 70)}`);
lines.push(`  колонка ${ctx.column} · файл задачи ${ctx.task || 'НЕТ'} (Status: ${ctx.taskStatus})`);
if (ctx.pathHits.length) {
  lines.push(`  пути из задачи (${ctx.pathHits.length}): ${ctx.pathHits.slice(0, 6).join(', ')}${ctx.pathHits.length > 6 ? ' …' : ''}`);
} else {
  lines.push('  путей src/backend в задаче нет — карту файлов придётся строить по коду (кандидат на улучшение задачи)');
}
if (ctx.commits.length) lines.push(`  коммиты с ${ctx.card}: ${ctx.commits.slice(0, 4).join(' | ')}`);
else lines.push(`  коммитов с ${ctx.card} нет — вероятно, работа ещё не начиналась`);
if (ctx.commitsByPaths.length) lines.push(`  недавно по этим путям: ${ctx.commitsByPaths.slice(0, 3).join(' | ')}`);
if (ctx.cardMentionedInCode.length) lines.push(`  ⚠ k-id уже упоминается в коде: ${ctx.cardMentionedInCode.slice(0, 4).join(', ')} — проверь, не сделано ли`);
if (ctx.siblings.length) lines.push(`  соседние карточки того же файла: ${ctx.siblings.join(', ')}`);
if (ctx.lastComment) lines.push(`  последний комментарий: ${ctx.lastComment.replace(/\n/g, ' ').slice(0, 120)}`);

const text = lines.join('\n');

if (has('patch')) {
  const briefPath = arg('brief', `tmp/brief-${cardId}.md`);
  if (!fs.existsSync(briefPath)) {
    console.error(`брифа нет: ${briefPath} — сначала собери scripts/brief.mjs`);
    process.exit(4);
  }
  const body = `\n## Контекст карточки (снят машиной)\n\`\`\`\n${text}\n\`\`\`\n`;
  fs.appendFileSync(briefPath, body);
  console.log(`контекст дописан в ${briefPath}`);
} else {
  console.log(text);
}
