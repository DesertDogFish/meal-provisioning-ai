/**
 * Связь реестра гипотез и файла инжекта: подтверждённые H не должны теряться.
 *
 * Один владелец правила для drift (класс 3), guard (4б) и iteration-close (ревизия
 * инжекта каждые 5 итераций). Реестр читается scripts/lib/hypothesis-registry.mjs
 * (Markdown - источник), здесь только правило «что считается подтверждённым и чего
 * не хватает в инжекте».
 *
 * Семантика:
 *   - подтверждённая H - статус НАЧИНАЕТСЯ с «подтверждена» (слово в предсказании
 *     или доказательстве ничего не значит: раньше счётчик показывал 17 вместо 8);
 *   - архивные подтверждённые H - тоже правило: их строки живут в архиве, но упоминание
 *     в инжекте обязано остаться;
 *   - H, ставшая правилом в scripts/confirmed-rules.json, в коротком списке инжекта
 *     не обязана - правило уже доставляется другим механизмом;
 *   - объявленные H ищем по ВСЕМУ тексту инжекта (старый контракт drift/guard 4г),
 *     а список «Гипотезы в инжекте:» разбирается отдельно (его лимит - 10).
 */
import fs from 'node:fs';
import { projectFs } from '../context.mjs';
import { productFile } from '../../runtime-paths.mjs';

/** Ревизия инжекта: число после «Ревизия инжекта после итерации:». */
export function injectRevision(injectText) {
  return Number((String(injectText ?? '').match(/Ревизия инжекта после итерации:\s*(\d+)/) || [])[1] || 0);
}

/** Все H-токены инжекта: контракт «подтверждённая H упомянута хоть где-то». */
export function declaredHypothesisIds(injectText) {
  return new Set([...String(injectText ?? '').matchAll(/H\d+/g)].map((m) => m[0]));
}

/** H из строки «Гипотезы в инжекте:» - короткий список с лимитом 10. */
export function listedHypothesisIds(injectText) {
  const line = String(injectText ?? '').split(/\r?\n/).find((l) => /Гипотезы в инжекте:/.test(l)) ?? '';
  return new Set([...line.matchAll(/H\d+/g)].map((m) => m[0]));
}

/** Подтверждённые H: живой реестр по статусу + архив по исторической разметке. */
export function confirmedHypothesisIds({ rows = [], archiveText = '' } = {}) {
  const ids = new Set((rows || []).filter((r) => /^подтверждена/.test(String(r.status ?? ''))).map((r) => r.id));
  for (const m of String(archiveText ?? '').matchAll(/^\|\s*(H\d+)\s*\|[^\n]*подтверждена/gm)) ids.add(m[1]);
  return [...ids];
}

/** id правил из scripts/confirmed-rules.json (файла может не быть). */
export function ruleHypothesisIds(ruleJsonText) {
  try {
    const data = JSON.parse(ruleJsonText ?? '{}');
    return new Set((data.rules || []).map((r) => r.id));
  } catch {
    return new Set();
  }
}

/** Подтверждённые H, которых нет ни в инжекте, ни среди правил. */
export function missingFromInject(confirmed, injectText, ruleIds = new Set()) {
  const declared = declaredHypothesisIds(injectText);
  return confirmed.filter((h) => !declared.has(h) && !ruleIds.has(h));
}

/** Машиночитаемая сводка для drift и guard: счётчики + недостающие. */
export function injectSyncReport({ rows = [], archiveText = '', injectText = '', ruleIds = new Set() } = {}) {
  const confirmed = confirmedHypothesisIds({ rows, archiveText });
  return {
    confirmed: confirmed.length,
    missing: missingFromInject(confirmed, injectText, ruleIds),
    rev: injectRevision(injectText),
    listed: listedHypothesisIds(injectText).size,
  };
}

/** Прочитать реестр правил из product.scriptsDir/confirmed-rules.json (нет файла/изоляция - пусто). */
export function readRuleIds(file = productFile('confirmed-rules.json')) {
  if (!file) return new Set();
  try {
    return ruleHypothesisIds(projectFs.readFileSync(file, 'utf8'));
  } catch {
    return new Set();
  }
}
