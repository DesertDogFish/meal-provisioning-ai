// k5902: единый источник инжект-правил для брифа и spawn-guard.
// Рантайм - active-записи store.injects, отобранные по условию (роль, тип карточки, теги,
// файлы, категория ошибки). scripts/inject-template.md - только fallback, пока в store
// нет ни одной записи (старые БД/фикстуры); при наличии записей файл на бриф не влияет.
import fs from 'node:fs';
import { resolveDbPath } from '../store/db.mjs';
import { openStore } from '../store/index.mjs';
import { parseAllowedFiles } from '../process/staged-scope.mjs';
import { legacyInjectLines, legacyInjectMarkers, renderInjectRules, selectInjectRules } from '../inject-rules.mjs';

export const LEGACY_INJECT_TEMPLATE = 'scripts/inject-template.md';

/** Контекст карточки/роли для отбора правил: files - из «файлы:» задачи. */
export function buildInjectContext({ role = '', card = null, taskText = '', note = '' } = {}) {
  const tags = Array.isArray(card?.tags) ? card.tags : (card?.label ? [card.label] : []);
  return {
    role,
    type: card?.type ?? '',
    tags,
    files: parseAllowedFiles(String(taskText ?? '') + '\n' + String(note ?? '')),
    error: '',
  };
}

/**
 * Инжект-правила для контекста: { source: 'store'|'legacy', rules, text, markers }.
 * rules - отобранные записи (store), text - готовая секция без заголовка, markers - id
 * для сверки полноты брифа в spawn-guard. Ошибка чтения store не роняет бриф - fallback.
 */
export function loadInjectSource({ role = '', cardId = '', card = null, taskText = '', note = '', file = '' } = {}) {
  const dbFile = resolveDbPath(file ? { file } : {});
  let storeRules = [];
  let storeCard = null;
  let storeReadable = false;
  if (fs.existsSync(dbFile)) {
    let store;
    try {
      store = openStore({ file: dbFile });
      storeRules = store.injects?.list?.() ?? [];
      storeCard = cardId && store.cards?.get ? store.cards.get(cardId) : null;
      storeReadable = true;
    } catch (e) {
      console.error(`инжект-правила store не прочитаны (${dbFile}): ${e?.message ?? e}`);
    } finally {
      store?.close();
    }
  }
  if (storeReadable && storeRules.length > 0) {
    const context = buildInjectContext({ role, card: storeCard ?? card, taskText, note });
    const selected = selectInjectRules(storeRules, context);
    return {
      source: 'store',
      rules: selected,
      text: renderInjectRules(selected),
      markers: selected.map((rule) => rule.id),
    };
  }
  const template = fs.existsSync(LEGACY_INJECT_TEMPLATE) ? fs.readFileSync(LEGACY_INJECT_TEMPLATE, 'utf8') : '';
  return {
    source: 'legacy',
    rules: [],
    text: legacyInjectLines(template).join('\n'),
    markers: legacyInjectMarkers(template),
  };
}
