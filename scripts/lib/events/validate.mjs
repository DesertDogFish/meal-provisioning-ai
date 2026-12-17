import {
  BASE_FIELDS,
  CARD_PATTERN,
  EVENT_KINDS,
  EVENT_STAGES,
  isKnownKind,
  MAX_STAGE_SEC,
  REQUIRED_BY_KIND,
  VERDICTS_BY_KIND,
} from './schema.mjs';

/** ISO-время с зоной: без зоны события разных потоков не упорядочить. */
const ISO_TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const CARD = new RegExp(CARD_PATTERN);

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isFilled = (v) => typeof v === 'string' && v.trim().length > 0;
const isCount = (v) => Number.isInteger(v) && v >= 0;

/** numbers: счётчики passed/failed - целые неотрицательные; лишние ключи не мешают. */
function checkNumbers(numbers, errors, requireCounters) {
  if (!isObject(numbers)) {
    errors.push('numbers: нужен объект { passed, failed }');
    return;
  }
  const keys = requireCounters ? ['passed', 'failed'] : ['passed', 'failed'].filter((key) => key in numbers);
  for (const key of keys) {
    if (!(key in numbers)) errors.push('numbers.' + key + ': обязательное поле');
    else if (!isCount(numbers[key])) errors.push('numbers.' + key + ': нужно целое число ≥ 0');
  }
}

/** artifacts: список непустых путей - по нему оркестратор ищет результат. */
function checkArtifacts(artifacts, errors) {
  if (!Array.isArray(artifacts)) {
    errors.push('artifacts: нужен массив путей');
    return;
  }
  artifacts.forEach((a, i) => {
    if (!isFilled(a)) errors.push('artifacts[' + i + ']: нужен непустой путь');
  });
}

/** readAck: id прочитанных обязательных комментариев карточки (§10.5). */
function checkReadAck(readAck, errors) {
  if (!Array.isArray(readAck)) {
    errors.push('readAck: нужен массив id комментариев');
    return;
  }
  readAck.forEach((id, i) => {
    if (!isFilled(id)) errors.push('readAck[' + i + ']: нужен непустой id комментария');
  });
}

/**
 * Проверка события: форма и обязательные поля по kind.
 * Возвращает { ok, errors }; errors - строки «поле: что не так», все сразу,
 * а не первая ошибка, чтобы поток чинил событие одним заходом.
 */
export function validateEvent(event) {
  if (!isObject(event)) return { ok: false, errors: ['событие: нужен объект'] };
  const errors = [];

  for (const field of BASE_FIELDS) if (!(field in event)) errors.push(field + ': обязательное поле');

  if ('ts' in event && !(isFilled(event.ts) && ISO_TS.test(event.ts) && !Number.isNaN(Date.parse(event.ts)))) {
    errors.push('ts: нужна ISO-строка времени с зоной (2026-12-17T10:35:48+03:00)');
  }
  const kind = event.kind;
  if ('kind' in event && !isKnownKind(kind)) {
    errors.push('kind: неизвестный вид «' + String(kind) + '» (' + EVENT_KINDS.join(' | ') + ')');
  }
  if ('card' in event && !(typeof event.card === 'string' && CARD.test(event.card))) {
    errors.push('card: нужен id карточки k####');
  }
  if ('agent' in event && !isFilled(event.agent)) errors.push('agent: нужно имя агента');

  if ('stage' in event && !EVENT_STAGES.includes(event.stage)) {
    errors.push('stage: неизвестный этап «' + String(event.stage) + '» (' + EVENT_STAGES.join(' | ') + ')');
  }
  if ('sec' in event && !(Number.isFinite(event.sec) && event.sec > 0 && event.sec <= MAX_STAGE_SEC)) {
    errors.push('sec: нужно число секунд 0 < sec ≤ ' + MAX_STAGE_SEC);
  }
  if ('summary' in event && !isFilled(event.summary)) errors.push('summary: нужна непустая строка');
  if ('readAck' in event) checkReadAck(event.readAck, errors);
  if ('commitRef' in event && !isFilled(event.commitRef)) errors.push('commitRef: нужна непустая ссылка на коммит');
  if ('verdict' in event) {
    const allowed = VERDICTS_BY_KIND[kind] ?? [];
    if (!isFilled(event.verdict)) errors.push('verdict: нужна непустая строка');
    else if (allowed.length > 0 && !allowed.includes(event.verdict)) {
      errors.push('verdict: для kind=' + kind + ' допустимо ' + allowed.join(' | '));
    }
  }
  if ('remarksCount' in event && !isCount(event.remarksCount)) errors.push('remarksCount: нужно целое число ≥ 0');
  if ('notes' in event && !isFilled(event.notes)) errors.push('notes: нужна непустая строка');
  if ('checksRef' in event && !isFilled(event.checksRef)) errors.push('checksRef: нужна непустая ссылка');
  if ('numbers' in event) checkNumbers(event.numbers, errors, kind === 'ready_for_accept');
  if ('artifacts' in event) checkArtifacts(event.artifacts, errors);
  if ('reason' in event) {
    if (!isFilled(event.reason)) errors.push('reason: нужна непустая причина');
    else if (isKnownKind(kind) && kind !== 'blocked') errors.push('reason: только для kind=blocked');
  }

  if (isKnownKind(kind)) {
    for (const field of REQUIRED_BY_KIND[kind]) {
      if (!(field in event)) errors.push(field + ': обязательное для kind=' + kind);
    }
  }

  return { ok: errors.length === 0, errors };
}
