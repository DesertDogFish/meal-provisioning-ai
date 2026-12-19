/**
 * k4868: инструменты пула - pool_show / pool_change (App K, §13, §O.6, §16.4).
 *
 * Пул - настройка store pool.models: [{ model, count, maxWorkers, supportsImages }].
 * k5947: count 0 - модель выключена (запись остаётся, слотов и свободных мест у неё нет),
 * поэтому владельцу не нужно удалять запись, чтобы поставить «пул 0».
 * pool_show read-only: состав, занятость (открытые замеры) и свободные слоты.
 * pool_change меняет ОДНУ модель: владелец всегда, оркестратор - по инструкции владельца,
 * агент потока - отказ. Модель сверяется с каталогом профиля DSH (modelCatalog): не
 * зарегистрированная сохраняется в пул, но ответ честный - registered:false и сниппет
 * для cordis.patch.yml (§13.7). Каждое изменение - событие settings_change с old/new.
 * Без каталога (modelCatalog=null) pool_show отдаёт status unknown, а pool_change отказывает CONFIG:
 * состав пула из store виден, но регистрацию модели не определить.
 */
import fs from 'node:fs';
import path from 'node:path';

import { validateSetting } from '../store/settings.mjs';
import { busyAgents } from '../services/spawn.mjs';
import { availabilityForModel, splitModelRoute } from '../process/model-availability.mjs';
import { probeModel } from '../services/availability-probe.mjs';

export const RULES_VERSION = '1';
/** Акторы инструмента (§16.1). */
export const ACTORS = Object.freeze(['user', 'lead', 'agent']);
export const POOL_MODELS = 'pool.models';
/**
 * Потолок выборки открытых замеров: у журнала нет count-метода, а занятость нужна точная.
 * Открытых замеров не больше, чем живых агентов, так что выборка всегда полная.
 */
const OPEN_MEASUREMENTS_LIMIT = 1_000_000;
/** Журнал замеров проекта: те же start/finish, что читает spawn-guard. */
const METRICS_RAW = path.join('tasks', 'metrics-raw.jsonl');
/** Модель в пуле - строка вида provider/id (O.6): один слэш, без пробелов. */
const MODEL_PATTERN = /^[^/\s]+\/[^/\s]+$/;

export const ERROR_CODES = Object.freeze({
  POOL_FORBIDDEN: 'POOL_FORBIDDEN',
  NEEDS_OWNER_INSTRUCTION: 'NEEDS_OWNER_INSTRUCTION',
  INVALID_POOL: 'INVALID_POOL',
  CONFIG: 'CONFIG',
});

export class PoolToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'PoolToolError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new PoolToolError(code, message);
};

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value;
};

const optionalText = (value, name) => (value === null || value === undefined ? null : requireText(value, name));

/**
 * Готовый фрагмент профиля для незарегистрированной модели: плагин чужой файл не правит
 * (§13.7), поэтому отдаёт текст для cordis.patch.yml и строку allowedModels.
 */
function snippetFor(model) {
  const [provider, id] = model.split('/');
  return [
    '# cordis.patch.yml профиля DSH: провайдеру ' + provider + ' добавить модель',
    '- id: ' + provider,
    '  models:',
    '    - id: ' + id,
    '      contextWindow: <лимит контекста>',
    '      maxTokens: <лимит ответа>',
    '      input: [text]  # [text, image], если модель принимает картинки',
    '# allowedModels пресета orchestrator:',
    '#   - ' + model,
  ].join('\n');
}

/** Записи журнала: по JSON на строку; битая строка пропускается, а не роняет пул. */
function parseJournal(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line)];
      } catch {
        return [];
      }
    });
}

/**
 * Открытые старты журнала по агентам - тот же разбор, что у spawn-guard (liveTimers):
 * finish закрывает старт по start_ts, legacy finish без него - последний старт агента;
 * старт, после которого у агента был более поздний, осиротел и слот не держит.
 */
function openStarts(records) {
  const open = [];
  const lastStart = new Map();
  for (const record of records) {
    if (!record || typeof record !== 'object') continue;
    if (record.kind === 'start') {
      open.push(record);
      if (record.agent) lastStart.set(record.agent, record);
      continue;
    }
    if (record.kind !== 'finish') continue;
    if (record.start_ts) {
      const index = open.findIndex((start) => start.ts === record.start_ts);
      if (index >= 0) open.splice(index, 1);
      continue;
    }
    if (!record.agent) continue;
    const own = open.map((start, index) => ({ start, index })).filter(({ start }) => start.agent === record.agent);
    const sameCard = record.card ? own.filter(({ start }) => start.card === record.card) : [];
    const candidates = sameCard.length ? sameCard : own;
    if (candidates.length) open.splice(candidates[candidates.length - 1].index, 1);
  }
  const started = new Map();
  for (const start of open) {
    if (start.agent && lastStart.get(start.agent) === start) started.set(start.agent, start);
  }
  return started;
}

/**
 * Инструменты пула над одним хранилищем.
 *
 * @param {object} params
 *   store - открытый store (settings, events, measurements);
 *   actor - user|lead|agent; rulesVersion - версия правил для events.rules_version;
 *   modelCatalog - зарегистрированные в профиле DSH модели (строки provider/id) или null,
 *     когда каталог не получен: по нему считается status в pool_show и честный registered
 *     в pool_change (§13.7); без каталога pool_change отказывает CONFIG.
 */
export function createPoolTools({ store, actor = 'lead', rulesVersion = RULES_VERSION, modelCatalog = null, probe = null, now = () => new Date() } = {}) {
  if (!store || typeof store.settings?.get !== 'function' || typeof store.settings?.set !== 'function'
    || typeof store.events?.append !== 'function' || typeof store.measurements?.list !== 'function') {
    throw new TypeError('createPoolTools.store: нужен открытый store (settings, events, measurements)');
  }
  if (!ACTORS.includes(actor)) throw new TypeError('createPoolTools.actor: один из ' + ACTORS.join(', '));
  requireText(rulesVersion, 'createPoolTools.rulesVersion');
  if (modelCatalog !== null
    && (!Array.isArray(modelCatalog) || modelCatalog.some((model) => typeof model !== 'string' || !model.trim()))) {
    throw new TypeError('createPoolTools.modelCatalog: массив зарегистрированных моделей профиля (provider/id) или null обязателен');
  }
  if (probe !== null && typeof probe !== 'function') throw new TypeError('createPoolTools.probe: функция пробы или null');
  if (typeof now !== 'function') throw new TypeError('createPoolTools.now: функция часов обязательна');
  const nowDate = () => {
    const value = now();
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) throw new TypeError('createPoolTools.now: дата не разобрана');
    return date;
  };
  const registered = modelCatalog === null ? null : new Set(modelCatalog.map((model) => model.trim()));

  const entries = () => {
    const value = store.settings.get(POOL_MODELS, []);
    return Array.isArray(value) ? value : [];
  };

  /**
   * Журнал замеров рядом с БД главного checkout: <root>/.dsh/orchestrator.db -> <root>/tasks/metrics-raw.jsonl.
   * БД открыта не из .dsh проекта - журнала нет, занятость остаётся только из store.
   */
  const journalFile = () => {
    const dbFile = typeof store.file === 'string' ? store.file : '';
    const dshDir = dbFile ? path.dirname(dbFile) : '';
    return dshDir && path.basename(dshDir) === '.dsh' ? path.join(path.dirname(dshDir), METRICS_RAW) : null;
  };

  /** Открытые старты журнала; нет файла или он не рядом с проектом - пусто, а не падение. */
  const journalStarts = () => {
    const file = journalFile();
    if (!file) return new Map();
    try {
      return openStarts(parseJournal(fs.readFileSync(file, 'utf8')));
    } catch {
      return new Map();
    }
  };

  /**
   * Занятость по моделям: открытые замеры store и открытые старты журнала metrics-raw.
   * Агент держит один слот, поэтому замер, видимый в обоих источниках, считается один раз;
   * модель журнала важнее - её же видит spawn-guard.
   */
  const busyByModel = () => {
    const byAgent = new Map();
    for (const [agent, start] of journalStarts()) {
      byAgent.set(agent, typeof start.model === 'string' ? start.model.trim() : '');
    }
    const busy = new Map();
    const count = (model) => {
      const name = typeof model === 'string' ? model.trim() : '';
      if (name) busy.set(name, (busy.get(name) ?? 0) + 1);
    };
    for (const measurement of store.measurements.list({ open: true, limit: OPEN_MEASUREMENTS_LIMIT })) {
      const agent = typeof measurement.agent === 'string' ? measurement.agent : '';
      if (!agent) {
        count(measurement.model);
        continue;
      }
      if (!byAgent.get(agent)) byAgent.set(agent, typeof measurement.model === 'string' ? measurement.model.trim() : '');
    }
    // k5932: тот же источник занятости, что у spawn_request/экрана «Агенты»:
    // карточка running + открытый замер + свежий heartbeat живой сессии.
    for (const agent of busyAgents(store, { now: new Date() })) {
      const name = typeof agent?.name === 'string' ? agent.name : '';
      if (!name) continue;
      if (!byAgent.get(name)) byAgent.set(name, typeof agent.model === 'string' ? agent.model.trim() : '');
    }
    for (const model of byAgent.values()) count(model);
    return busy;
  };

  /**
   * O.6: maxWorkers необязателен; без него предел кодера равен объявленному count.
   * k5947: count 0 - модель выключена: действующий предел 0, даже если в записи остался
   * старый maxWorkers (он вернётся, когда владелец снова включит модель).
   */
  const effectiveMaxWorkers = (entry) => {
    if (entry.count === 0) return 0;
    return Number.isInteger(entry.maxWorkers) ? entry.maxWorkers : entry.count;
  };

  /** status модели: без каталога честно unknown, а не выдуманный unregistered (§13.7). */
  const statusOf = (model) => {
    if (registered === null) return 'unknown';
    return registered.has(model) ? 'active' : 'unregistered';
  };

  /**
   * pool_show: read-only для всех акторов, событий не пишет. status - active|unregistered|unknown (§13.7).
   * k5935: availability - состояние модели (active|cooldown, until, countdown, окно, причина,
   * последняя проба); в cooldown свободных слотов нет (free=0), даже если busy неполный.
   */
  const poolShow = () => {
    const busy = busyByModel();
    const at = nowDate();
    return entries().map((entry) => {
      const maxWorkers = effectiveMaxWorkers(entry);
      const busyCount = busy.get(entry.model) ?? 0;
      const availability = availabilityForModel({ store, model: entry.model, now: at });
      const available = availability.available !== false;
      return {
        model: entry.model,
        count: entry.count,
        maxWorkers,
        supportsImages: entry.supportsImages === true,
        status: statusOf(entry.model),
        busy: busyCount,
        free: available ? Math.max(0, maxWorkers - busyCount) : 0,
        availability,
      };
    });
  };

  /** Права ручной пробы: владелец или оркестратор; агент потока - отказ. */
  const assertCanProbe = (instruction) => {
    if (actor === 'user' || actor === 'lead') return;
    fail(ERROR_CODES.POOL_FORBIDDEN, 'pool_probe: ручная проба - владелец или оркестратор; агент потока только смотрит pool_show');
  };

  /**
   * pool_probe (k5935): ручная принудительная проба реальным минимальным запросом.
   * model - одна модель пула; без model - все модели пула, которые сейчас недоступны
   * (активный cooldown или state != ok). Успех снимает недоступность, неудача обновляет окно.
   */
  const poolProbe = async ({ model = null } = {}) => {
    assertCanProbe();
    if (typeof probe !== 'function') {
      fail(ERROR_CODES.CONFIG, 'pool_probe: реальная проба недоступна - в профиле DSH нет сервиса llm');
    }
    const at = nowDate();
    const targets = [];
    if (model !== null && model !== undefined) {
      const name = requireText(model, 'pool_probe.model');
      if (!MODEL_PATTERN.test(name)) fail(ERROR_CODES.INVALID_POOL, 'pool_probe.model: ожидается provider/id, получено «' + name + '»');
      targets.push(name);
    } else {
      for (const entry of entries()) {
        const info = availabilityForModel({ store, model: entry.model, now: at });
        let rowState = null;
        try {
          const route = splitModelRoute(entry.model);
          rowState = store.modelAvailability?.get
            ? (store.modelAvailability.get(route.provider, route.model)?.state ?? store.modelAvailability.get(route.provider, null)?.state ?? null)
            : null;
        } catch { /* невалидный маршрут в пуле пропускаем */ }
        if (info.available === false || (rowState !== null && rowState !== 'ok')) {
          if (!targets.includes(entry.model)) targets.push(entry.model);
        }
      }
    }
    const results = [];
    for (const target of targets) {
      results.push(await probeModel({
        store, model: target, probe, now: at, trigger: 'manual', evidence: { actor },
      }));
    }
    return {
      probedAt: at.toISOString(),
      count: results.length,
      results,
    };
  };

  const append = (payload) => store.events.append({
    kind: 'settings_change', cardId: null, agent: null, actor, rulesVersion, payload,
  });

  const requireCount = (value, name) => {
    if (!Number.isInteger(value) || value < 0) fail(ERROR_CODES.INVALID_POOL, name + ': целое число >= 0 обязательно');
    return value;
  };

  /** Права pool_change (§16.4, App K): владелец всегда, оркестратор по инструкции, агент - нет. */
  const assertCanChange = (instruction) => {
    if (actor === 'user') return;
    if (actor === 'lead') {
      if (!instruction) {
        fail(ERROR_CODES.NEEDS_OWNER_INSTRUCTION, 'pool_change: нужна явная команда владельца - повтори с ownerInstruction (цитата или пересказ)');
      }
      return;
    }
    fail(ERROR_CODES.POOL_FORBIDDEN, 'pool_change: пул меняет владелец или оркестратор по команде владельца; агент потока - только pool_show');
  };

  /**
   * pool_change: меняет ровно одну модель, остальные записи пула не трогает.
   * Ответ: {ok, changed, registered, model, count, maxWorkers, old?, eventId?}; у незарегистрированной
   * модели ещё reason и snippet - строка сохранена, но спавн её не увидит до регистрации (§13.7).
   */
  const poolChange = ({ model, count, maxWorkers, ownerInstruction = null } = {}) => {
    if (registered === null) {
      fail(ERROR_CODES.CONFIG, 'pool_change: каталог моделей профиля DSH недоступен - регистрация модели не определяется; нужен профиль DSH с сервисом llm');
    }
    const name = requireText(model, 'pool_change.model');
    const instruction = optionalText(ownerInstruction, 'pool_change.ownerInstruction');
    if (!MODEL_PATTERN.test(name)) fail(ERROR_CODES.INVALID_POOL, 'pool_change.model: ожидается provider/id, получено «' + name + '»');
    if (count === undefined && maxWorkers === undefined) fail(ERROR_CODES.INVALID_POOL, 'pool_change: нужен count или maxWorkers');
    const nextCount = count === undefined ? undefined : requireCount(count, 'pool_change.count');
    const nextMaxWorkers = maxWorkers === undefined ? undefined : requireCount(maxWorkers, 'pool_change.maxWorkers');
    assertCanChange(instruction);

    const current = entries();
    const index = current.findIndex((entry) => entry.model === name);
    const oldEntry = index >= 0 ? current[index] : null;
    const newEntry = {
      ...(oldEntry ?? { model: name, count: nextCount ?? 1 }),
      ...(nextCount === undefined ? {} : { count: nextCount }),
      ...(nextMaxWorkers === undefined ? {} : { maxWorkers: nextMaxWorkers }),
    };
    const next = index >= 0
      ? current.map((entry, position) => (position === index ? newEntry : entry))
      : [...current, newEntry];
    // Реестр §O.6 - последняя граница формы pool.models (store), а не своя копия схемы.
    try {
      validateSetting(POOL_MODELS, next);
    } catch (error) {
      fail(ERROR_CODES.INVALID_POOL, error.message);
    }

    const isRegistered = registered.has(name);
    const answer = {
      ok: true,
      changed: false,
      registered: isRegistered,
      model: name,
      count: newEntry.count,
      maxWorkers: effectiveMaxWorkers(newEntry),
    };
    if (!isRegistered) {
      answer.reason = 'модель «' + name + '» не зарегистрирована в профиле DSH: строка пула сохранена, но спавн её не увидит до записи в cordis.patch.yml и allowedModels';
      answer.snippet = snippetFor(name);
    }
    const unchanged = oldEntry
      && oldEntry.count === newEntry.count && oldEntry.maxWorkers === newEntry.maxWorkers;
    if (unchanged) return answer;

    const event = store.transaction(() => {
      store.settings.set(POOL_MODELS, next);
      return append({ key: POOL_MODELS, old: current, new: next, ownerInstruction: instruction });
    });
    return {
      ...answer,
      changed: true,
      old: oldEntry ? { count: oldEntry.count, maxWorkers: effectiveMaxWorkers(oldEntry) } : null,
      eventId: event.id,
    };
  };

  return Object.freeze({ poolShow, poolChange, poolProbe });
}
