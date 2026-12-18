/**
 * Инструменты экспериментальной петли (§15): experiment_list / experiment_start / experiment_stop.
 *
 * Эксперименты - это store-репозиторий (в текущем фасаде store.settings.experiments,
 * контракт брифа - store.experiments), журнал - store.events. Видов experiment_started /
 * experiment_stopped в реестре O.2 нет, а срез не меняет существующие файлы: жизненный цикл
 * пишется зарегистрированным settings_change с маркером experimentEvent, поэтому валидатор
 * реестра не обходится и второго источника правды не появляется.
 */
import { nowIso } from '../store/db.mjs';

/** Префикс ключа настройки в событии жизненного цикла: experiments.<id>. */
export const EXPERIMENTS_SETTING_PREFIX = 'experiments.';
/** Акторы инструмента (§16.1): агент потока только читает эксперименты. */
export const ACTORS = Object.freeze(['user', 'lead', 'agent']);
/** Статусы репозитория экспериментов (schema.sql). */
export const EXPERIMENT_STATUSES = Object.freeze(['running', 'adopted', 'reverted', 'extended', 'set_aside']);
/** Маркеры жизненного цикла в payload события: чего именно бриф требует эксперимент_started/stopped. */
export const EXPERIMENT_EVENTS = Object.freeze({
  STARTED: 'experiment_started',
  STOPPED: 'experiment_stopped',
});
/** Ручной стоп возвращает флаг к руке A: ближайший статус - reverted (как в панели). */
const STOPPED_STATUS = 'reverted';
const DEFAULT_N_STOP_CARDS = 15;
const DEFAULT_N_STOP_EVENTS = 50;

export const ERROR_CODES = Object.freeze({
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  EXPERIMENT_NOT_FOUND: 'EXPERIMENT_NOT_FOUND',
  CONFIG: 'CONFIG',
});

export class ExperimentToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ExperimentToolError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new ExperimentToolError(code, message);
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const requireArgs = (args, name) => {
  if (!isPlainObject(args)) fail(ERROR_CODES.INVALID_ARGUMENT, name + ': аргументы - объект');
  return args;
};

const requireText = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) fail(ERROR_CODES.INVALID_ARGUMENT, name + ': непустая строка обязательна');
  return value.trim();
};

/** Рука A/B: колонка events.arm принимает только 0, 1 или null. */
const optionalArm = (value) => {
  if (value === undefined || value === null) return null;
  if (value !== 0 && value !== 1) {
    fail(ERROR_CODES.INVALID_ARGUMENT, 'experiment_start.arm: 0 (A), 1 (B) или пропуск, получено ' + String(value));
  }
  return value;
};

const optionalRulesVersion = (value) => {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' || !value.trim()) {
    fail(ERROR_CODES.INVALID_ARGUMENT, 'experiment_start.rulesVersion: непустая строка или пропуск');
  }
  return value.trim();
};

/** Репозиторий экспериментов: store.experiments (контракт) или store.settings.experiments (фасад store). */
function experimentsRepository(store) {
  const repository = store?.experiments ?? store?.settings?.experiments;
  const methods = ['create', 'get', 'list', 'update'];
  if (!repository || methods.some((method) => typeof repository[method] !== 'function')) {
    fail(ERROR_CODES.CONFIG,
      'createExperimentTools.store: нужен открытый store с репозиторием experiments (' + methods.join(', ') + ')');
  }
  return repository;
}

/**
 * Инструменты эксперимента над одним хранилищем.
 *
 * @param {{store: object, actor?: 'user'|'lead'|'agent'}} params
 *   store - результат openStore; actor - кто вызывает (§16.1): старт и стоп - lead/user,
 *   список - любой, включая агента потока.
 */
export function createExperimentTools({ store, actor = 'lead' } = {}) {
  const experiments = experimentsRepository(store);
  if (typeof store.events?.append !== 'function') {
    fail(ERROR_CODES.CONFIG, 'createExperimentTools.store: нужен открытый store с events.append для журнала экспериментов');
  }
  if (typeof store.transaction !== 'function') {
    fail(ERROR_CODES.CONFIG, 'createExperimentTools.store: нужен открытый store с transaction (старт/стоп и событие - атомарно)');
  }
  if (!ACTORS.includes(actor)) {
    fail(ERROR_CODES.INVALID_ARGUMENT, 'createExperimentTools.actor: один из ' + ACTORS.join(', '));
  }

  let sequence = 0;

  const setting = (key, fallback) => store.settings?.get?.(key, fallback) ?? fallback;

  /** id эксперимента: уникальный в репозитории, с суффиксом-счётчиком (порядок id = порядок старта). */
  const nextId = () => {
    const stamp = Date.now().toString(36);
    let id;
    do {
      id = 'exp-' + stamp + '-' + String(sequence).padStart(3, '0');
      sequence += 1;
    } while (experiments.get(id));
    return id;
  };

  const appendLifecycle = (experiment, experimentEvent, { arm = null, rulesVersion = '', previous = null } = {}) =>
    store.events.append({
      kind: 'settings_change',
      cardId: null,
      agent: null,
      actor,
      expId: experiment.id,
      arm,
      rulesVersion,
      payload: {
        key: EXPERIMENTS_SETTING_PREFIX + experiment.id,
        old: previous,
        new: experiment,
        experimentEvent,
      },
    });

  /** Старт и стоп - действие оркестратора или владельца; агент потока только читает. */
  const requireManager = (action) => {
    if (actor === 'user' || actor === 'lead') return;
    fail(ERROR_CODES.INVALID_ARGUMENT,
      action + ': эксперимент запускает и останавливает оркестратор или владелец, агент потока - только experiment_list');
  };

  /**
   * Пре-регистрация старта: реестр рычагов (§15.3) в этом срезе не заведён, поэтому в запись
   * идёт то, что известно (ключ рычага и n_stop из настроек), а метрика/направление/порог -
   * метка рычага и нейтральные значения до отдельного среза.
   */
  const createExperiment = ({ id, lever, rulesVersion }) => {
    const values = { A: store.settings?.get?.(lever, null) ?? null, B: null };
    try {
      return experiments.create({
        id,
        leverId: lever,
        title: lever,
        flagKey: lever,
        metric: lever,
        direction: 'up',
        thresholdPct: 0,
        nStopCards: setting('experiments.nStopCards', DEFAULT_N_STOP_CARDS),
        nStopEvents: setting('experiments.nStopEvents', DEFAULT_N_STOP_EVENTS),
        status: 'running',
        priors: {},
        decisionRule: { armValues: values, rulesVersion: rulesVersion || null },
        startedAt: nowIso(),
      });
    } catch (error) {
      if (error instanceof TypeError || error instanceof RangeError) {
        fail(ERROR_CODES.INVALID_ARGUMENT, 'experiment_start: ' + error.message);
      }
      throw error;
    }
  };

  const updateExperiment = (id, reason) => {
    const stoppedAt = nowIso();
    const updated = experiments.update(id, {
      status: STOPPED_STATUS,
      result: { reason, stoppedBy: actor, stoppedAt },
      stoppedAt,
    });
    if (!updated) fail(ERROR_CODES.EXPERIMENT_NOT_FOUND, 'experiment_stop: эксперимента «' + id + '» уже нет');
    return updated;
  };

  /** Список экспериментов: свежие фильтры по статусу репозитория, без выдуманных состояний. */
  const experimentList = (args = {}) => {
    const { status } = requireArgs(args, 'experiment_list');
    if (status !== undefined && status !== null && !EXPERIMENT_STATUSES.includes(status)) {
      fail(ERROR_CODES.INVALID_ARGUMENT,
        'experiment_list.status: одно из ' + EXPERIMENT_STATUSES.join(', ') + ', получено «' + String(status) + '»');
    }
    const list = experiments.list();
    return status === undefined || status === null ? list : list.filter((experiment) => experiment.status === status);
  };

  /** Старт эксперимента: running-запись и событие experiment_started одной транзакцией. */
  const experimentStart = (args = {}) => {
    const { name, arm, rulesVersion } = requireArgs(args, 'experiment_start');
    requireManager('experiment_start');
    const lever = requireText(name, 'experiment_start.name');
    const armValue = optionalArm(arm);
    const version = optionalRulesVersion(rulesVersion);
    const outcome = store.transaction(() => {
      const experiment = createExperiment({ id: nextId(), lever, rulesVersion: version });
      const event = appendLifecycle(experiment, EXPERIMENT_EVENTS.STARTED, { arm: armValue, rulesVersion: version });
      return { experiment, event };
    });
    return { ok: true, experiment: outcome.experiment, eventId: outcome.event.id };
  };

  /** Стоп эксперимента: только running, повторный стоп - отказ; событие experiment_stopped в той же транзакции. */
  const experimentStop = (args = {}) => {
    const { id, reason } = requireArgs(args, 'experiment_stop');
    requireManager('experiment_stop');
    const experimentId = requireText(id, 'experiment_stop.id');
    const stopReason = requireText(reason, 'experiment_stop.reason');
    const current = experiments.get(experimentId);
    if (!current) {
      fail(ERROR_CODES.EXPERIMENT_NOT_FOUND,
        'experiment_stop: эксперимента «' + experimentId + '» нет; experiment_list покажет известные');
    }
    if (current.status !== 'running') {
      fail(ERROR_CODES.INVALID_ARGUMENT,
        'experiment_stop: эксперимент «' + experimentId + '» уже не идёт (status=' + current.status + ') - повторный стоп отклонён');
    }
    const outcome = store.transaction(() => {
      const experiment = updateExperiment(experimentId, stopReason);
      const event = appendLifecycle(experiment, EXPERIMENT_EVENTS.STOPPED, {
        rulesVersion: current.decisionRule?.rulesVersion ?? '',
        previous: current,
      });
      return { experiment, event };
    });
    return { ok: true, experiment: outcome.experiment, eventId: outcome.event.id };
  };

  return Object.freeze({ experimentList, experimentStart, experimentStop });
}
