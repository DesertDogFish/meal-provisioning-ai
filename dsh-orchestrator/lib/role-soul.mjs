// Соул ролей (k4703, k4810): слой владельца и слой вставок оркестратора - раздельно.
//
//   settings['role.soul.<role>']       - текст владельца (пишется из UI «Роли и Соул»);
//   settings['role.insertions.<role>'] - [{ author, text, ts }] оркестратора.
//
// Вставки НИКОГДА не перезаписывают Соул владельца: это разные ключи, и composeBrief
// собирает их в порядке Соул → вставки → инжект → задание → карточка. Права по слоям
// (§17.2): текст Соула меняет только владелец (user), вставки в роли воркеров - зона
// оркестратора (lead), в Соул самого оркестратора - только по команде владельца.
// Каждый setSoul пишет снапшот в soul_versions (store.settings.souls): история и откат.

import { nowIso } from './store/db.mjs';
import { EVENT_ACTORS } from './store/events.mjs';

/** Роли с Соулом (порядок как в UI «Роли и Соул»). */
export const ROLES = Object.freeze(['coder', 'reviewer', 'tester', 'orchestrator']);
export const SOUL_KEY_PREFIX = 'role.soul.';
export const INSERTIONS_KEY_PREFIX = 'role.insertions.';
/** Канонический свитч §O.6: true - воркер не меняет настройки, только предлагает. */
export const AGENT_SETTINGS_SWITCH = 'automation.agentCannotChangeSettings';
/** Акторы §6.1/O.2: user - владелец, lead - оркестратор, agent - поток, system - сервис. */
export const ACTORS = EVENT_ACTORS;
export const ACTOR_USER = 'user';
export const ACTOR_LEAD = 'lead';
export const ACTOR_AGENT = 'agent';
export const ACTOR_SYSTEM = 'system';
/** Причины отказа мутации: их различает вызывающий слой (инструменты soul_*). */
export const REASON_OWNER_ONLY = 'OWNER_ONLY';
export const REASON_NEEDS_OWNER_INSTRUCTION = 'NEEDS_OWNER_INSTRUCTION';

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

/** Актор из аргумента: только канонический список §6.1; опечатка - ошибка, не «тихо агент». */
function normalizeActor(actor) {
  const value = String(actor ?? '').trim().toLowerCase();
  if (!ACTORS.includes(value)) {
    throw new TypeError(`actor: один из ${ACTORS.join('|')}, получено «${actor ?? ''}»`);
  }
  return value;
}

/** Роль для слоёв Соула/инжекта: явный role сильнее, иначе префикс имени агента. */
export function soulRoleOf(agentName, explicitRole = '') {
  const explicit = String(explicitRole || '').trim().toLowerCase();
  if (ROLES.includes(explicit)) return explicit;
  const name = String(agentName || '').trim().toLowerCase();
  const match = [['coder', 'coder'], ['review', 'reviewer'], ['test', 'tester'], ['lead', 'orchestrator'], ['orch', 'orchestrator']]
    .find(([prefix]) => name.startsWith(prefix));
  return match ? match[1] : '';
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

/** Версии Соула ведёт store.settings.souls (k4721): без него нет ни снапшота, ни restore. */
function soulsOf(store) {
  const souls = store?.settings?.souls;
  if (!souls || typeof souls.add !== 'function' || typeof souls.get !== 'function' || typeof souls.list !== 'function') {
    throw new TypeError('store: нужен store.settings.souls (add/get/list) из scripts/lib/store');
  }
  return souls;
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

/** Включён ли канонический свитч «воркер не меняет настройки»: дефолт - true (§O.6). */
export function agentSettingsLocked(store) {
  return settingsOf(store).get(AGENT_SETTINGS_SWITCH, true) === true;
}

/** Ответ агенту на отклонённую мутацию: не «нет», а предложение владельцу. */
function rejectMutation({ actor, role, action, value = '', reason }) {
  const message = reason === REASON_NEEDS_OWNER_INSTRUCTION
    ? `В Соул оркестратора вставки меняет только владелец или по его команде (ownerInstruction): ${action} для роли ${role}.`
    : reason === REASON_OWNER_ONLY
      ? `Текст Соула меняет только владелец: ${action} для роли ${role}.`
      : `Агент не меняет Соул и вставки сам (${AGENT_SETTINGS_SWITCH}). Предложение владельцу: ${action} для роли ${role}.`;
  return {
    ok: false,
    rejected: true,
    reason,
    actor,
    proposal: { to: ACTOR_USER, role, action, value, message },
  };
}

/**
 * Права слоя (§17.2): null - можно, иначе готовый отказ.
 * user - владелец: всегда; lead - вставки ролей воркеров без инструкции, в Соул
 * оркестратора - по ownerInstruction, текст Соула не меняет; agent/system -
 * только при выключенном свитче automation.agentCannotChangeSettings.
 */
function checkMutation(store, { actor, layer, role, value, ownerInstruction = '' }) {
  const who = normalizeActor(actor);
  if (who === ACTOR_USER) return null;
  const action = layer === 'insertion' ? 'change-insertion' : 'set-soul';
  if (who === ACTOR_LEAD) {
    if (layer === 'insertion' && role !== 'orchestrator') return null;
    if (layer === 'insertion' && String(ownerInstruction ?? '').trim()) return null;
    return rejectMutation({
      actor: who,
      role,
      action,
      value,
      reason: layer === 'insertion' ? REASON_NEEDS_OWNER_INSTRUCTION : REASON_OWNER_ONLY,
    });
  }
  if (agentSettingsLocked(store)) return rejectMutation({ actor: who, role, action, value, reason: AGENT_SETTINGS_SWITCH });
  return null;
}

/**
 * Записать Соул роли. Текст Соула - слой владельца: меняет только user. Каждый вызов
 * пишет снапшот в soul_versions, поэтому история не теряется и работает restore.
 */
export function setSoul(store, role, text, { actor = ACTOR_AGENT } = {}) {
  const roleValue = normalizeRole(role);
  const soul = text == null ? '' : String(text);
  const denied = checkMutation(store, { actor, layer: 'soul', role: roleValue, value: soul });
  if (denied) return denied;
  const saved = settingsOf(store).set(soulKey(roleValue), soul);
  const snapshot = soulsOf(store).add({ role: roleValue, soulText: saved, changedBy: normalizeActor(actor) });
  return { ok: true, role: roleValue, soul: saved, version: snapshot.version };
}

/** История версий Соула роли: от новой к старой, полные снапшоты. */
export function listSoulVersions(store, role) {
  return soulsOf(store).list(normalizeRole(role));
}

/**
 * Откатить Соул к версии: текст версии становится текущим, а откат пишется НОВОЙ
 * версией - история только дописывается, старые снапшоты не перезаписываются.
 */
export function restoreSoulVersion(store, role, version, { actor = ACTOR_AGENT } = {}) {
  const roleValue = normalizeRole(role);
  if (!Number.isInteger(version) || version < 1) throw new RangeError(`version: целая версия от 1, получено ${version}`);
  const snapshot = soulsOf(store).get(roleValue, version);
  if (!snapshot) throw new RangeError(`version: версии ${version} для роли ${roleValue} нет`);
  const denied = checkMutation(store, { actor, layer: 'soul', role: roleValue, value: snapshot.soulText });
  if (denied) return denied;
  const saved = settingsOf(store).set(soulKey(roleValue), snapshot.soulText);
  const recorded = soulsOf(store).add({ role: roleValue, soulText: saved, changedBy: normalizeActor(actor) });
  return { ok: true, role: roleValue, soul: saved, restoredFrom: version, version: recorded.version };
}

/**
 * Добавить вставку оркестратора: отдельный слой, Соул владельца не трогается.
 * Автор и текст обязательны, время ставится само. В Соул оркестратора - только
 * по команде владельца (ownerInstruction, §17.2).
 */
export function addInsertion(store, role, { author = '', text = '' } = {}, { actor = ACTOR_AGENT, ownerInstruction = '' } = {}) {
  const roleValue = normalizeRole(role);
  const insertion = { author: String(author ?? '').trim(), text: String(text ?? '') };
  if (!insertion.author) throw new TypeError('insertion.author: непустая строка обязательна');
  if (!insertion.text.trim()) throw new TypeError('insertion.text: непустой текст обязателен');
  const denied = checkMutation(store, { actor, layer: 'insertion', role: roleValue, value: insertion.text, ownerInstruction });
  if (denied) return denied;
  const insertions = storedInsertions(store, roleValue);
  const saved = { ...insertion, ts: nowIso() };
  insertions.push(saved);
  settingsOf(store).set(insertionsKey(roleValue), insertions);
  return { ok: true, role: roleValue, insertion: saved, insertions: getInsertions(store, roleValue) };
}

/** Убрать вставку по индексу (порядок остальных сохраняется); права те же, что у добавления. */
export function removeInsertion(store, role, index, { actor = ACTOR_AGENT, ownerInstruction = '' } = {}) {
  const roleValue = normalizeRole(role);
  const insertions = storedInsertions(store, roleValue);
  if (!Number.isInteger(index) || index < 0 || index >= insertions.length) {
    throw new RangeError(`index: целое 0..${Math.max(0, insertions.length - 1)}, получено ${index}`);
  }
  const denied = checkMutation(store, { actor, layer: 'insertion', role: roleValue, value: insertions[index]?.text ?? '', ownerInstruction });
  if (denied) return denied;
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
