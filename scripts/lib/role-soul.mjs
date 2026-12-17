// Соул ролей (k4703): слой владельца и слой вставок оркестратора - раздельно.
//
//   settings['role.soul.<role>']       - текст владельца (пишется из UI «Роли и Соул»);
//   settings['role.insertions.<role>'] - [{ author, text, ts }] оркестратора.
//
// Вставки НИКОГДА не перезаписывают Соул владельца: это разные ключи, и composeBrief
// собирает их в порядке Соул → вставки → инжект → задание → карточка. Единый свитч
// settings.agentCannotChangeSettings: агент не меняет эти настройки сам - получает
// отказ с предложением владельцу.

import { nowIso } from './store/db.mjs';

/** Роли с Соулом (порядок как в UI «Роли и Соул»). */
export const ROLES = Object.freeze(['coder', 'reviewer', 'tester', 'orchestrator']);
export const SOUL_KEY_PREFIX = 'role.soul.';
export const INSERTIONS_KEY_PREFIX = 'role.insertions.';
/** Единый свитч: true - агент не меняет настройки, только предлагает владельцу. */
export const AGENT_SETTINGS_SWITCH = 'agentCannotChangeSettings';
/** Кто вызывает мутацию: агент (по умолчанию - безопасно) или владелец из UI. */
export const ACTOR_AGENT = 'agent';
export const ACTOR_OWNER = 'owner';

/**
 * Роль из аргумента. Незнакомая - ошибка, а не молча пустой Соул: опечатка
 * в имени роли иначе выглядит как «Соула нет».
 */
export function normalizeRole(role) {
  const value = String(role ?? '').trim().toLowerCase();
  if (!ROLES.includes(value)) {
    throw new TypeError(`role: одна из ${ROLES.join('|')}, получено «${role ?? ''}»`);
  }
  return value;
}

export const soulKey = (role) => SOUL_KEY_PREFIX + normalizeRole(role);
export const insertionsKey = (role) => INSERTIONS_KEY_PREFIX + normalizeRole(role);

/** Репозиторий настроек store: без него читать и писать некуда. */
function settingsOf(store) {
  const settings = store?.settings;
  if (!settings || typeof settings.get !== 'function' || typeof settings.set !== 'function') {
    throw new TypeError('store: нужен store.settings (get/set) из scripts/lib/store');
  }
  return settings;
}

/** Соул владельца для роли; не задан - пустая строка. */
export function getSoul(store, role) {
  const value = settingsOf(store).get(soulKey(role), '');
  return typeof value === 'string' ? value : '';
}

/** Вставки роли как они лежат в хранилище (без нормализации - мутации не теряют чужое). */
function storedInsertions(store, role) {
  const value = settingsOf(store).get(insertionsKey(role), []);
  return Array.isArray(value) ? value : [];
}

/** Слой вставок: только записи, которые можно показать ({ author, text, ts }). */
function normalizeInsertions(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object' && typeof item.text === 'string' && item.text.trim())
    .map((item) => ({
      author: typeof item.author === 'string' && item.author.trim() ? item.author.trim() : 'неизвестный автор',
      text: item.text,
      ts: typeof item.ts === 'string' ? item.ts : '',
    }));
}

/** Вставки оркестратора для роли; нет или мусор - пустой массив. */
export function getInsertions(store, role) {
  return normalizeInsertions(storedInsertions(store, role));
}

/** Включён ли единый свитч «агент не меняет настройки». */
export function agentSettingsLocked(store) {
  return settingsOf(store).get(AGENT_SETTINGS_SWITCH, false) === true;
}

/** Владелец - только явная роль owner: опечатка в actor отклоняется как агент (fail closed). */
function isOwner(actor) {
  return String(actor ?? '').trim().toLowerCase() === ACTOR_OWNER;
}

/** Ответ агенту на отклонённую мутацию: не «нет», а предложение владельцу. */
function rejectMutation({ role, action, value }) {
  return {
    ok: false,
    rejected: true,
    reason: AGENT_SETTINGS_SWITCH,
    proposal: {
      to: 'owner',
      role,
      action,
      value,
      message: `Агент не меняет Соул и вставки сам (${AGENT_SETTINGS_SWITCH}). Предложение владельцу: ${action} для роли ${role}.`,
    },
  };
}

/**
 * Записать Соул роли. При включённом свитче мутация агента отклоняется
 * (предложение владельцу в ответе); владелец меняет Соул всегда.
 */
export function setSoul(store, role, text, { actor = ACTOR_AGENT } = {}) {
  const roleValue = normalizeRole(role);
  const soul = text == null ? '' : String(text);
  if (!isOwner(actor) && agentSettingsLocked(store)) {
    return rejectMutation({ role: roleValue, action: 'set-soul', value: soul });
  }
  const saved = settingsOf(store).set(soulKey(roleValue), soul);
  return { ok: true, role: roleValue, soul: saved };
}

/**
 * Добавить вставку оркестратора: отдельный слой, Соул владельца не трогается.
 * Автор и текст обязательны, время ставится само.
 */
export function addInsertion(store, role, { author = '', text = '' } = {}, { actor = ACTOR_AGENT } = {}) {
  const roleValue = normalizeRole(role);
  const insertion = { author: String(author ?? '').trim(), text: String(text ?? '') };
  if (!insertion.author) throw new TypeError('insertion.author: непустая строка обязательна');
  if (!insertion.text.trim()) throw new TypeError('insertion.text: непустой текст обязателен');
  if (!isOwner(actor) && agentSettingsLocked(store)) {
    return rejectMutation({ role: roleValue, action: 'add-insertion', value: insertion });
  }
  const insertions = storedInsertions(store, roleValue);
  const saved = { ...insertion, ts: nowIso() };
  insertions.push(saved);
  settingsOf(store).set(insertionsKey(roleValue), insertions);
  return { ok: true, role: roleValue, insertion: saved, insertions: getInsertions(store, roleValue) };
}

/** Убрать вставку по индексу (порядок остальных сохраняется). */
export function removeInsertion(store, role, index, { actor = ACTOR_AGENT } = {}) {
  const roleValue = normalizeRole(role);
  const insertions = storedInsertions(store, roleValue);
  if (!Number.isInteger(index) || index < 0 || index >= insertions.length) {
    throw new RangeError(`index: целое 0..${Math.max(0, insertions.length - 1)}, получено ${index}`);
  }
  if (!isOwner(actor) && agentSettingsLocked(store)) {
    return rejectMutation({ role: roleValue, action: 'remove-insertion', value: { index, text: insertions[index]?.text ?? '' } });
  }
  const [removed] = insertions.splice(index, 1);
  settingsOf(store).set(insertionsKey(roleValue), insertions);
  return { ok: true, role: roleValue, removed, insertions: getInsertions(store, roleValue) };
}

/** Текстовый блок брифа: null/undefined - пусто, не строка - ошибка (объект молча не станет "[object Object]"). */
function textBlock(value, name) {
  if (value == null) return '';
  if (typeof value !== 'string') throw new TypeError(`composeBrief.${name}: блок - строка`);
  return value.trim();
}

/** Вставки одним блоком: каждая со своим автором и временем, по порядку добавления. */
function renderInsertions(insertions) {
  return normalizeInsertions(insertions)
    .map((item, index) => {
      const meta = [`вставка ${index + 1}`, item.author, item.ts].filter(Boolean).join(' · ');
      return `### ${meta}\n${item.text.trim()}`;
    })
    .join('\n\n');
}

/**
 * Единый текст брифа: Соул → вставки (с автором) → инжект → задание → карточка.
 * Пустые блоки пропускаются, одинаковые блоки не дублируются. Без Соула и вставок
 * возвращает ровно переданный инжект - прежнее поведение brief.mjs сохраняется.
 */
export function composeBrief({ soul = '', insertions = [], inject = '', task = '', card = '' } = {}) {
  const blocks = [
    textBlock(soul, 'soul'),
    renderInsertions(insertions),
    textBlock(inject, 'inject'),
    textBlock(task, 'task'),
    textBlock(card, 'card'),
  ];
  const seen = new Set();
  const parts = [];
  for (const block of blocks) {
    if (!block || seen.has(block)) continue;
    seen.add(block);
    parts.push(block);
  }
  return parts.join('\n\n');
}
