/**
 * k5911: producer события guard_hit - попадание правил guard в журнал store.
 *
 * Правило срабатывает там, где guard реально прогнан: инструмент guard_check,
 * CLI guard (scripts/guard.mjs) и git-хуки пакета. Одно событие на пару
 * (правило, карточка) за прогон; payload несёт обязательное rule и текст проблем.
 * Запись события - аудит, а не вердикт: её сбой не меняет результат guard.
 */
import fs from 'node:fs';

import { mainCheckoutRoot } from '../session-files.mjs';
import { resolveDbPath } from '../store/db.mjs';
import { openStore } from '../store/index.mjs';

/** Свернуть проблемы guard в группы {rule, cardId, texts}: одна запись на правило и карточку. */
export function guardHitGroups(problems = []) {
  const groups = new Map();
  for (const problem of Array.isArray(problems) ? problems : []) {
    if (!problem || typeof problem !== 'object') continue;
    const rules = Array.isArray(problem.rules) && problem.rules.length
      ? problem.rules
      : [problem.rule];
    const cardId = Array.isArray(problem.cards) && problem.cards.length === 1
      ? String(problem.cards[0])
      : null;
    for (const rawRule of rules) {
      const rule = typeof rawRule === 'string' ? rawRule.trim() : '';
      if (!rule) continue;
      const key = rule + '\u0000' + (cardId ?? '');
      const group = groups.get(key) ?? { rule, cardId, texts: [] };
      const text = typeof problem.text === 'string' ? problem.text.trim() : '';
      if (text) group.texts.push(text);
      groups.set(key, group);
    }
  }
  return [...groups.values()];
}

/** Записать guard_hit в открытый store; возвращает записанные события. */
export function appendGuardHits({ store, problems = [], actor = 'system', agent = null, rulesVersion = '1', ts } = {}) {
  if (typeof store?.events?.append !== 'function') return [];
  const written = [];
  for (const group of guardHitGroups(problems)) {
    const texts = group.texts;
    const payload = {
      rule: group.rule,
      ...(texts.length ? { detail: texts.slice(0, 5).join('; ') } : {}),
    };
    try {
      written.push(store.events.append({
        kind: 'guard_hit',
        ...(ts ? { ts } : {}),
        cardId: group.cardId,
        agent,
        actor,
        rulesVersion,
        payload,
      }));
    } catch {
      /* журнал недоступен - guard-вердикт от этого не меняется */
    }
  }
  return written;
}

/**
 * Best-effort запись guard_hit из CLI/хука: открывает store главного checkout,
 * только если БД уже существует. Ошибки молчат - CLI guard остаётся прежним.
 */
export function recordGuardHitsForRoot({ root = process.cwd(), problems = [], actor = 'system', agent = null, rulesVersion = '1', ts } = {}) {
  const groups = guardHitGroups(problems);
  if (!groups.length) return [];
  try {
    const mainRoot = mainCheckoutRoot(root);
    const file = resolveDbPath({ root: mainRoot });
    if (!fs.existsSync(file)) return [];
    const store = openStore({ file });
    try {
      return appendGuardHits({ store, problems, actor, agent, rulesVersion, ts });
    } finally {
      store.close();
    }
  } catch {
    return [];
  }
}
