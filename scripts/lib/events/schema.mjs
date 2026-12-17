/**
 * k4638: формат события от потока (кодер/ревьюер) оркестратору.
 *
 * Один источник правды формата: перечни kind/stage, обязательные поля по kind и
 * JSON-схема-контракт. validate.mjs проверяет событие, acceptance.mjs решает его
 * судьбу; перечни они берут отсюда, а не копируют.
 */

/** Виды события: старт, этап, сдача на приёмку, блокер, финал. */
export const EVENT_KINDS = Object.freeze(['started', 'stage', 'ready_for_accept', 'blocked', 'done']);

/** Этапы работы агента (те же имена, что у замеров agent-timer). */
export const EVENT_STAGES = Object.freeze(['study', 'implement', 'tests', 'gates', 'report', 'other']);

/** Обязательные поля любого события. */
export const BASE_FIELDS = Object.freeze(['ts', 'kind', 'card', 'agent']);

/** Дополнительные обязательные поля по виду события. */
export const REQUIRED_BY_KIND = Object.freeze({
  started: Object.freeze([]),
  stage: Object.freeze(['stage', 'sec']),
  ready_for_accept: Object.freeze(['numbers', 'artifacts']),
  blocked: Object.freeze(['reason']),
  done: Object.freeze([]),
});

/** id карточки: строчная k и номер (k4638). */
export const CARD_PATTERN = '^k\\d+$';

/** Известен ли вид события: неизвестный не угадывается, а эскалируется. */
export function isKnownKind(kind) {
  return EVENT_KINDS.includes(kind);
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
    sec: { type: 'number', minimum: 0, description: 'длительность этапа, секунды' },
    summary: { type: 'string', minLength: 1 },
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
    .map(([kind, fields]) => ({
      if: { properties: { kind: { const: kind } } },
      then: { required: [...fields] },
    })),
});
