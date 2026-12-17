/**
 * k4638: формат события от потока (кодер/ревьюер) оркестратору.
 *
 * Один источник правды формата: перечни kind/stage, обязательные поля по kind и
 * JSON-схема-контракт. validate.mjs проверяет событие, acceptance.mjs решает его
 * судьбу; перечни они берут отсюда, а не копируют.
 */

/** Виды события по реестру O.2: старт, этап, сдача, вердикты, блокер, финал. */
export const EVENT_KINDS = Object.freeze([
  'started',
  'stage',
  'ready_for_accept',
  'review_verdict',
  'test_verdict',
  'blocked',
  'done',
]);

/** Этапы работы агента (те же имена, что у замеров agent-timer). */
export const EVENT_STAGES = Object.freeze(['study', 'implement', 'tests', 'gates', 'report', 'other']);

/** Обязательные поля любого события. */
export const BASE_FIELDS = Object.freeze(['ts', 'kind', 'card', 'agent']);

/** Дополнительные обязательные поля по виду события (O.2). */
export const REQUIRED_BY_KIND = Object.freeze({
  started: Object.freeze([]),
  stage: Object.freeze(['stage', 'sec']),
  ready_for_accept: Object.freeze(['numbers', 'artifacts', 'commitRef']),
  review_verdict: Object.freeze(['verdict', 'commitRef']),
  test_verdict: Object.freeze(['verdict', 'commitRef']),
  blocked: Object.freeze(['reason']),
  done: Object.freeze([]),
});

/** Допустимые вердикты по виду события: approve|reject у ревью, ok|fail у тестов. */
export const VERDICTS_BY_KIND = Object.freeze({
  review_verdict: Object.freeze(['approve', 'reject']),
  test_verdict: Object.freeze(['ok', 'fail']),
});

/** Потолок длительности этапа - сутки (§10.4: 0 < sec ≤ 86400). */
export const MAX_STAGE_SEC = 86400;

/** id карточки: строчная k и номер (k4638). */
export const CARD_PATTERN = '^k\\d+$';

/** Известен ли вид события: неизвестный не угадывается, а эскалируется. */
export function isKnownKind(kind) {
  return EVENT_KINDS.includes(kind);
}

/** Правило схемы на вид события: обязательные поля и допустимые вердикты. */
function kindRule(kind, fields) {
  const verdicts = VERDICTS_BY_KIND[kind];
  return {
    if: { properties: { kind: { const: kind } } },
    then: {
      required: [...fields],
      ...(verdicts ? { properties: { verdict: { enum: [...verdicts] } } } : {}),
    },
  };
}

/**
 * Контракт события как JSON Schema (draft-07): им пользуются автор потока и
 * будущий плагин, исполняемая проверка - validateEvent из validate.mjs.
 * Лишние поля разрешены: протокол расширяется, потребитель их игнорирует.
 */
export const EVENT_SCHEMA = Object.freeze({
  $schema: 'http://json-schema.org/draft-07/schema#',
  $id: 'stream-event',
  title: 'Событие потока',
  description: 'Одно событие агента-потока оркестратору (k4638)',
  type: 'object',
  additionalProperties: true,
  required: [...BASE_FIELDS],
  properties: {
    ts: { type: 'string', format: 'date-time', description: 'ISO-время события с зоной' },
    kind: { type: 'string', enum: [...EVENT_KINDS] },
    card: { type: 'string', pattern: CARD_PATTERN, description: 'id карточки доски' },
    agent: { type: 'string', minLength: 1 },
    stage: { type: 'string', enum: [...EVENT_STAGES] },
    sec: { type: 'number', exclusiveMinimum: 0, maximum: MAX_STAGE_SEC, description: 'длительность этапа, секунды (0 < sec ≤ 86400)' },
    summary: { type: 'string', minLength: 1 },
    readAck: {
      type: 'array',
      items: { type: 'string', minLength: 1 },
      description: 'id обязательных комментариев, прочитанных агентом (started, §10.5)',
    },
    commitRef: { type: 'string', minLength: 1, description: 'коммит среза, к которому относится событие' },
    verdict: { type: 'string', minLength: 1, description: 'review_verdict: approve|reject; test_verdict: ok|fail' },
    remarksCount: { type: 'integer', minimum: 0, description: 'число замечаний ревью' },
    notes: { type: 'string', minLength: 1 },
    checksRef: { type: 'string', minLength: 1, description: 'артефакт матрицы проверок тестировщика' },
    numbers: {
      type: 'object',
      required: ['passed', 'failed'],
      properties: {
        passed: { type: 'integer', minimum: 0 },
        failed: { type: 'integer', minimum: 0 },
      },
    },
    artifacts: { type: 'array', items: { type: 'string', minLength: 1 } },
    reason: { type: 'string', minLength: 1, description: 'только для kind=blocked' },
  },
  allOf: Object.entries(REQUIRED_BY_KIND)
    .filter(([, fields]) => fields.length > 0)
    .map(([kind, fields]) => kindRule(kind, fields)),
});
