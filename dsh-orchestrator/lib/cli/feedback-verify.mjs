#!/usr/bin/env node
// Проверка реестра советов агентов: совет без окончательного исхода («открыт» или «в карточке»),
// а проблема уже исправлена в коде, - значит агенты таскают в брифе несуществующую проблему.
//
//   node scripts/feedback-verify.mjs            таблица: какие советы устарели, какие реальны
//   node scripts/feedback-verify.mjs --json     для guard
//   node scripts/feedback-verify.mjs --gate     exit 1, если есть устаревшие (гейт)
//   node scripts/feedback-verify.mjs --apply    пометить устаревшие как «применён (проверено машиной …)»
//
// Почему НЕ NLP: «похоже на» даёт правдоподобное враньё. Каждое правило ниже —
// явное сопоставление совет ↔ конкретное место в коде, которое можно открыть и увидеть.
// Правило не сработало — совет остаётся открытым, и это честно.

import fs from 'node:fs';

import { isInCard, isOpen, parseFeedback, readRegistry, writeRegistry } from '../guard/lib/feedback-registry.mjs';
import { productFile } from '../runtime-paths.mjs';

const FILE = 'tasks/agent-feedback.md';
const argv = process.argv.slice(2);
const has = (f) => argv.includes('--' + f);

const readIf = (p) => {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return null;
  }
};
/**
 * Продуктовый путь правила: правила указывают файлы относительно scriptsDir.
 * null - продукт изолирован, проверять нечего (совет остаётся открытым, это честно).
 */
const productPathOf = (file) => productFile(String(file).replace(/^scripts[\\/]/, ''));

const hasIn = (file, re) => {
  const path = productPathOf(file);
  if (!path) return false;
  const t = readIf(path);
  return !!t && re.test(t);
};

/**
 * Правила: { match — по какому тексту узнаём совет, verifiedIn — файл, re — что должно быть,
 * что — что именно исправлено }. Порядок важен: первое совпавшее выигрывает.
 */
const RULES = [
  {
    match: /up внутри run-кода|умирает вместе с job-сессией/i,
    file: 'scripts/backend.mjs',
    re: /detached:\s*true|\.unref\(\)/,
    what: 'up запускается detached + unref (переживает сессию)',
  },
  {
    match: /лог бэкенда пуст|не пробрасывает stdout/i,
    file: 'scripts/backend.mjs',
    re: /const LOG = path\.join\(ROOT, 'tmp', 'backend\.log'\)/,
    what: 'up пишет stdout в tmp/backend.log',
  },
  {
    // Совет составной: «не печатает первопричину, лог пустой И РВЁТСЯ ПРИ РЕСТАРТЕ».
    // Закрывать по одной закрытой части — ложное «исправлено». Требуем ВСЕ три.
    match: /стенд умирает молча/i,
    checks: [
      { file: 'scripts/backend.mjs', re: /async function doctor\(/, what: 'doctor печатает первопричину' },
      { file: 'scripts/backend.mjs', re: /const LOG = path\.join\(ROOT, 'tmp', 'backend\.log'\)/, what: 'stdout идёт в лог' },
      { file: 'scripts/backend.mjs', re: /appendFileSync|createWriteStream.*a'|rotate|copyFile/i, what: 'лог не обнуляется при рестарте' },
    ],
  },
  {
    match: /нужен backend\.mjs doctor/i,
    file: 'scripts/backend.mjs',
    re: /async function doctor\(/,
    what: 'добавлен backend.mjs doctor (порты, БД, .env, лог)',
  },
  {
    match: /стенд.*(проверять|поднимать) перед гейтами|стенд не поднят.*бриф/i,
    file: 'scripts/brief.mjs',
    re: /## Снимок фактов на/,
    what: 'бриф несёт снимок фактов, включая состояние стенда',
  },
  {
    match: /общее дерево с параллельными агентами|typecheck краснеет из-за соседних/i,
    file: 'scripts/worktree.mjs',
    re: /available|exist/i,
    what: 'есть scripts/worktree.mjs для изолированного кодера',
  },
  {
    match: /изоляци.*дерев/i,
    file: 'scripts/spawn-guard.mjs',
    re: /изоляц|worktree/i,
    what: 'spawn-guard требует изоляцию при незакоммиченном дереве',
  },
  {
    match: /снимок.*гейт|бриф устарел/i,
    file: 'scripts/brief.mjs',
    re: /Снимок фактов/,
    what: 'бриф содержит снимок фактов на момент сборки',
  },
  {
    match: /polygon.*reset.*(блюд|meals)|reset не удаляет блюда/i,
    file: 'scripts/polygon.mjs',
    re: /resetMeals|meals/i,
    what: 'polygon reset чистит meals',
  },
];

const text = readRegistry();
if (!text) {
  console.error(`нет ${FILE}`);
  process.exit(2);
}
const rows = parseFeedback(text);
// «В карточке» - тоже не исход: сверяем и такие советы, иначе маршрутизация прячет исправленную проблему.
const open = rows.filter((r) => isOpen(r.status) || isInCard(r.status));

const checked = [];
for (const r of open) {
  const rule = RULES.find((x) => x.match.test(r.text));
  if (!rule) continue;
  // Правило либо простое (file+re), либо составное (checks: все части должны выполняться).
  let verified;
  let evidence;
  if (rule.checks) {
    const parts = rule.checks.map((c) => ({ ...c, ok: hasIn(c.file, c.re) }));
    verified = parts.every((p) => p.ok);
    const done = parts.filter((p) => p.ok);
    const missing = parts.filter((p) => !p.ok);
    evidence = verified
      ? `все ${parts.length} частей: ${parts.map((p) => p.what).join('; ')}`
      : `выполнено ${done.length}/${parts.length}, НЕ выполнено: ${missing.map((p) => p.what).join('; ')}`;
  } else {
    verified = hasIn(rule.file, rule.re);
    evidence = `${rule.file}: ${rule.what}`;
  }
  checked.push({ ...r, rule, verified, evidence });
}

const stale = checked.filter((c) => c.verified);
const alive = checked.filter((c) => !c.verified);

if (has('json')) {
  process.stdout.write(JSON.stringify({
    total: rows.length,
    open: open.length,
    verifiable: checked.length,
    stale: stale.map((s) => ({ n: s.n, text: s.text.slice(0, 90), evidence: s.evidence })),
    alive: alive.map((s) => s.n),
  }) + '\n');
  process.exit(0);
}

if (has('apply')) {
  if (!stale.length) {
    console.log('устаревших советов не найдено — нечего помечать');
    process.exit(0);
  }
  const today = new Date().toISOString().slice(0, 10);
  // Обновляем только устаревшие строки в ПОЛНОМ реестре: раньше writeRegistry получал
  // checked.filter(verified) и стирал все остальные советы (применённые, дубли, свежие открытые).
  const byN = new Map(stale.map((s) => [s.n, s]));
  for (const row of rows) {
    const s = byN.get(row.n);
    if (s) row.status = `применён (проверено машиной ${today}: ${s.evidence})`;
  }
  writeRegistry(rows);
  console.log(`помечено применёнными: ${stale.length} (${stale.map((s) => '#' + s.n).join(', ')}); реестр сохранён: ${rows.length} советов`);
  process.exit(0);
}

if (has('gate')) {
  if (stale.length) {
    console.log(`ГЕЙТ: устаревших советов ${stale.length} (${stale.map((s) => '#' + s.n).join(', ')}) — код уже исправлен, а совет без окончательного исхода`);
    console.log('починить: node scripts/feedback-verify.mjs --apply');
    process.exit(1);
  }
  console.log(`гейт: устаревших нет (открытых ${open.length}, проверяемых машиной ${checked.length})`);
  process.exit(0);
}

console.log(`советов всего ${rows.length}, открытых ${open.length}, проверяемых машиной ${checked.length}`);
if (stale.length) {
  console.log('\nУСТАРЕЛИ (проблема исправлена в коде — зря висят «открыт»):');
  for (const s of stale) console.log(`  #${s.n} ${s.text.slice(0, 70)}\n      доказательство: ${s.evidence}`);
} else {
  console.log('\nустаревших не найдено');
}
if (alive.length) {
  console.log(`\nОТКРЫТЫ ПРАВОМЕРНО (правило есть, код его не выполняет): ${alive.map((s) => '#' + s.n).join(', ')}`);
}
const unverifiable = open.length - checked.length;
if (unverifiable) console.log(`\nбез машинной пробы: ${unverifiable} — проверить руками или добавить правило`);
process.exit(0);
