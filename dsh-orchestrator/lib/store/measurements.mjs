// Замеры работы агентов (k4636, k4678): старт/финиш, оценка, сложность, этапы и счётчики прогона.
//
// k5930: замер - НАБОР СЕГМЕНТОВ одной работы, а не один интервал. Стоп агента закрывает
// сегмент (пауза), старт открывает следующий; замер закрывается только по Done/отмене.
// Сумма работы = сумма сегментов, паузы видны отдельно (см. measurement-segments.mjs).
import { nowIso, parseComplexity, withTransaction } from './db.mjs';
import { normalizeSegments, openSegmentIndex } from '../measurement-segments.mjs';

/** Сегменты из JSON-колонки: битый JSON - пусто (дальше фолбэк на start/finish). */
function parseSegments(raw) {
  if (raw === null || raw === undefined || raw === '') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Строка measurements -> запись store (сегменты нормализуются, старые строки - из start/finish). */
export const measurementFromRow = (row) => {
  if (!row) return null;
  return {
    id: Number(row.id),
    cardId: row.card_id,
    agent: row.agent,
    model: row.model,
    startTs: row.start_ts,
    finishTs: row.finish_ts,
    estimateMin: row.estimate_min,
    complexity: row.complexity,
    stages: row.stages_json === null ? [] : JSON.parse(row.stages_json),
    // Старые строки до v16 сегментов не имеют: работа восстанавливается из start/finish.
    segments: normalizeSegments(parseSegments(row.segments_json), { startTs: row.start_ts, finishTs: row.finish_ts }),
    collapsedInto: row.collapsed_into ?? null,
    stagesSource: row.stages_source,
    // У строк, записанных до миграции k4678, новых полей нет: null значит «не мерили», а не ноль.
    tokensIn: row.tokens_in,
    tokensOut: row.tokens_out,
    toolCalls: row.tool_calls,
    retries: row.retries,
    rounds: row.rounds,
  };
};

const toMeasurement = measurementFromRow;

export const STAGES_SOURCES = Object.freeze(['agent', 'hooks', 'mixed']);

/** Сложность в v3 - INTEGER 1..5: «C3» и 3 означают одно, мусор отклоняется, а не хранится текстом. */
const complexityValue = (value) => {
  if (value === null || value === undefined) return null;
  const parsed = parseComplexity(value);
  if (parsed === null) throw new TypeError('measurements.complexity: C1..C5, 1..5 или null');
  return parsed;
};

const stagesJson = (stages) => {
  if (!Array.isArray(stages)) throw new TypeError('measurements.stages: массив обязателен');
  return JSON.stringify(stages);
};

/** Счётчик метрики: null/undefined - не мерили; иначе целое >= 0. */
const counter = (value, name) => {
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(value) || value < 0) throw new TypeError(name + ': целое число >= 0 или null');
  return value;
};

/** Хвост сегментов с закрытым открытым сегментом: возвращает новый массив. */
function withClosedSegment(segments, atIso) {
  const copy = segments.map((segment) => ({ ...segment }));
  const index = openSegmentIndex(copy);
  if (index < 0) return copy;
  const start = Date.parse(copy[index].startTs);
  const at = Date.parse(atIso);
  const end = Number.isFinite(at) ? Math.max(start, at) : start;
  copy[index].endTs = new Date(end).toISOString();
  return copy;
}

export function createMeasurementsRepository(db) {
  const getStmt = db.prepare('SELECT * FROM measurements WHERE id = ?');
  const insertStmt = db.prepare(
    'INSERT INTO measurements (card_id, agent, model, start_ts, finish_ts, estimate_min, complexity, stages_json, segments_json, stages_source, tokens_in, tokens_out, tool_calls, retries, rounds)'
    + ' VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const finishStmt = db.prepare(
    'UPDATE measurements SET finish_ts = ?, stages_json = COALESCE(?, stages_json),'
    + ' stages_source = COALESCE(?, stages_source), tokens_in = COALESCE(?, tokens_in),'
    + ' tokens_out = COALESCE(?, tokens_out), tool_calls = COALESCE(?, tool_calls),'
    + ' retries = COALESCE(?, retries), rounds = COALESCE(?, rounds) WHERE id = ?',
  );
  const segmentsStmt = db.prepare('UPDATE measurements SET segments_json = ? WHERE id = ?');
  const collapseStmt = db.prepare('UPDATE measurements SET collapsed_into = ? WHERE id = ?');
  const mergeStmt = db.prepare(
    'UPDATE measurements SET estimate_min = COALESCE(estimate_min, ?), complexity = COALESCE(complexity, ?),'
    + ' model = COALESCE(model, ?), stages_json = ?, segments_json = ? WHERE id = ?',
  );
  const stagesStmt = db.prepare('UPDATE measurements SET stages_json = ?, stages_source = ? WHERE id = ?');
  const mergeSessionStmt = db.prepare(
    'UPDATE measurements SET stages_json = ?, stages_source = ?, tokens_in = ?, tokens_out = ?,'
    + ' tool_calls = ?, retries = ?, rounds = ? WHERE id = ?',
  );
  const activeStmt = db.prepare(
    'SELECT * FROM measurements WHERE agent = ? AND finish_ts IS NULL ORDER BY start_ts DESC, id DESC LIMIT 1',
  );
  const openPairStmt = db.prepare(
    'SELECT * FROM measurements WHERE card_id = ? AND agent = ? AND finish_ts IS NULL ORDER BY start_ts, id',
  );
  const openAllStmt = db.prepare('SELECT * FROM measurements WHERE finish_ts IS NULL ORDER BY card_id, agent, start_ts, id');
  const byStartStmt = db.prepare(
    "SELECT * FROM measurements WHERE start_ts = ? AND COALESCE(agent, '') = ? ORDER BY id DESC LIMIT 1",
  );
  const enrichStmt = db.prepare(
    'UPDATE measurements SET card_id = COALESCE(card_id, ?), model = COALESCE(model, ?),'
    + ' estimate_min = COALESCE(estimate_min, ?), complexity = COALESCE(complexity, ?) WHERE id = ?',
  );

  /**
   * Запись замера: finishTs не передан - замер открыт (таймер идёт), метрики необязательны.
   * segments - набор работы; пусто - один сегмент от startTs до finishTs (старый контракт).
   */
  const add = ({
    cardId = null, agent = null, model = null, startTs = nowIso(), finishTs = null, estimateMin = null,
    complexity = null, stages = [], segments = [], stagesSource = 'agent', tokensIn = null, tokensOut = null,
    toolCalls = null, retries = null, rounds = null,
  } = {}) => {
    if (!STAGES_SOURCES.includes(stagesSource)) {
      throw new TypeError('measurements.stagesSource: одно из ' + STAGES_SOURCES.join('|'));
    }
    const workSegments = normalizeSegments(segments, { startTs, finishTs });
    const result = insertStmt.run(
      cardId, agent, model, startTs, finishTs, estimateMin, complexityValue(complexity), stagesJson(stages),
      JSON.stringify(workSegments), stagesSource,
      counter(tokensIn, 'measurements.tokensIn'), counter(tokensOut, 'measurements.tokensOut'),
      counter(toolCalls, 'measurements.toolCalls'), counter(retries, 'measurements.retries'),
      counter(rounds, 'measurements.rounds'),
    );
    return toMeasurement(getStmt.get(result.lastInsertRowid));
  };
  /**
   * Финиш закрывает замер и открытый сегмент работы; stages/счётчики не переданы - поля
   * остаются как были. Счётчики - целое >= 0 или null (null значит «не мерили», не ноль).
   */
  const finish = (id, {
    finishTs = nowIso(), stages, stagesSource, tokensIn, tokensOut, toolCalls, retries, rounds,
  } = {}) => {
    const validateSource = stagesSource === undefined || stagesSource === null
      ? null
      : (STAGES_SOURCES.includes(stagesSource) ? stagesSource : (() => { throw new TypeError('measurements.stagesSource: одно из ' + STAGES_SOURCES.join('|')); })());
    const existing = toMeasurement(getStmt.get(id));
    if (existing) segmentsStmt.run(JSON.stringify(withClosedSegment(existing.segments, finishTs)), id);
    finishStmt.run(
      finishTs,
      stages === undefined ? null : stagesJson(stages),
      validateSource,
      tokensIn === undefined ? null : counter(tokensIn, 'measurements.tokensIn'),
      tokensOut === undefined ? null : counter(tokensOut, 'measurements.tokensOut'),
      toolCalls === undefined ? null : counter(toolCalls, 'measurements.toolCalls'),
      retries === undefined ? null : counter(retries, 'measurements.retries'),
      rounds === undefined ? null : counter(rounds, 'measurements.rounds'),
      id,
    );
    return toMeasurement(getStmt.get(id));
  };

  /**
   * Идемпотентная запись по ключу (agent, startTs) - легаси-путь переноса журнала в store:
   * нет строки - добавить, открытая - дозаполнить и при finishTs закрыть, закрытая - не трогать.
   */
  const upsert = ({
    cardId = null, agent = null, model = null, startTs, finishTs = null, estimateMin = null,
    complexity = null, stages = [],
  } = {}) => {
    if (!startTs) throw new TypeError('measurements.upsert: startTs обязателен');
    const existing = toMeasurement(byStartStmt.get(startTs, agent ?? ''));
    if (!existing) return { measurement: add({ cardId, agent, model, startTs, finishTs, estimateMin, complexity, stages }), created: true, closed: false };
    if (existing.finishTs !== null) return { measurement: existing, created: false, closed: false };
    enrichStmt.run(cardId, model, estimateMin, complexityValue(complexity), existing.id);
    if (finishTs === null) return { measurement: toMeasurement(getStmt.get(existing.id)), created: false, closed: false };
    const measurement = finish(existing.id, { finishTs, stages: stages.length ? stages : undefined });
    return { measurement, created: false, closed: true };
  };

  return {
    add,
    finish,
    upsert,
    /** Дозаполнение оценки/сложности/модели без перезаписи уже записанного. */
    enrich(id, { cardId = null, model = null, estimateMin = null, complexity = null } = {}) {
      enrichStmt.run(cardId, model, estimateMin, complexityValue(complexity), id);
      return toMeasurement(getStmt.get(id));
    },
    /**
     * Продолжение работы: если замер открыт и на паузе - открыть новый сегмент.
     * Идемпотентно: открытый сегмент уже идёт - ничего не меняется. Закрытый замер не оживает.
     */
    openSegment(id, at = nowIso()) {
      return withTransaction(db, () => {
        const existing = toMeasurement(getStmt.get(id));
        if (!existing || existing.finishTs !== null) return existing;
        if (openSegmentIndex(existing.segments) >= 0) return existing;
        const segments = existing.segments.map((segment) => ({ ...segment }));
        const lastEnd = segments.length ? Date.parse(segments[segments.length - 1].endTs) : NaN;
        const requested = Date.parse(at);
        const start = Number.isFinite(requested)
          ? Math.max(requested, Number.isFinite(lastEnd) ? lastEnd : requested)
          : (Number.isFinite(lastEnd) ? lastEnd : Date.now());
        segments.push({ startTs: new Date(start).toISOString(), endTs: null });
        segmentsStmt.run(JSON.stringify(segments), id);
        return toMeasurement(getStmt.get(id));
      });
    },
    /** Пауза: закрыть открытый сегмент, замер остаётся открытым до Done/отмены. Идемпотентно. */
    closeSegment(id, at = nowIso()) {
      return withTransaction(db, () => {
        const existing = toMeasurement(getStmt.get(id));
        if (!existing) return null;
        if (openSegmentIndex(existing.segments) < 0) return existing;
        segmentsStmt.run(JSON.stringify(withClosedSegment(existing.segments, at)), id);
        return toMeasurement(getStmt.get(id));
      });
    },
    /**
     * Итоги сессии субагента в открытый замер при паузе: этапы сливаются без дублей
     * (источник становится mixed), счётчики складываются, null значит «не мерили».
     * Замер НЕ закрывается - закрытие только по Done/отмене карточки.
     */
    mergeSession(id, {
      stages = [], stagesSource = null, tokensIn = null, tokensOut = null, toolCalls = null, retries = null, rounds = null,
    } = {}) {
      return withTransaction(db, () => {
        const current = toMeasurement(getStmt.get(id));
        if (!current) return null;
        // Этапы сессии ДОБАВЛЯЮТСЯ, а не дедуплицируются по значению: два куска
        // одного этапа с одинаковыми секундами - это два куска работы, их сумма важна.
        const incoming = Array.isArray(stages) ? stages : [];
        const merged = [...current.stages, ...incoming];
        const source = current.stages.length && incoming.length
          ? 'mixed'
          : (stagesSource ?? current.stagesSource);
        const sum = (a, b) => (a === null && b === null ? null : (a ?? 0) + (b ?? 0));
        mergeSessionStmt.run(
          JSON.stringify(merged), source,
          sum(current.tokensIn, tokensIn), sum(current.tokensOut, tokensOut),
          sum(current.toolCalls, toolCalls), sum(current.retries, retries), sum(current.rounds, rounds),
          id,
        );
        return toMeasurement(getStmt.get(id));
      });
    },
    /**
     * Добавление этапа - чтение-изменение-запись под транзакцией, чтобы этапы не терялись.
     * k5933: если до этого этапы пришли из hooks, а теперь их пишет агент (stage_report/
     * agent-timer stage), источник становится mixed - видно оба источника.
     */
    appendStage(id, stage) {
      return withTransaction(db, () => {
        const current = toMeasurement(getStmt.get(id));
        if (!current) return null;
        const stages = [...current.stages, stage];
        const source = current.stages.length && current.stagesSource === 'hooks' ? 'mixed' : current.stagesSource;
        stagesStmt.run(JSON.stringify(stages), source, id);
        return toMeasurement(getStmt.get(id));
      });
    },
    /** Незакрытый замер агента (таймер) или null. */
    activeFor: (agent) => toMeasurement(activeStmt.get(agent)),
    /** Замер по ключу идемпотентности (agent, start_ts) или null - импорт журнала и upsert. */
    findByStart: (startTs, agent = null) => toMeasurement(byStartStmt.get(startTs, agent ?? '')),
    /** Незакрытый замер именно этой карточки и агента (порядок - старые первыми) - ключ идемпотентности. */
    openFor: (cardId, agent) => openPairStmt.all(cardId, agent).map(toMeasurement),
    /** Все незакрытые замеры: чистка дублей и пауз. */
    openAll: () => openAllStmt.all().map(toMeasurement),
    get: (id) => toMeasurement(getStmt.get(id)),
    /**
     * Свежие замеры первыми; фильтры - данные, а не режимы. since/until - по start_ts (ISO-8601).
     * Открытые замеры (finish_ts IS NULL) выбираются явно open: true: сортировка идёт по
     * start_ts, и лимит режет выборку ДО фильтра в JavaScript - иначе открытый замер
     * старого агента молча теряется.
     */
    list({ cardId, agent, model, since, until, open, limit = 100 } = {}) {
      const where = [];
      const values = [];
      if (cardId !== undefined) {
        where.push('card_id = ?');
        values.push(cardId);
      }
      if (agent !== undefined) {
        where.push('agent = ?');
        values.push(agent);
      }
      if (model !== undefined) {
        where.push('model = ?');
        values.push(model);
      }
      if (since !== undefined) {
        where.push('start_ts >= ?');
        values.push(since);
      }
      if (until !== undefined) {
        where.push('start_ts <= ?');
        values.push(until);
      }
      if (open !== undefined) {
        where.push(open ? 'finish_ts IS NULL' : 'finish_ts IS NOT NULL');
      }
      const max = Number.isInteger(limit) && limit > 0 ? limit : 100;
      const sql = 'SELECT * FROM measurements'
        + (where.length ? ' WHERE ' + where.join(' AND ') : '')
        + ' ORDER BY start_ts DESC, id DESC LIMIT ?';
      return db.prepare(sql).all(...values, max).map(toMeasurement);
    },
    /**
     * Схлопнуть дубли открытых замеров: одна работа = один замер на карточку+агента.
     * Оставляется самый ранний; из остальных сливаются оценка, сложность, модель, этапы
     * и сегменты (объединение интервалов), лишние закрываются и помечаются collapsed_into -
     * калибровка их не считает. dryRun только показывает, что было бы сведено.
     */
    collapseOpenDuplicates({ now = nowIso(), dryRun = false, cardId = null } = {}) {
      return withTransaction(db, () => {
        const rows = openAllStmt.all()
          .filter((row) => cardId === null || row.card_id === cardId)
          .map(toMeasurement);
        const groups = new Map();
        for (const row of rows) {
          if (row.collapsedInto !== null) continue;
          const key = (row.cardId ?? '') + '\u0000' + (row.agent ?? '');
          const list = groups.get(key) ?? [];
          list.push(row);
          groups.set(key, list);
        }
        const report = [];
        let merged = 0;
        let closed = 0;
        for (const list of groups.values()) {
          if (list.length < 2) continue;
          list.sort((a, b) => String(a.startTs).localeCompare(String(b.startTs)) || a.id - b.id);
          const keeper = list[0];
          const extras = list.slice(1);
          const segments = normalizeSegments(list.flatMap((row) => row.segments));
          const stages = [];
          const seen = new Set();
          for (const row of list) {
            for (const stage of row.stages) {
              const key = JSON.stringify(stage);
              if (seen.has(key)) continue;
              seen.add(key);
              stages.push(stage);
            }
          }
          const firstValue = (field) => list.map((row) => row[field]).find((value) => value !== null && value !== undefined) ?? null;
          const estimateMin = firstValue('estimateMin');
          const complexity = firstValue('complexity');
          const model = firstValue('model');
          merged += 1;
          closed += extras.length;
          report.push({
            cardId: keeper.cardId, agent: keeper.agent, keepId: keeper.id,
            mergedIds: extras.map((row) => row.id), segments: segments.length,
            estimateMin, complexity, model,
          });
          if (dryRun) continue;
          mergeStmt.run(estimateMin, complexity, model, JSON.stringify(stages), JSON.stringify(segments), keeper.id);
          for (const extra of extras) {
            finish(extra.id, { finishTs: now });
            collapseStmt.run(keeper.id, extra.id);
          }
        }
        return { dryRun, groups: report, merged, closed };
      });
    },
  };
}
