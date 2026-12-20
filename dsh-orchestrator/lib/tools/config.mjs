/**
 * k5916: инструменты конфигурации процесса - config_show / config_import / config_export.
 *
 * Канон настроек процесса - store (.dsh/orchestrator.db, PROCESS_SETTING_KEYS); файл -
 * только формат импорта/экспорта, рантайм его не читает. Инструменты универсальны:
 * корень проекта приходит из workspace, путь файла импорта/экспорта - аргументом,
 * имён и путей конкретного проекта код не знает.
 *
 * Права: владелец (user) всегда; оркестратор (lead) - по свитчу automation.leadCanChangeSettings;
 * агент потока (agent) и system - отказ CONFIG_FORBIDDEN.
 * Импорт по умолчанию dry-run; запись только с confirm: true. Повтор идемпотентен:
 * пишутся только изменившиеся ключи одной транзакцией, на каждый - событие settings_change
 * с source=config_import; без изменений событий нет.
 */
import fs from 'node:fs';
import path from 'node:path';

import {
  DEFAULT_CONFIG, mergeConfig, planProjectConfigImport, processConfigFromSnapshot,
  processKeysWithSources, processSectionSources, readConfigFile, settingsFromConfig, validateConfig,
} from '../config/index.mjs';
import { validateSetting } from '../store/settings.mjs';
import {
  BYPASS_ERROR_CODE, FORBID_BYPASS_SETTING, assertBypassAllowed, forbidBypassOf,
} from '../process/bypass.mjs';

export const RULES_VERSION = '1';
/** Акторы вызова (§16.1, O.2): конфигурация процесса - действие владельца или оркестратора. */
export const ACTORS = Object.freeze(['user', 'lead', 'agent', 'system']);
export const LEAD_CAN_CHANGE_SETTINGS = 'automation.leadCanChangeSettings';

export const ERROR_CODES = Object.freeze({
  CONFIG_FORBIDDEN: 'CONFIG_FORBIDDEN',
  INVALID_CONFIG: 'INVALID_CONFIG',
  EXPORT_FAILED: 'EXPORT_FAILED',
});

export class ConfigToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ConfigToolError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new ConfigToolError(code, message);
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

/**
 * Инструменты конфигурации процесса над одним store.
 *
 * @param {{store: object, actor?: 'user'|'lead'|'agent'|'system', agent?: string|null, root?: string, rulesVersion?: string}} params
 *   store - результат openStore; actor - кто вызывает (§16.1); agent - имя агента для actor=agent;
 *   root - корень проекта для относительных путей импорта/экспорта; rulesVersion - версия правил событий.
 */
export function createConfigTools({
  store, actor = 'lead', agent = null, root, rulesVersion = RULES_VERSION,
} = {}) {
  const required = ['settings', 'events'];
  if (!store || required.some((name) => !store[name]) || typeof store.transaction !== 'function'
    || typeof store.settings.all !== 'function' || typeof store.settings.get !== 'function') {
    throw new TypeError('createConfigTools.store: нужен открытый store (settings, events, transaction)');
  }
  if (!ACTORS.includes(actor)) throw new TypeError('createConfigTools.actor: один из ' + ACTORS.join(', '));
  requireText(rulesVersion, 'createConfigTools.rulesVersion');
  if (agent !== null) requireText(agent, 'createConfigTools.agent');
  if (root !== undefined && root !== null) requireText(root, 'createConfigTools.root');
  const projectRoot = path.resolve(root ?? (typeof store.file === 'string' && store.file && store.file !== ':memory:'
    ? path.dirname(path.dirname(store.file))
    : process.cwd()));

  /** Права: владелец всегда; оркестратор по свитчу; агент и system - отказ. */
  const assertAllowed = (tool) => {
    if (actor === 'user') return;
    if (actor === 'lead') {
      if (store.settings.get(LEAD_CAN_CHANGE_SETTINGS, true) === false) {
        fail(ERROR_CODES.CONFIG_FORBIDDEN,
          tool + ': ' + LEAD_CAN_CHANGE_SETTINGS + '=false - оркестратор не меняет конфигурацию процесса');
      }
      return;
    }
    fail(ERROR_CODES.CONFIG_FORBIDDEN,
      tool + ': конфигурация процесса - действие владельца или оркестратора, актор «' + actor + '» его не делает');
  };

  /**
   * config_show: действующий конфиг процесса (дефолты пакета под объявленным в store),
   * объявленные ключи store, плоские ключи с источником 'store'|'defaults', источники секций
   * и проблемы схемы store. Read-only.
   */
  const configShow = (args = {}) => {
    if (!isPlainObject(args)) throw new TypeError('config_show: аргументы - объект');
    assertAllowed('config_show');
    const snapshot = store.settings.all();
    const declared = processConfigFromSnapshot(snapshot);
    const problems = validateConfig(declared).map((problem) => ({
      ...problem,
      path: 'store' + (problem.path ? ':' + problem.path : ''),
    }));
    return {
      ok: true,
      file: store.file ?? null,
      config: mergeConfig(DEFAULT_CONFIG, declared),
      declared,
      keys: processKeysWithSources(snapshot),
      sources: processSectionSources(snapshot),
      problems,
    };
  };

  /**
   * config_import: план из файла JSON в store. По умолчанию dry-run (confirmRequired:true,
   * store не меняется); confirm:true пишет изменившиеся ключи одной транзакцией и на каждый
   * пишет событие settings_change (source=config_import). Невалидный файл отклоняется до записи.
   */
  const configImport = ({ from, confirm = false } = {}) => {
    assertAllowed('config_import');
    if (typeof confirm !== 'boolean') throw new TypeError('config_import.confirm: true или false');
    const sourceArg = requireText(from, 'config_import.from');
    const source = readConfigFile(sourceArg, { root: projectRoot });
    if (source.value === null) {
      fail(ERROR_CODES.INVALID_CONFIG,
        'config_import: нет источника: ' + sourceArg + (source.problem ? ' (' + source.problem.message + ')' : ''));
    }
    const snapshot = store.settings.all();
    const plan = planProjectConfigImport(source.value, snapshot);
    if (!plan.ok) fail(ERROR_CODES.INVALID_CONFIG, 'config_import: ' + plan.message);
    // k5949: ручку «без обходов» не выключает импорт конфига не от владельца - тот же
    // запрет, что у setting_change (иначе настройка снимается другим инструментом).
    if (forbidBypassOf(store.settings) && actor !== 'user'
      && plan.applied.some((change) => change.key === FORBID_BYPASS_SETTING && change.new === false)) {
      try {
        assertBypassAllowed({ source: store.settings, route: 'settings-bypass-switch', detail: 'config_import' });
      } catch (error) {
        if (error?.code !== BYPASS_ERROR_CODE) throw error;
        fail(ERROR_CODES.CONFIG_FORBIDDEN, 'config_import: ' + error.message);
      }
    }
    // Реестр §O.6 - последняя граница формы: ошибка реестра отклоняет весь импорт до записи.
    for (const change of plan.applied) {
      try {
        validateSetting(change.key, change.new);
      } catch (error) {
        fail(ERROR_CODES.INVALID_CONFIG, 'config_import: ' + error.message);
      }
    }
    const base = {
      ok: true,
      file: store.file ?? null,
      from: source.file,
      dryRun: confirm !== true,
      confirmRequired: confirm !== true,
      keys: Object.keys(plan.wanted).length,
      applied: plan.applied,
      unchanged: plan.unchanged,
      changed: false,
      eventIds: [],
    };
    if (confirm !== true || !plan.applied.length) return base;
    const eventIds = store.transaction(() => {
      for (const change of plan.applied) store.settings.set(change.key, change.new);
      return plan.applied.map((change) => store.events.append({
        kind: 'settings_change',
        cardId: null,
        agent,
        actor,
        rulesVersion,
        payload: {
          key: change.key,
          old: change.old,
          new: change.new,
          ownerInstruction: null,
          source: 'config_import',
          from: source.file,
        },
      }).id);
    });
    return { ...base, dryRun: false, confirmRequired: false, changed: true, eventIds };
  };

  /**
   * config_export: снимок процессных ключей store в формате process-config. Без to (или с
   * dryRun:true) файл не пишется - конфиг возвращается значением; с to - пишется UTF-8 JSON.
   */
  const configExport = ({ to = null, dryRun = false } = {}) => {
    assertAllowed('config_export');
    if (to !== null && to !== undefined) requireText(to, 'config_export.to');
    if (typeof dryRun !== 'boolean') throw new TypeError('config_export.dryRun: true или false');
    const snapshot = store.settings.all();
    const config = processConfigFromSnapshot(snapshot);
    const target = to ? path.resolve(projectRoot, to) : null;
    if (target && !dryRun) {
      try {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, JSON.stringify(config, null, 2) + '\n', 'utf8');
      } catch (error) {
        fail(ERROR_CODES.EXPORT_FAILED, 'config_export: файл не записан (' + target + '): ' + error.message);
      }
    }
    return {
      ok: true,
      file: store.file ?? null,
      target,
      dryRun,
      config,
      keys: Object.keys(settingsFromConfig(config)).length,
    };
  };

  return Object.freeze({ configShow, configImport, configExport });
}
