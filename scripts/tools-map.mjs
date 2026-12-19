#!/usr/bin/env node
// Карта инструментов: таблица «скрипт → когда запускать», СГЕНЕРИРОВАННАЯ из самих скриптов.
//
//   node scripts/tools-map.mjs            показать карту
//   node scripts/tools-map.mjs --check    exit 1, если какой-то скрипт не описан в AGENTS.md
//   node scripts/tools-map.mjs --apply    переписать блок в AGENTS.md между маркерами
//   node scripts/tools-map.mjs --json     для guard
//
// Зачем: за 12.12.2026 появились typecheck-scope, card-context, feedback-verify, doctor,
// ensure, iterations, hypotheses, metrics-report, drift — и НИ ОДИН не был упомянут в
// AGENTS.md или skills/. Модель, начиная сессию, о них не знает: инструмент есть, но им
// не пользуются. Таблица руками не поддерживается — она выводится из шапок скриптов.

import fs from 'node:fs';
import path from 'node:path';

const AGENTS = 'AGENTS.md';
const DIR = 'scripts';
const BEGIN = '<!-- tools-map:begin (генерируется scripts/tools-map.mjs --apply, руками не править) -->';
const END = '<!-- tools-map:end -->';

// Какие скрипты — «процессные инструменты» (их и надо знать модели). Остальное — генераторы/
// одноразовые, они не попадают в карту, чтобы таблица не превратилась в свалку.
const PROCESS = new Set([
  'guard.mjs', 'spawn-guard.mjs', 'brief.mjs', 'flow.mjs', 'iteration-close.mjs', 'iterations.mjs',
  'hypotheses.mjs', 'drift.mjs', 'metrics-report.mjs', 'metric.mjs', 'agent-timer.mjs',
  'backend.mjs', 'typecheck-scope.mjs', 'card-context.mjs', 'feedback.mjs', 'feedback-verify.mjs',
  'worktree.mjs', 'install-hooks.mjs', 'tools-map.mjs', 'parity/full-diff.mjs', 'polygon.mjs', 'kanban.mjs',
  'inject-clean.mjs', 'process-budget.mjs', 'ci-status.mjs', 'next-card.mjs', 'spawn-ack.mjs', 'rules-sync.mjs',
  'check-staged-scope.mjs', 'worktree-lease.mjs', 'integrate.mjs', 'practices.mjs', 'guard-api.mjs', 'process-settings.mjs', 'waivers.mjs', 'rotate-journal.mjs',
]);

// Описания для скриптов, у которых шапка канона короче полезной строки (только тег карточки).
const DESCRIPTIONS = {
  'guard.mjs': 'Инъектор косяков: проверяет обязательные вещи и печатает нарушения с командами починки.',
  'iterations.mjs': 'Единая точка правды о номерах итераций.',
  'rotate-journal.mjs': 'Штатная ротация журналов процесса с архивом (process-14.12).',
};

// Подкоманды, которые важнее «первой из шапки» — их и показываем в карте.
const PRIMARY_SUB = {
  'backend.mjs': 'doctor — ПОЧЕМУ стенд лежит',
  'agent-timer.mjs': 'start',
  'flow.mjs': 'start',
  'feedback.mjs': 'list',
  'hypotheses.mjs': 'add',
};

/**
 * k5903: scripts/*.mjs на старых путях - тонкие обёртки (`export * from '../dsh-orchestrator/...'`).
 * Шапка и команда запуска живут в каноне бандла, поэтому обёртку разворачиваем до него
 * (до 3 шагов - защита от цикла), иначе в карту попадёт «код живёт в пакете...» вместо описания.
 */
function readCanon(full, depth = 0) {
  const text = fs.readFileSync(full, 'utf8');
  if (depth >= 3) return text;
  const m = text.match(/export \* from '([^']+)';/);
  if (!m) return text;
  const target = path.resolve(path.dirname(full), m[1]);
  return fs.existsSync(target) ? readCanon(target, depth + 1) : text;
}

const sourceText = (file) => readCanon(`${DIR}/${file}`);

// «Когда запускать» — из ШАПКИ файла (до первого import), и только первая содержательная фраза.
// Раньше бралась любая подходящая строка из первых 3000 символов, и в карту попадали
// внутренние комментарии вроде «Правила: { match…» — это хуже, чем пусто.
function describe(file) {
  if (DESCRIPTIONS[file]) return DESCRIPTIONS[file];
  const text = sourceText(file);
  const headerEnd = text.search(/^\s*(import|const|let|var|function|async function)\s/m);
  const header = headerEnd > 0 ? text.slice(0, headerEnd) : text.slice(0, 1200);
  const candidates = [];
  const block = header.match(/\/\*!?([\s\S]*?)\*\//);
  if (block) for (const line of block[1].split(/\r?\n/)) candidates.push(line.replace(/^\s*\*\s?/, ''));
  for (const line of header.split(/\r?\n/)) {
    const m = line.match(/^\/\/\s*(.+)$/);
    if (m) candidates.push(m[1]);
  }
  for (const raw of candidates) {
    const t = raw
      .replace(/^scripts\/[\w./-]+\.mjs\s*[-—:]\s*/i, '')
      .replace(/^scripts\/[\w./-]+\.mjs\s+/i, '')
      .trim();
    if (!t) continue;
    if (/^(https?:|node |\*+)/.test(t)) continue;
    if (t.length < 15) continue;
    if (/^[\w./-]+\.mjs\b|^Зачем|^Правила|^Пример|^Принцип/.test(t)) continue;
    // k5903: обёртка сама себя не описывает - «переехало в пакет» не «когда запускать».
    if (/переехал|переехала|код живёт в пакете|тонкий реэкспорт|тонкая об(ёртк|ертк)/i.test(t)) continue;
    const first = t.split(/(?<=[а-яёa-z0-9)])\.\s/)[0];
    return first.replace(/[:;]\s*$/, '').slice(0, 100);
  }
  return '';
}

/** Команда запуска: первая строка вида «node scripts/<file> [подкоманда]» из шапки.
 *  Подкоманду берём только если она реально есть в разборе argv этого скрипта. */
function usage(file) {
  const text = sourceText(file);
  const head = text.slice(0, 3000);
  const escaped = file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- escaped - имя скрипта, экранированное самим скриптом
  const m = head.match(new RegExp(`node scripts/${escaped}\\s+([a-z][\\w-]*)`));
  const base = `node scripts/${file}`;
  if (!m) return base;
  const sub = m[1];
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- sub - имя подкоманды из репозитория
  if (new RegExp(`['"]${sub}['"]`).test(text)) return `${base} ${sub}`;
  return base;
}

function collect() {
  const rows = [];
  for (const file of PROCESS) {
    const full = `${DIR}/${file}`;
    if (!fs.existsSync(full)) continue;
    const cmd = PRIMARY_SUB[file] ? `node scripts/${file} ${PRIMARY_SUB[file].split(' ')[0]}` : usage(file);
    const note = PRIMARY_SUB[file] && PRIMARY_SUB[file].includes('—') ? PRIMARY_SUB[file].replace(/^\S+\s+—\s+/, '') : '';
    rows.push({ file, cmd, desc: describe(file), note });
  }
  return rows.sort((a, b) => a.file.localeCompare(b.file));
}

function render(rows) {
  const lines = [BEGIN, '', '| инструмент | что делает |', '|---|---|'];
  for (const r of rows) {
    const extra = r.note ? ` _(${r.note}; ещё: status, up, down, wait, ensure)_` : '';
    lines.push(`| \`${r.cmd}\` | ${r.desc || '—'}${extra} |`);
  }
  lines.push('', END);
  return lines.join('\n');
}

const rows = collect();
const table = render(rows);
const agents = fs.readFileSync(AGENTS, 'utf8');
const hasBlock = agents.includes(BEGIN);

if (process.argv.includes('--json')) {
  const missing = rows.filter((r) => !agents.includes(r.file)).map((r) => r.file);
  process.stdout.write(JSON.stringify({ scripts: rows.length, block: hasBlock, missing }) + '\n');
  process.exit(0);
}

if (process.argv.includes('--apply')) {
  // Маркер передаём в RegExp через экранирование: BEGIN содержит скобки, и в replace
  // они трактовались как группа захвата — блок не находился, файл не переписывался.
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let out;
  if (hasBlock) {
    out = agents.replace(new RegExp(`${esc(BEGIN)}[\\s\\S]*?${esc(END)}`), () => table);
    if (!out.includes(table)) {
      console.error('замена блока не сработала — проверь маркеры в AGENTS.md');
      process.exit(4);
    }
  } else {
    // вставляем после раздела «Пинки вместо памяти», перед следующим «## »
    const anchor = agents.indexOf('## Пинки вместо памяти');
    if (anchor < 0) {
      console.error('не нашёл раздел «Пинки вместо памяти» в AGENTS.md');
      process.exit(3);
    }
    const nextSection = agents.indexOf('\n## ', anchor + 10);
    const insertAt = nextSection < 0 ? agents.length : nextSection;
    out = agents.slice(0, insertAt) + '\n\n### Карта инструментов\n\n' + table + '\n' + agents.slice(insertAt);
  }
  fs.writeFileSync(AGENTS, out, 'utf8');
  console.log(`карта инструментов обновлена: ${rows.length} скриптов`);
  process.exit(0);
}

if (process.argv.includes('--check')) {
  // Косяк — только если скрипт вообще не упомянут в AGENTS.md (даже вне блока).
  const missing = rows.filter((r) => !agents.includes(r.file));
  if (missing.length) {
    console.log(`скрипты не упомянуты в AGENTS.md: ${missing.map((m) => m.file).join(', ')}`);
    console.log('починить: node scripts/tools-map.mjs --apply');
    process.exit(1);
  }
  console.log(`✓ все ${rows.length} процессных скриптов упомянуты в AGENTS.md`);
  process.exit(0);
}

console.log(`процессных скриптов: ${rows.length}, блок в AGENTS.md: ${hasBlock ? 'есть' : 'НЕТ'}`);
console.log(table);
