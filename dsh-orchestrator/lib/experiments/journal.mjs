/**
 * k5047: журнал экспериментов - append-only JSONL (tasks/experiments.jsonl).
 *
 * Одна строка - одно решение петли (§15.4): adopt | revert | extend | set_aside.
 * Журнал не второй источник правды: истина - таблица experiments в БД (§15.7),
 * а JSONL нужен отчёту (scripts/experiments-report.mjs) и дашборду.
 *
 * Дозапись атомарна на уровне строки: один write в дескриптор, открытый в режиме 'a'
 * (O_APPEND), затем fsync. Читатель видит либо старый файл, либо целую новую строку;
 * перезаписи и частичных строк нет. Проверка дубликата id и дозапись не транзакционны:
 * журнал рассчитан на одного писателя (петля), параллельная запись того же id - гонка.
 */
import fs from 'node:fs';
import path from 'node:path';

export const JOURNAL_FILE = 'tasks/experiments.jsonl';

/** Решения петли (§15.4): ровно четыре, как в experiments/evaluate.mjs. */
export const DECISIONS = Object.freeze(['adopt', 'revert', 'extend', 'set_aside']);

/** Решение -> ключ сводки. running - состояние (нет stoppedAt), а не решение: см. statusOf. */
export const DECISION_KEYS = Object.freeze({ adopt: 'adopted', revert: 'reverted', extend: 'extended', set_aside: 'setAside' });

/** Канонический порядок полей строки: стабильный дифф и предсказуемый JSON. */
const FIELDS = Object.freeze(['id', 'ruleId', 'decision', 'effectPct', 'ci', 'nCards', 'nEvents', 'startedAt', 'stoppedAt', 'reason']);

const fail = (message) => {
  throw new TypeError('journal: ' + message);
};
const isText = (value) => typeof value === 'string' && value.trim().length > 0;
const isTimestamp = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const round2 = (value) => Math.round(value * 100) / 100;

/**
 * Валидация строки журнала: обязательные поля, типы и согласованность решения с stoppedAt.
 * Обязательны id, ruleId, decision, startedAt; остальное имеет смысл по умолчанию
 * (effectPct/ci/stoppedAt - null, nCards/nEvents - 0, reason - пустая строка).
 * Терминальное решение (adopt | revert | set_aside) обязано нести stoppedAt: эксперимент
 * на нём остановлен. extend без stoppedAt - идущий эксперимент.
 */
export function validateResult(result) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) fail('запись должна быть объектом');
  for (const key of Object.keys(result)) {
    if (!FIELDS.includes(key)) fail('неизвестное поле «' + key + '» (допустимые: ' + FIELDS.join(', ') + ')');
  }
  if (!isText(result.id)) fail('id: непустая строка обязательна');
  if (!isText(result.ruleId)) fail('ruleId: непустая строка обязательна');
  if (!DECISIONS.includes(result.decision)) fail('decision: одно из ' + DECISIONS.join('|') + ' (получено ' + JSON.stringify(result.decision) + ')');
  if (!isTimestamp(result.startedAt)) fail('startedAt: ISO-время обязательно');
  const stoppedAt = result.stoppedAt ?? null;
  if (stoppedAt !== null && !isTimestamp(stoppedAt)) fail('stoppedAt: ISO-время или null');
  if (stoppedAt !== null && Date.parse(stoppedAt) < Date.parse(result.startedAt)) fail('stoppedAt раньше startedAt');
  if (result.decision !== 'extend' && stoppedAt === null) fail('decision «' + result.decision + '» завершает эксперимент: stoppedAt обязателен');
  const effectPct = result.effectPct ?? null;
  if (effectPct !== null && (typeof effectPct !== 'number' || !Number.isFinite(effectPct))) fail('effectPct: конечное число или null');
  if ((result.decision === 'adopt' || result.decision === 'revert') && effectPct === null) fail('decision «' + result.decision + '» требует effectPct');
  const ci = result.ci ?? null;
  if (ci !== null) {
    if (!Array.isArray(ci) || ci.length !== 2 || !ci.every((value) => typeof value === 'number' && Number.isFinite(value))) fail('ci: [low, high] из двух чисел или null');
    if (ci[0] > ci[1]) fail('ci: low не больше high');
  }
  const nCards = result.nCards ?? 0;
  if (!Number.isInteger(nCards) || nCards < 0) fail('nCards: целое >= 0');
  const nEvents = result.nEvents ?? 0;
  if (!Number.isInteger(nEvents) || nEvents < 0) fail('nEvents: целое >= 0');
  const reason = result.reason ?? '';
  if (typeof reason !== 'string') fail('reason: строка');
  return {
    id: result.id.trim(),
    ruleId: result.ruleId.trim(),
    decision: result.decision,
    effectPct,
    ci: ci === null ? null : [ci[0], ci[1]],
    nCards,
    nEvents,
    startedAt: result.startedAt,
    stoppedAt,
    reason,
  };
}

/** Чтение журнала: по строке JSON, битые и невалидные строки пропускаются с записью в errors. */
export function readJournal({ file = JOURNAL_FILE } = {}) {
  const target = path.resolve(file);
  let text;
  try {
    text = fs.readFileSync(target, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return { file: target, records: [], errors: [] };
    throw error;
  }
  const records = [];
  const errors = [];
  text.split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch (error) {
      errors.push({ line: index + 1, code: 'bad-json', message: 'невалидный JSON: ' + error.message, raw: line });
      return;
    }
    try {
      records.push(validateResult(parsed));
    } catch (error) {
      errors.push({ line: index + 1, code: 'bad-schema', message: error.message, raw: line });
    }
  });
  return { file: target, records, errors };
}

/** Дозапись одной строки: O_APPEND + один write + fsync; при отсутствии перевода строки в конце файла он добавляется. */
function appendLine(file, line) {
  let prefix = '';
  try {
    const stat = fs.statSync(file);
    if (stat.size > 0) {
      const fd = fs.openSync(file, 'r');
      try {
        const last = Buffer.alloc(1);
        fs.readSync(fd, last, 0, 1, stat.size - 1);
        if (last[0] !== 10) prefix = '\n';
      } finally {
        fs.closeSync(fd);
      }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const data = Buffer.from(prefix + line, 'utf8');
  const fd = fs.openSync(file, 'a');
  try {
    let offset = 0;
    while (offset < data.length) {
      const written = fs.writeSync(fd, data, offset, data.length - offset);
      if (written <= 0) throw new Error('journal: не удалось дозаписать строку в ' + file);
      offset += written;
    }
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Дозапись решения в журнал. Возвращает нормализованную запись.
 * Дубликат id - отказ до записи (журнал хранит одно решение на эксперимент).
 */
export function appendResult(result, { file = JOURNAL_FILE } = {}) {
  const record = validateResult(result);
  const target = path.resolve(file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const { records } = readJournal({ file: target });
  if (records.some((existing) => existing.id === record.id)) fail('id «' + record.id + '» уже есть в ' + target + ' - дубликат запрещён');
  appendLine(target, JSON.stringify(record) + '\n');
  return record;
}

/** Статус записи для сводки: идущий (нет stoppedAt) или решение из DECISION_KEYS. */
export function statusOf(record) {
  const status = DECISION_KEYS[record?.decision];
  if (!status) fail('statusOf: неизвестное решение ' + JSON.stringify(record?.decision));
  return record.stoppedAt == null ? 'running' : status;
}

/**
 * Сводка по записям: счётчики статусов (running - extend без stoppedAt; extended -
 * extend с stoppedAt) и эффект по правилам. Средний эффект считается по записям с
 * конечным effectPct; adoptedEffectPct - только по принятым.
 */
export function summarize(records = []) {
  const counts = { running: 0, adopted: 0, reverted: 0, extended: 0, setAside: 0 };
  const rules = new Map();
  let adoptedSum = 0;
  let adoptedN = 0;
  for (const record of records) {
    const status = statusOf(record);
    counts[status] += 1;
    const rule = rules.get(record.ruleId) ?? {
      ruleId: record.ruleId, total: 0, running: 0, adopted: 0, reverted: 0, extended: 0, setAside: 0,
      effectSum: 0, effectN: 0, adoptedEffectSum: 0, adoptedEffectN: 0,
    };
    rule.total += 1;
    rule[status] += 1;
    if (Number.isFinite(record.effectPct)) {
      rule.effectSum += record.effectPct;
      rule.effectN += 1;
      if (record.decision === 'adopt') {
        rule.adoptedEffectSum += record.effectPct;
        rule.adoptedEffectN += 1;
        adoptedSum += record.effectPct;
        adoptedN += 1;
      }
    }
    rules.set(record.ruleId, rule);
  }
  const avg = (sum, n) => (n ? round2(sum / n) : null);
  return {
    total: records.length,
    ...counts,
    adoptedEffectPct: avg(adoptedSum, adoptedN),
    adoptedEffectN: adoptedN,
    byRule: [...rules.values()]
      .map((rule) => ({
        ruleId: rule.ruleId,
        total: rule.total,
        running: rule.running,
        adopted: rule.adopted,
        reverted: rule.reverted,
        extended: rule.extended,
        setAside: rule.setAside,
        effectPct: avg(rule.effectSum, rule.effectN),
        effectN: rule.effectN,
        adoptedEffectPct: avg(rule.adoptedEffectSum, rule.adoptedEffectN),
        adoptedEffectN: rule.adoptedEffectN,
      }))
      .sort((a, b) => b.total - a.total || a.ruleId.localeCompare(b.ruleId)),
  };
}

/** summary() по файлу: счётчики решений, число битых строк и эффект по правилам. */
export function summary({ file = JOURNAL_FILE } = {}) {
  const { records, errors } = readJournal({ file });
  return { ...summarize(records), errors: errors.length };
}
