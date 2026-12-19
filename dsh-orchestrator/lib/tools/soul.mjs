/**
 * Инструменты Соула ролей: soul_show / soul_insert / soul_remove / soul_set / soul_restore (§17.2).
 *
 * Слой не пишет SQL: чтение и запись - role-soul.mjs поверх store.settings
 * (Соул владельца, вставки оркестратора, снапшоты soul_versions), журнал - store.events.
 * Права по слоям:
 *   - user (владелец) - единственный, кто меняет текст Соула и откатывает версии;
 *   - lead (оркестратор) - вставляет в роли воркеров, в свой Соул - только по ownerInstruction;
 *   - agent - не меняет Соул сам (role-soul решает по automation.agentCannotChangeSettings).
 */
import {
  ACTORS, ROLES, addInsertion, getInsertions, getSoul, listSoulVersions,
  normalizeRole, removeInsertion, restoreSoulVersion, setSoul,
} from '../role-soul.mjs';

export const RULES_VERSION = '1';

export const ERROR_CODES = Object.freeze({
  SOUL_FORBIDDEN: 'SOUL_FORBIDDEN',
  ROLE_UNKNOWN: 'ROLE_UNKNOWN',
  VERSION_NOT_FOUND: 'VERSION_NOT_FOUND',
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
});

export class SoulToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'SoulToolError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new SoulToolError(code, message);
};

/** Роль из аргумента: незнакомая - ROLE_UNKNOWN, а не пустой Соул из-за опечатки. */
const requireRole = (role) => {
  try {
    return normalizeRole(role);
  } catch {
    return fail(ERROR_CODES.ROLE_UNKNOWN, 'role: одна из ' + ROLES.join('|') + ', получено «' + (role ?? '') + '»');
  }
};

const requireString = (value, name) => {
  if (typeof value !== 'string') fail(ERROR_CODES.INVALID_ARGUMENT, name + ': строка обязательна');
  return value;
};

const requireText = (value, name) => {
  requireString(value, name);
  if (!value.trim()) fail(ERROR_CODES.INVALID_ARGUMENT, name + ': непустой текст обязателен');
  return value;
};

const optionalText = (value, name) => {
  if (value === null || value === undefined) return '';
  return requireString(value, name).trim();
};

/** Отказ role-soul по правам -> SOUL_FORBIDDEN с готовым предложением владельцу. */
const allowed = (result) => {
  if (!result?.rejected) return result;
  return fail(ERROR_CODES.SOUL_FORBIDDEN, result.proposal?.message ?? 'операция запрещена правами Соула');
};

/**
 * Инструменты Соула над одним хранилищем.
 *
 * @param {{store: object, actor?: 'user'|'lead'|'agent'|'system', agent?: string|null, rulesVersion?: string}} params
 *   store - результат openStore; actor - кто вызывает (§16.1); agent - имя агента-исполнителя
 *   (автор вставки, обязателен для actor=agent); rulesVersion - версия правил для events.rules_version.
 */
export function createSoulTools({ store, actor = 'lead', agent = null, rulesVersion = RULES_VERSION } = {}) {
  if (!store || typeof store.settings?.get !== 'function' || typeof store.settings?.set !== 'function'
    || typeof store.settings?.souls?.add !== 'function' || typeof store.settings?.souls?.get !== 'function'
    || typeof store.settings?.souls?.list !== 'function' || typeof store.events?.append !== 'function') {
    throw new TypeError('createSoulTools.store: нужен открытый store (settings.souls, events)');
  }
  if (!ACTORS.includes(actor)) throw new TypeError('createSoulTools.actor: один из ' + ACTORS.join(', '));
  if (typeof rulesVersion !== 'string' || !rulesVersion.trim()) {
    throw new TypeError('createSoulTools.rulesVersion: непустая строка обязательна');
  }
  if (agent !== null && (typeof agent !== 'string' || !agent.trim())) {
    throw new TypeError('createSoulTools.agent: непустая строка или null');
  }
  if (actor === 'agent' && agent === null) {
    throw new TypeError('createSoulTools.agent: для actor=agent имя агента обязательно');
  }

  const append = (kind, payload) => store.events.append({
    kind, cardId: null, agent, actor, rulesVersion, payload,
  });

  /** Текст Соула и откат версий - слой владельца: остальным акторам отказ, а не тихая запись. */
  const requireOwner = (action) => {
    if (actor === 'user') return;
    fail(ERROR_CODES.SOUL_FORBIDDEN, action + ': текст Соула меняет только владелец (actor=user), получено «' + actor + '»');
  };

  /** Соул роли, вставки оркестратора и история версий (версии - без текста снапшотов). */
  const soulShow = ({ role } = {}) => {
    const roleValue = requireRole(role);
    return {
      role: roleValue,
      soul: getSoul(store, roleValue),
      insertions: getInsertions(store, roleValue),
      versions: listSoulVersions(store, roleValue)
        .map(({ version, changedBy, changedAt }) => ({ version, changedBy, changedAt })),
    };
  };

  /** Вставка оркестратора: в роли воркеров - свободно, в Соул самого оркестратора - по ownerInstruction. */
  const soulInsert = ({ role, text, ownerInstruction } = {}) => {
    const roleValue = requireRole(role);
    const insertionText = requireText(text, 'soul_insert.text');
    const instruction = optionalText(ownerInstruction, 'soul_insert.ownerInstruction');
    const result = allowed(addInsertion(
      store,
      roleValue,
      { author: agent ?? actor, text: insertionText },
      { actor, ownerInstruction: instruction },
    ));
    const event = append('soul_inserted', { role: roleValue });
    return {
      ok: true, role: roleValue, insertion: result.insertion, insertions: result.insertions, eventId: event.id,
    };
  };

  /** Удаление вставки по индексу: права те же, что у вставки, - роли воркеров свободно, Соул оркестратора по ownerInstruction. */
  const soulRemove = ({ role, index, ownerInstruction } = {}) => {
    const roleValue = requireRole(role);
    const instruction = optionalText(ownerInstruction, 'soul_remove.ownerInstruction');
    let result;
    try {
      result = removeInsertion(store, roleValue, index, { actor, ownerInstruction: instruction });
    } catch (error) {
      if (error instanceof RangeError) fail(ERROR_CODES.INVALID_ARGUMENT, error.message);
      throw error;
    }
    const removedResult = allowed(result);
    const event = append('soul_remove', { role: roleValue, index });
    return {
      ok: true,
      role: roleValue,
      removed: removedResult.removed,
      insertions: removedResult.insertions,
      eventId: event.id,
    };
  };

  /** Текст Соула владельца: только user; каждая запись - новая версия в soul_versions. */
  const soulSet = ({ role, text } = {}) => {
    const roleValue = requireRole(role);
    const soulText = requireString(text, 'soul_set.text');
    requireOwner('soul_set');
    const result = allowed(setSoul(store, roleValue, soulText, { actor }));
    const event = append('soul_saved', { role: roleValue, version: result.version });
    return {
      ok: true, role: roleValue, soul: result.soul, version: result.version, eventId: event.id,
    };
  };

  /** Откат к версии: только user; откат пишется новой версией, старые снапшоты не теряются. */
  const soulRestore = ({ role, version } = {}) => {
    const roleValue = requireRole(role);
    if (!Number.isInteger(version) || version < 1) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'soul_restore.version: целая версия от 1, получено ' + String(version));
    }
    requireOwner('soul_restore');
    if (!listSoulVersions(store, roleValue).some((snapshot) => snapshot.version === version)) {
      fail(ERROR_CODES.VERSION_NOT_FOUND, 'soul_restore.version: версии ' + version + ' для роли ' + roleValue + ' нет');
    }
    const result = allowed(restoreSoulVersion(store, roleValue, version, { actor }));
    const event = append('soul_saved', { role: roleValue, version: result.version });
    return {
      ok: true,
      role: roleValue,
      soul: result.soul,
      restoredFrom: version,
      version: result.version,
      eventId: event.id,
    };
  };

  return Object.freeze({ soulShow, soulInsert, soulRemove, soulSet, soulRestore });
}
