/**
 * k4868: инструменты настроек - setting_show / setting_change / setting_propose (App K, §6.7, §O.6).
 *
 * Слой не пишет SQL: чтение и запись - репозиторий store.settings (реестр §O.6,
 * шифрование секретов §6.8), журнал - store.events. Права акторов:
 *   - владелец (user) меняет всегда;
 *   - оркестратор (lead) - по явной инструкции владельца и при automation.leadCanChangeSettings;
 *     без свитча он понижен до предложения, как воркер (§16.4);
 *   - агент потока (agent) не меняет: при automation.agentCannotChangeSettings - отказ,
 *     иначе предложение (событие setting_proposed), не запись.
 * setting_propose не меняет значение ни для кого: актор только фиксирует предложение.
 * Секреты (secret.*, git.token, access.tokenHash) наружу не отдаются: только «задан/не задан».
 */
import { isSecretSetting, settingSchema, validateSetting } from '../store/settings.mjs';
import { deprecatedSettingReason } from '../store/settings-audit.mjs';
import {
  BYPASS_ERROR_CODE, FORBID_BYPASS_SETTING, assertBypassAllowed, forbidBypassOf,
} from '../process/bypass.mjs';

export const RULES_VERSION = '1';
/** Акторы инструмента (§16.1): три роли, которые различают права настроек. */
export const ACTORS = Object.freeze(['user', 'lead', 'agent']);
export const AGENT_CANNOT_CHANGE_SETTINGS = 'automation.agentCannotChangeSettings';
export const LEAD_CAN_CHANGE_SETTINGS = 'automation.leadCanChangeSettings';
/** Значение секрета в ответе и в журнале: сам секрет наружу не уходит (§6.8). */
export const REDACTED = '<redacted>';

export const ERROR_CODES = Object.freeze({
  SETTINGS_FORBIDDEN: 'SETTINGS_FORBIDDEN',
  NEEDS_OWNER_INSTRUCTION: 'NEEDS_OWNER_INSTRUCTION',
  INVALID_SETTING: 'INVALID_SETTING',
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  SETTING_UNKNOWN: 'SETTING_UNKNOWN',
  // k5949: обход запрещён настройкой gates.forbidBypass - сообщение несёт штатный путь.
  BYPASS_FORBIDDEN: 'BYPASS_FORBIDDEN',
});

export class SettingToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'SettingToolError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new SettingToolError(code, message);
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

const optionalText = (value, name) => (value === null || value === undefined ? null : requireText(value, name));

/** Ключ, значение которого нельзя отдавать наружу: секреты §6.8 и хэш data-токена (§O.6). */
export const isSensitiveSetting = (key) => isSecretSetting(key) || key === 'access.tokenHash';

/**
 * Секция экрана S6 по префиксу ключа: подсказка клиенту, точный маппинг ключей живёт в его реестре.
 * Неизвестный префикс - «Все настройки»: строка не теряется.
 */
const SECTION_BY_PREFIX = Object.freeze({
  pool: 'models', review: 'models', agents: 'models', agent: 'models', workers: 'models',
  gates: 'release', liteWork: 'automation', ownerApprovals: 'automation',
  git: 'access', access: 'access', secretKeySource: 'access', secret: 'access',
  board: 'board', flow: 'flow', release: 'release', integrate: 'release',
  automation: 'automation', tick: 'automation', boardPing: 'automation', suspended: 'automation', prev: 'automation',
  orchestration: 'automation', stages: 'automation', slice: 'automation', retry: 'automation',
  brief: 'automation', worktree: 'automation', product: 'automation',
  notifications: 'notifications', experiments: 'experiments',
  storage: 'data', migration: 'data', role: 'soul',
  injectKb: 'automation', injectBlocks: 'automation',
});

export const sectionOfSettingKey = (key) => SECTION_BY_PREFIX[String(key).split('.')[0]] ?? 'all';

/** Тип значения для контрола панели: имена общие с клиентом (number/select/secret/json/…). */
const SCHEMA_TYPES = Object.freeze({
  integer: 'number', number: 'number', boolean: 'boolean', enum: 'select', string: 'string',
  any: 'json', array: 'json', object: 'json', tokenHash: 'secret', isoDate: 'string',
});

function settingTypeOf(schema, value) {
  if (schema?.secret) return 'secret';
  const fromSchema = schema ? SCHEMA_TYPES[schema.kind] : null;
  if (fromSchema) return fromSchema;
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return 'number';
  if (value !== null && typeof value === 'object') return 'json';
  return 'string';
}

/** Ключи, которыми владеют другие экраны или инструменты: S6 их показывает, но не меняет. */
const READONLY_SETTING_KEYS = new Set(['access.tokenHash', 'agentCannotChangeSettings']);

const isReadonlySetting = (key, schema) => schema === null || READONLY_SETTING_KEYS.has(key)
  || key.startsWith('migration.') || key.startsWith('role.') || deprecatedSettingReason(key) !== null;

/**
 * Дерево из плоских ключей: 'board.mode' -> { board: { mode } }.
 * Конфликт «ключ - и значение, и группа» - ошибка, а не тихая потеря одного из них.
 */
function toTree(entries) {
  const root = new Map();
  const leaves = new Set();
  for (const [key, value] of entries) {
    const parts = key.split('.');
    for (let i = 1; i < parts.length; i += 1) {
      const prefix = parts.slice(0, i).join('.');
      if (leaves.has(prefix)) throw new TypeError('settings: ключ «' + prefix + '» - и значение, и группа');
    }
    let node = root;
    for (let i = 0; i < parts.length - 1; i += 1) {
      if (!node.has(parts[i])) node.set(parts[i], new Map());
      node = node.get(parts[i]);
    }
    const leaf = parts[parts.length - 1];
    if (node.has(leaf) && isPlainObject(node.get(leaf))) throw new TypeError('settings: ключ «' + key + '» конфликтует с группой того же имени');
    node.set(leaf, value);
    leaves.add(key);
  }
  return treeToObject(root);
}

/** Map-дерево → объект: fromEntries создаёт собственные свойства и не трогает прототип. */
function treeToObject(node) {
  return Object.fromEntries(
    [...node].map(([key, value]) => [key, value instanceof Map ? treeToObject(value) : value]),
  );
}

/**
 * Инструменты настроек над одним хранилищем.
 *
 * @param {{store: object, actor?: 'user'|'lead'|'agent', rulesVersion?: string, agent?: string|null}} params
 *   store - результат openStore; actor - кто вызывает (§16.1); rulesVersion - версия правил
 *   для колонки events.rules_version; agent - имя агента-исполнителя для actor=agent (обязательно).
 */
export function createSettingTools({ store, actor = 'lead', rulesVersion = RULES_VERSION, agent = null } = {}) {
  if (!store || typeof store.settings?.get !== 'function' || typeof store.settings?.set !== 'function'
    || typeof store.settings?.all !== 'function' || typeof store.events?.append !== 'function') {
    throw new TypeError('createSettingTools.store: нужен открытый store (settings, events)');
  }
  if (!ACTORS.includes(actor)) throw new TypeError('createSettingTools.actor: один из ' + ACTORS.join(', '));
  requireText(rulesVersion, 'createSettingTools.rulesVersion');
  if (agent !== null) requireText(agent, 'createSettingTools.agent');
  if (actor === 'agent' && agent === null) {
    throw new TypeError('createSettingTools.agent: для actor=agent имя агента обязательно');
  }

  const append = (kind, payload) => store.events.append({ kind, cardId: null, agent, actor, rulesVersion, payload });

  /** Один ключ или дерево всех настроек; секреты - только {set}, значение не возвращается никогда. */
  const settingShow = ({ key } = {}) => {
    if (key === undefined || key === null) {
      const entries = Object.entries(store.settings.all())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, value]) => [name, isSensitiveSetting(name) ? { set: Boolean(value) } : value]);
      return toTree(entries);
    }
    requireText(key, 'setting_show.key');
    // Закрытый реестр §O.6: get неизвестного ключа - null, без угадывания.
    if (settingSchema(key) === null) return null;
    const deprecated = deprecatedSettingReason(key);
    if (isSensitiveSetting(key)) return { key, secret: true, set: Boolean(store.settings.get(key, null)), ...(deprecated ? { deprecated: true } : {}) };
    return { key, value: store.settings.get(key, null), ...(deprecated ? { deprecated: true, reason: deprecated } : {}) };
  };

  /**
   * Плоский реестр store для панели S6: source говорит, откуда значение, type - какой контрол
   * рисовать, section - вкладка, editable - можно ли менять через setting_change.
   * Секреты отдаются флагом, как и в settingShow.
   */
  const settingRegistry = () => Object.entries(store.settings.all())
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => {
      const schema = settingSchema(key);
      const reason = deprecatedSettingReason(key);
      return {
        source: 'store',
        key,
        value: isSensitiveSetting(key) ? { set: Boolean(value) } : value,
        type: settingTypeOf(schema, value),
        section: sectionOfSettingKey(key),
        editable: !isReadonlySetting(key, schema),
        ...(reason ? { deprecated: true, description: 'Устарело: ' + reason } : {}),
      };
    });

  /**
   * Валидация по реестру §O.6 до прав и записи: невалидное не доходит ни до журнала, ни до SQL.
   * Коды отказа - параметр: setting_change отвечает INVALID_SETTING, setting_propose -
   * INVALID_ARGUMENT (значение) и SETTING_UNKNOWN (ключ).
   */
  const assertRegistryValue = (key, value, {
    name = 'setting_change',
    invalid = ERROR_CODES.INVALID_SETTING,
    unknown = ERROR_CODES.INVALID_SETTING,
  } = {}) => {
    if (value === undefined) fail(invalid, name + '.value: значение обязательно');
    if (settingSchema(key) === null) fail(unknown, name + ': ключ «' + key + '» вне реестра §O.6');
    const deprecated = deprecatedSettingReason(key);
    if (deprecated) fail(invalid, name + ': ключ «' + key + '» устарел и не читается: ' + deprecated);
    try {
      validateSetting(key, value);
    } catch (error) {
      fail(invalid, error.message);
    }
  };

  const applyChange = (key, value, instruction) => {
    const sensitive = isSensitiveSetting(key);
    const shown = (item) => (sensitive ? REDACTED : item);
    return store.transaction(() => {
      const old = store.settings.get(key, null);
      const next = store.settings.set(key, value);
      const event = append('settings_change', { key, old: shown(old), new: shown(next), ownerInstruction: instruction });
      return {
        ok: true, changed: true, key, old: shown(old), new: shown(next), ownerInstruction: instruction, eventId: event.id,
      };
    });
  };

  const proposeChange = (key, value, byAgent, reason = null) => {
    const shown = isSensitiveSetting(key) ? REDACTED : value;
    const payload = { key, value: shown, byAgent: byAgent ?? null };
    // O.2 у setting_proposed знает key/value/byAgent; reason - поле писателя сверх схемы
    // (validateEventPayload такие пропускает), реестр O.2 дополняется отдельной карточкой.
    if (reason !== null) payload.reason = reason;
    const event = append('setting_proposed', payload);
    return {
      ok: true, changed: false, proposed: true, key, value: shown, byAgent: byAgent ?? null, eventId: event.id,
    };
  };

  /**
   * k5949: ручка «без обходов» - обходные маршруты настройки закрываются штатными инструментами.
   * pool.models меняется только pool_change; выключить саму ручку может только владелец.
   */
  const assertNoBypass = (key, value) => {
    if (!forbidBypassOf(store.settings)) return;
    const route = key === 'pool.models'
      ? 'settings-pool'
      : key === FORBID_BYPASS_SETTING && value === false ? 'settings-bypass-switch' : null;
    if (!route) return;
    if (route === 'settings-bypass-switch' && actor === 'user') return;
    try {
      assertBypassAllowed({ source: store.settings, route });
    } catch (error) {
      if (error?.code !== BYPASS_ERROR_CODE) throw error;
      fail(ERROR_CODES.BYPASS_FORBIDDEN, 'setting_change: ' + error.message);
    }
  };

  /**
   * setting_change: владелец всегда; оркестратор - с ownerInstruction при свитче; агент - только
   * предложение. Повтор с тем же значением пишет обычное событие: идемпотентность - дело receipt
   * уровня плагина (§6.4), а здесь журнал обязан показать каждый вызов.
   */
  const settingChange = ({ key, value, ownerInstruction = null } = {}) => {
    requireText(key, 'setting_change.key');
    const instruction = optionalText(ownerInstruction, 'setting_change.ownerInstruction');
    assertRegistryValue(key, value);
    assertNoBypass(key, value);
    if (actor === 'user') return applyChange(key, value, instruction);
    if (actor === 'lead') {
      if (store.settings.get(LEAD_CAN_CHANGE_SETTINGS, true) === false) return proposeChange(key, value, null);
      if (!instruction) {
        fail(ERROR_CODES.NEEDS_OWNER_INSTRUCTION, 'setting_change: нужна явная команда владельца - повтори с ownerInstruction (цитата или пересказ)');
      }
      return applyChange(key, value, instruction);
    }
    if (store.settings.get(AGENT_CANNOT_CHANGE_SETTINGS, true) !== false) {
      fail(ERROR_CODES.SETTINGS_FORBIDDEN, 'setting_change: агент потока не меняет настройки (automation.agentCannotChangeSettings=true) - только setting_propose');
    }
    return proposeChange(key, value, agent);
  };

  /**
   * setting_propose: предложить значение, не меняя настройку. Доступен любому актору
   * (воркер - основной потребитель), в событие пишется имя агента-исполнителя.
   * reason - объяснение владельцу: необязательное, но если передано - непустая строка.
   */
  const settingPropose = (args = {}) => {
    if (!isPlainObject(args)) fail(ERROR_CODES.INVALID_ARGUMENT, 'setting_propose: аргументы - объект');
    const { key, value, reason } = args;
    if (typeof key !== 'string' || !key.trim()) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'setting_propose.key: непустая строка обязательна');
    }
    let why = null;
    if (reason !== undefined && reason !== null) {
      if (typeof reason !== 'string' || !reason.trim()) {
        fail(ERROR_CODES.INVALID_ARGUMENT, 'setting_propose.reason: непустая строка или пропуск');
      }
      why = reason.trim();
    }
    assertRegistryValue(key, value, {
      name: 'setting_propose',
      invalid: ERROR_CODES.INVALID_ARGUMENT,
      unknown: ERROR_CODES.SETTING_UNKNOWN,
    });
    const proposal = proposeChange(key, value, actor === 'agent' ? agent : null, why);
    return { ok: true, proposed: true, key: proposal.key, value: proposal.value };
  };

  return Object.freeze({ settingShow, settingChange, settingPropose, settingRegistry });
}
