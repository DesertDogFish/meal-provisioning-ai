#!/usr/bin/env node
// scripts/feedback.mjs - сводный лог советов агентов «что улучшить».
// Не инкрементальный список: одинаковые советы сливаются, повторяющиеся всегда сверху.
//
//   node scripts/feedback.mjs add --text "…" --agent coder-x --card k1691
//   node scripts/feedback.mjs list [--json]
//   node scripts/feedback.mjs triage <n> --card k####
//   node scripts/feedback.mjs triage <n> --close "дубль #3 | не актуально | принято иначе"
//   node scripts/feedback.mjs triage <n> --duplicate <m>
//   node scripts/feedback.mjs triage <n> --apply --card k#### [--commit abc1234]
//   node scripts/feedback.mjs close --id <n> --status "применён" --card k####
//   node scripts/feedback.mjs dedupe [--apply]
//   node scripts/feedback.mjs backfill [--apply]
//   node scripts/feedback.mjs gate [--iteration N] [--json] [--fix]
//
// Зачем: совет без исхода - шум в брифе. `gate` - жёсткое правило: открытый
// совет старше окна итераций или открытых больше порога => exit 1 с командой триажа.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import {
  ageOf, cardIterations, currentIteration, findDuplicate, gateProblems, isApplied, isClosed,
  isDuplicate, isInCard, isKnownStatus, isOpen, isUnresolved, mergeInto, normalizedText, parseFeedback,
  readRegistry, sourceIteration, statusRef, waitingFor, writeRegistry,
} from '../guard/lib/feedback-registry.mjs';
import { loadProcessBudget, processSettings } from '../guard/lib/process-budget.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0] || 'list';
const rest = argv.slice(1);
const arg = (n, d = '') => {
  const i = rest.indexOf('--' + n);
  return i >= 0 && rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[i + 1] : d;
};
const flag = (n) => rest.includes('--' + n);
const fail = (msg) => {
  console.error(msg);
  process.exit(2);
};

const rows = parseFeedback(readRegistry());
const findRow = (n) => rows.find((r) => r.n === Number(n));
const current = Number(arg('iteration')) || currentIteration();
const save = () => writeRegistry(rows);

// Валидный исход карточки/коммита: без ссылки «применён» ничего не доказывает.
const CARD = /^k\d+$/;
const statusApplied = (card, commit) => {
  const refs = [CARD.test(card) ? card : '', commit ? 'коммит ' + commit : ''].filter(Boolean);
  return 'применён (' + refs.join(', ') + ')';
};
const statusClosed = (reason) => (/^дубл/i.test(reason) ? 'дубль: ' + reason : 'закрыт: ' + reason);

if (cmd === 'add') {
  const text = arg('text').trim();
  if (!text) fail('нужно --text');
  const source = [arg('agent'), arg('card') ? `(${arg('card')})` : ''].filter(Boolean).join(' ');
  const dup = findDuplicate(rows, text);
  if (dup) {
    dup.row.count += 1;
    if (source && !dup.row.sources.includes(source)) dup.row.sources += `, ${source}`;
    if (dup.row.iteration == null) dup.row.iteration = current || null;
    console.log(`слился (${dup.score.toFixed(2)}) → ${dup.row.count}x: ${dup.row.text}`);
  } else {
    rows.push({ text, count: 1, sources: source || 'оркестратор', status: 'открыт', iteration: current || null });
    console.log(`новая запись: ${text}`);
  }
  save();
} else if (cmd === 'close') {
  const target = findRow(arg('id'));
  if (!target) fail('нет записи #' + arg('id'));
  const status = arg('status', 'применён');
  const card = arg('card');
  const commit = arg('commit');
  if (isApplied(status) && !statusRef(status).card && !statusRef(status).commit) {
    if (!card && !commit) fail('«применён» без ссылки ничего не доказывает: --card k#### или --commit <hash> (правило рекурсивного улучшения)');
    target.status = statusApplied(card, commit);
  } else {
    target.status = status;
  }
  if (target.iteration == null) target.iteration = current || null;
  save();
  console.log(`#${target.n} → ${target.status}: ${target.text}`);
} else if (cmd === 'triage') {
  const target = findRow(rest[0]);
  if (!target) fail('нет записи #' + (rest[0] ?? ''));
  const card = arg('card');
  const reason = arg('close');
  const dupOf = arg('duplicate');
  const commit = arg('commit');
  if (flag('apply')) {
    if (!CARD.test(card) && !commit) fail('--apply требует --card k#### или --commit <hash>: применённый совет обязан ссылаться на карточку/коммит');
    target.status = statusApplied(card, commit);
  } else if (dupOf) {
    const other = findRow(dupOf);
    if (!other) fail('нет записи #' + dupOf + ' для --duplicate');
    if (other === target) fail('нельзя схлопнуть запись саму с собой');
    mergeInto(other, target);
    target.status = `дубль #${other.n}: ${target.text}`;
  } else if (card) {
    if (!CARD.test(card)) fail('карточка пишется как k####: ' + card);
    target.status = `в карточке ${card}`;
  } else if (reason) {
    target.status = statusClosed(reason);
  } else {
    fail('нужно одно из: --card k#### | --close "причина" | --duplicate <n> | --apply --card k####');
  }
  if (target.iteration == null) target.iteration = current || null;
  save();
  console.log(`#${target.n} → ${target.status}`);
} else if (cmd === 'dedupe') {
  const groups = new Map();
  for (const r of rows) {
    const key = normalizedText(r.text);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const dups = [...groups.values()].filter((g) => g.length > 1);
  if (!dups.length) {
    console.log('точных дублей по нормализации нет');
  } else {
    for (const group of dups) {
      const keep = group.reduce((a, b) => (b.count > a.count ? b : a));
      console.log(`схлопнуть в #${keep.n}: ${group.filter((r) => r !== keep).map((r) => '#' + r.n).join(', ')} — ${keep.text.slice(0, 80)}`);
      if (flag('apply')) {
        for (const r of group) if (r !== keep) mergeInto(keep, r);
        for (const r of group) if (r !== keep) rows.splice(rows.indexOf(r), 1);
      }
    }
    if (flag('apply')) {
      save();
      console.log(`схлопнуто групп: ${dups.length}`);
    } else {
      console.log('план не применён: повтори с --apply');
    }
  }
} else if (cmd === 'backfill') {
  const texts = [];
  try { texts.push(fs.readFileSync('tasks/retro-log.md', 'utf8')); } catch { /* нет журнала */ }
  try {
    for (const rel of fs.readdirSync('tasks/archive', { recursive: true })) {
      const name = String(rel);
      if (!/retro.*\.md$/i.test(name)) continue;
      try { texts.push(fs.readFileSync(path.join('tasks/archive', name), 'utf8')); } catch { /* пропустить */ }
    }
  } catch { /* архива нет */ }
  const cardMap = cardIterations(...texts);
  const filled = [];
  for (const r of rows) {
    if (r.iteration != null) continue;
    const it = sourceIteration(r, cardMap);
    if (it == null) continue;
    filled.push({ r, it });
    if (flag('apply')) r.iteration = it;
  }
  for (const { r, it } of filled) console.log(`#${r.n} ← итерация ${it} (${r.text.slice(0, 70)})`);
  // «Без источника» - только нерешённые: у применённых возраст уже не нужен.
  const unknown = rows.filter((r) => r.iteration == null && isUnresolved(r.status));
  console.log(`возраст восстановлен: ${filled.length}${flag('apply') ? '' : ' (план; повтори с --apply)'}; без источника: ${unknown.length}`);
  if (flag('apply') && filled.length) save();
} else if (cmd === 'gate') {
  // --fix: сначала восстановить возраст (backfill), потом закрыть машиной советы, у которых код
  // уже исправлен, - и только после этого проверять окно. guard гейт не мутирует: --fix там не передаётся.
  if (flag('fix')) {
    for (const [script, extra] of [['scripts/feedback.mjs', ['backfill', '--apply']], ['scripts/feedback-verify.mjs', ['--apply']]]) {
      if (!fs.existsSync(script)) continue;
      try {
        const out = execFileSync('node', [script, ...extra], { encoding: 'utf8' });
        if (out.trim()) console.log(out.trim());
      } catch (e) {
        console.warn(`${script} ${extra.join(' ')} не сработал: ` + String((e && e.message) || e).slice(0, 200));
      }
    }
    const fresh = parseFeedback(readRegistry());
    rows.splice(0, rows.length, ...fresh);
  }
  const settings = processSettings(loadProcessBudget());
  const { gate, problems } = gateProblems(rows, { current, window: settings.feedbackWindow, openMax: settings.feedbackOpenMax });
  if (flag('json')) {
    console.log(JSON.stringify({
      ok: gate.ok, current: gate.current, window: gate.window, openMax: gate.openMax,
      total: gate.total, open: gate.open.length, aged: gate.aged.map((r) => r.n),
      repeated: gate.repeated.map((r) => r.n), over: gate.over, unknown: gate.unknown.length,
    }));
  } else if (gate.ok) {
    console.log(`гейт фидбека чист: итерация ${current}, открытых ${gate.open.length} (порог ${gate.openMax}), старше окна ${gate.window} нет`);
    if (gate.unknown.length) console.log(`  без возраста (legacy): ${gate.unknown.length} — node scripts/feedback.mjs backfill --apply`);
  } else {
    console.error(`ГЕЙТ ФИДБЕКА КРАСНЫЙ (итерация ${current}, окно ${gate.window}, порог открытых ${gate.openMax}):`);
    for (const p of problems.filter((x) => x.blocking)) console.error(`  • ${p.text} → ${p.fix}`);
    console.error('  авторазбор: node scripts/feedback.mjs gate --fix (восстановит возраст и закроет устаревшие)');
  }
  process.exit(gate.ok ? 0 : 1);
} else {
  // list: счётчики по исходам + строки, чтобы «что висит» было видно без открытия файла.
  const groups = {
    open: rows.filter((r) => isOpen(r.status)),
    card: rows.filter((r) => isInCard(r.status)),
    applied: rows.filter((r) => isApplied(r.status)),
    closed: rows.filter((r) => isClosed(r.status)),
    duplicate: rows.filter((r) => isDuplicate(r.status)),
    unknown: rows.filter((r) => !isKnownStatus(r.status)),
  };
  if (flag('json')) {
    console.log(JSON.stringify({ total: rows.length, counts: Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.length])), rows }));
  } else {
    console.log(`советов ${rows.length}: открыто ${groups.open.length} · в карточках ${groups.card.length} · применено ${groups.applied.length} · закрыто ${groups.closed.length} · дублей ${groups.duplicate.length}${groups.unknown.length ? ` · без статуса ${groups.unknown.length}` : ''}`);
    for (const r of rows) {
      const age = ageOf(r, current);
      const wait = isUnresolved(r.status) ? ` · ждёт: ${waitingFor(r.status)}` : '';
      console.log(`${r.n}. [${r.count}] ${r.status} · ${r.text} · ${r.sources}${age == null ? '' : ` · ${age} итер.`}${wait}`);
    }
  }
}
