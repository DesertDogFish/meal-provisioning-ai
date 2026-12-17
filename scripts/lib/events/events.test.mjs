import { describe, expect, it } from 'vitest';

import { acceptanceOf } from './acceptance.mjs';
import {
  BASE_FIELDS,
  CARD_PATTERN,
  EVENT_KINDS,
  EVENT_SCHEMA,
  EVENT_STAGES,
  MAX_STAGE_SEC,
  REQUIRED_BY_KIND,
  VERDICTS_BY_KIND,
} from './schema.mjs';
import { validateEvent } from './validate.mjs';

const BASE = Object.freeze({ ts: '2026-12-17T10:35:48+03:00', card: 'k4638', agent: 'coder-2g' });
const COMMIT = 'a1b2c3d';

/** Фикстура на каждый kind: минимально полное корректное событие. */
const FIXTURES = Object.freeze({
  started: { ...BASE, kind: 'started', summary: 'взял карточку k4638' },
  stage: { ...BASE, kind: 'stage', stage: 'implement', sec: 123, summary: 'пишу формат события' },
  ready_for_accept: { ...BASE, kind: 'ready_for_accept', summary: 'срез готов', numbers: { passed: 12, failed: 0 }, artifacts: ['tmp/report-k4638.md'], commitRef: COMMIT },
  review_verdict: { ...BASE, kind: 'review_verdict', verdict: 'approve', commitRef: COMMIT, remarksCount: 0 },
  test_verdict: { ...BASE, kind: 'test_verdict', verdict: 'ok', commitRef: COMMIT, checksRef: 'tmp/matrix-k4638.json' },
  blocked: { ...BASE, kind: 'blocked', summary: 'стенд не отвечает', reason: 'env: стенд :8080 не отвечает' },
  done: { ...BASE, kind: 'done', summary: 'сдано', numbers: { passed: 12, failed: 0 }, artifacts: ['tmp/report-k4638.md'] },
});

const ready = (patch = {}) => ({ ...FIXTURES.ready_for_accept, ...patch });
const errorsOf = (event) => validateEvent(event).errors;
const hasError = (event, prefix) => errorsOf(event).some((e) => e.startsWith(prefix));

/** Копия фикстуры без поля - «обязательное» проверяется отсутствием ключа, а не undefined. */
const without = (event, field) => {
  const copy = { ...event };
  delete copy[field];
  return copy;
};

describe('schema: формат события - один источник правды', () => {
  it('на каждый kind есть фикстура, схема и правило обязательных полей', () => {
    expect(Object.keys(FIXTURES).sort()).toEqual([...EVENT_KINDS].sort());
    expect(Object.keys(REQUIRED_BY_KIND).sort()).toEqual([...EVENT_KINDS].sort());
    expect(EVENT_SCHEMA.properties.kind.enum).toEqual([...EVENT_KINDS]);
    expect(EVENT_SCHEMA.properties.stage.enum).toEqual([...EVENT_STAGES]);
    expect(EVENT_SCHEMA.required).toEqual([...BASE_FIELDS]);
  });

  it('allOf схемы повторяет обязательные поля по kind без дублей', () => {
    const withRequired = Object.entries(REQUIRED_BY_KIND).filter(([, fields]) => fields.length > 0);
    expect(EVENT_SCHEMA.allOf).toHaveLength(withRequired.length);
    for (const [kind, fields] of withRequired) {
      const rule = EVENT_SCHEMA.allOf.find((r) => r.if.properties.kind.const === kind);
      expect(rule?.then.required).toEqual([...fields]);
    }
  });

  it('вердикты закреплены за видом события и в схеме', () => {
    for (const [kind, verdicts] of Object.entries(VERDICTS_BY_KIND)) {
      const rule = EVENT_SCHEMA.allOf.find((r) => r.if.properties.kind.const === kind);
      expect(rule?.then.properties.verdict.enum).toEqual([...verdicts]);
    }
  });

  it('card: шаблон принимает k4638 и отвергает мусор', () => {
    const card = new RegExp(CARD_PATTERN);
    expect(card.test('k4638')).toBe(true);
    expect(card.test('k12x')).toBe(false);
    expect(card.test('4638')).toBe(false);
  });
});

describe('validateEvent: фикстуры на каждый kind валидны', () => {
  it.each(Object.entries(FIXTURES))('%s: ok без ошибок', (_kind, event) => {
    expect(validateEvent(event)).toEqual({ ok: true, errors: [] });
  });

  it('лишние поля не мешают: протокол расширяется', () => {
    expect(validateEvent({ ...FIXTURES.started, extra: 'поле будущего плагина' }).ok).toBe(true);
  });
});

describe('validateEvent: форма и общие поля', () => {
  it.each([null, undefined, [], 'event', 42])('не объект (%s) - ошибка формата', (value) => {
    const result = validateEvent(value);
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toMatch(/объект/);
  });

  it('пустой объект: названы все общие обязательные поля сразу', () => {
    const errors = errorsOf({});
    expect(errors).toHaveLength(BASE_FIELDS.length);
    for (const field of BASE_FIELDS) expect(errors).toContain(field + ': обязательное поле');
  });

  it.each(['2026-12-17', '2026-12-17T10:35:48', 'вчера', 20261217, '2026-13-01T00:00:00Z'])('ts: %s отклоняется, нужна ISO с зоной', (ts) => {
    expect(hasError({ ...FIXTURES.started, ts }, 'ts:')).toBe(true);
  });

  it('ts: Z и смещение зоны принимаются', () => {
    expect(validateEvent({ ...FIXTURES.started, ts: '2026-12-17T07:35:48Z' }).ok).toBe(true);
    expect(validateEvent({ ...FIXTURES.started, ts: '2026-12-17T10:35:48.123+03:00' }).ok).toBe(true);
  });

  it('kind: неизвестный вид отклоняется со списком известных', () => {
    const errors = errorsOf({ ...FIXTURES.started, kind: 'finished' });
    expect(errors.some((e) => e.includes('kind') && e.includes('started'))).toBe(true);
  });

  it.each(['k12x', '4638', 'K4638', 4638])('card: %s отклоняется', (card) => {
    expect(hasError({ ...FIXTURES.started, card }, 'card:')).toBe(true);
  });

  it.each(['', '   ', 42])('agent: %s отклоняется', (agent) => {
    expect(hasError({ ...FIXTURES.started, agent }, 'agent:')).toBe(true);
  });

  it('summary: пустая строка отклоняется', () => {
    expect(hasError({ ...FIXTURES.started, summary: ' ' }, 'summary:')).toBe(true);
  });

  it('readAck: массив непустых id комментариев', () => {
    expect(validateEvent({ ...FIXTURES.started, readAck: ['c-1', 'c-2'] }).ok).toBe(true);
    expect(hasError({ ...FIXTURES.started, readAck: 'c-1' }, 'readAck:')).toBe(true);
    expect(hasError({ ...FIXTURES.started, readAck: [''] }, 'readAck[0]:')).toBe(true);
    expect(hasError({ ...FIXTURES.started, readAck: [42] }, 'readAck[0]:')).toBe(true);
  });
});

describe('validateEvent: обязательные поля по kind', () => {
  it('stage: без stage и sec - оба обязательны', () => {
    const errors = errorsOf({ ...BASE, kind: 'stage' });
    expect(errors).toContain('stage: обязательное для kind=stage');
    expect(errors).toContain('sec: обязательное для kind=stage');
  });

  it('stage: неизвестный этап и отрицательные секунды отклоняются', () => {
    const errors = errorsOf({ ...FIXTURES.stage, stage: 'review', sec: -1 });
    expect(errors.some((e) => e.startsWith('stage:'))).toBe(true);
    expect(errors.some((e) => e.startsWith('sec:'))).toBe(true);
  });

  it('stage: sec > 0 и не больше суток', () => {
    expect(hasError({ ...FIXTURES.stage, sec: 0 }, 'sec:')).toBe(true);
    expect(hasError({ ...FIXTURES.stage, sec: MAX_STAGE_SEC + 1 }, 'sec:')).toBe(true);
    expect(validateEvent({ ...FIXTURES.stage, sec: MAX_STAGE_SEC }).ok).toBe(true);
    expect(validateEvent({ ...FIXTURES.stage, sec: 1 }).ok).toBe(true);
  });

  it('commitRef: обязателен в сдаче и вердиктах, пустой отклоняется', () => {
    for (const kind of ['ready_for_accept', 'review_verdict', 'test_verdict']) {
      expect(errorsOf(without(FIXTURES[kind], 'commitRef'))).toContain('commitRef: обязательное для kind=' + kind);
      expect(hasError({ ...FIXTURES[kind], commitRef: '  ' }, 'commitRef:')).toBe(true);
    }
    expect(validateEvent({ ...FIXTURES.started, commitRef: COMMIT }).ok).toBe(true);
  });

  it('verdict: значения закреплены за видом события', () => {
    expect(hasError({ ...FIXTURES.review_verdict, verdict: 'ok' }, 'verdict:')).toBe(true);
    expect(hasError({ ...FIXTURES.test_verdict, verdict: 'approve' }, 'verdict:')).toBe(true);
    expect(hasError({ ...FIXTURES.review_verdict, verdict: '' }, 'verdict:')).toBe(true);
  });

  it('remarksCount: целое ≥ 0, notes - непустая строка', () => {
    expect(validateEvent({ ...FIXTURES.review_verdict, remarksCount: 3, notes: 'замечания в карточке' }).ok).toBe(true);
    expect(hasError({ ...FIXTURES.review_verdict, remarksCount: -1 }, 'remarksCount:')).toBe(true);
    expect(hasError({ ...FIXTURES.review_verdict, remarksCount: 1.5 }, 'remarksCount:')).toBe(true);
    expect(hasError({ ...FIXTURES.review_verdict, notes: ' ' }, 'notes:')).toBe(true);
  });

  it('ready_for_accept: без numbers и artifacts - оба обязательны', () => {
    const errors = errorsOf({ ...BASE, kind: 'ready_for_accept' });
    expect(errors).toContain('numbers: обязательное для kind=ready_for_accept');
    expect(errors).toContain('artifacts: обязательное для kind=ready_for_accept');
  });

  it('blocked: без reason - обязателен', () => {
    expect(errorsOf({ ...BASE, kind: 'blocked' })).toContain('reason: обязательное для kind=blocked');
  });

  it('reason: только для blocked', () => {
    expect(hasError({ ...FIXTURES.done, reason: 'не блокер' }, 'reason:')).toBe(true);
    expect(validateEvent(FIXTURES.blocked).ok).toBe(true);
  });
});

describe('validateEvent: numbers и artifacts', () => {
  it('numbers: passed и failed - целые ≥ 0', () => {
    expect(hasError(ready({ numbers: { passed: 1 } }), 'numbers.failed:')).toBe(true);
    expect(hasError(ready({ numbers: { passed: -1, failed: 0 } }), 'numbers.passed:')).toBe(true);
    expect(hasError(ready({ numbers: { passed: 1, failed: '0' } }), 'numbers.failed:')).toBe(true);
    expect(hasError(ready({ numbers: { passed: 1.5, failed: 0 } }), 'numbers.passed:')).toBe(true);
    expect(hasError(ready({ numbers: [] }), 'numbers:')).toBe(true);
    expect(hasError(ready({ numbers: null }), 'numbers:')).toBe(true);
  });

  it('numbers: лишние ключи не мешают', () => {
    expect(validateEvent(ready({ numbers: { passed: 1, failed: 0, skipped: 2 } })).ok).toBe(true);
  });

  it('test_verdict: numbers свободной формы, но объект и счётчики - числа', () => {
    expect(validateEvent({ ...FIXTURES.test_verdict, numbers: { checks: 4, failed: 0 } }).ok).toBe(true);
    expect(hasError({ ...FIXTURES.test_verdict, numbers: 'ok' }, 'numbers:')).toBe(true);
    expect(hasError({ ...FIXTURES.test_verdict, numbers: { passed: '4' } }, 'numbers.passed:')).toBe(true);
  });

  it('artifacts: массив непустых путей', () => {
    expect(hasError(ready({ artifacts: 'tmp/report.md' }), 'artifacts:')).toBe(true);
    expect(hasError(ready({ artifacts: [''] }), 'artifacts[0]:')).toBe(true);
    expect(hasError(ready({ artifacts: [42] }), 'artifacts[0]:')).toBe(true);
    expect(validateEvent(ready({ artifacts: ['tmp/a.md', 'tmp/b.json'] })).ok).toBe(true);
  });

  it('artifacts: пустой массив формально валиден - решает приёмка', () => {
    const event = ready({ artifacts: [] });
    expect(validateEvent(event).ok).toBe(true);
    expect(acceptanceOf(event)).toBe('return');
  });
});

describe('acceptanceOf: правила приёмки', () => {
  it.each(Object.entries({
    started: 'accept',
    stage: 'accept',
    ready_for_accept: 'accept',
    review_verdict: 'accept',
    test_verdict: 'accept',
    blocked: 'accept',
    done: 'accept',
  }))(
    '%s с корректными данными - %s',
    (kind, verdict) => {
      expect(acceptanceOf(FIXTURES[kind])).toBe(verdict);
    },
  );

  it('ready_for_accept: failed = 0 и artifacts - accept', () => {
    expect(acceptanceOf(ready())).toBe('accept');
  });

  it('ready_for_accept: без numbers - return', () => {
    expect(acceptanceOf(ready({ numbers: undefined }))).toBe('return');
  });

  it('ready_for_accept: failed > 0 - return', () => {
    expect(acceptanceOf(ready({ numbers: { passed: 10, failed: 1 } }))).toBe('return');
  });

  it('ready_for_accept: пустые artifacts - return', () => {
    expect(acceptanceOf(ready({ artifacts: [] }))).toBe('return');
  });

  it('ready_for_accept: artifacts не массив - return', () => {
    expect(acceptanceOf(ready({ artifacts: 'tmp/report.md' }))).toBe('return');
  });

  it.each([{ passed: 10 }, { failed: 0 }, 'n/a', null])('ready_for_accept: numbers %s неполные - return', (numbers) => {
    expect(acceptanceOf(ready({ numbers }))).toBe('return');
  });

  it('blocked без reason - escalate', () => {
    expect(acceptanceOf({ ...FIXTURES.blocked, reason: undefined })).toBe('escalate');
    expect(acceptanceOf({ ...FIXTURES.blocked, reason: '  ' })).toBe('escalate');
  });

  it('blocked с причиной - accept', () => {
    expect(acceptanceOf(FIXTURES.blocked)).toBe('accept');
  });

  it.each([{ kind: 'finished' }, {}, null, undefined, 'event', []])('неизвестный kind (%s) - escalate', (event) => {
    expect(acceptanceOf(event)).toBe('escalate');
  });

  it.each(['stage', 'done'])('%s с failed > 0 - return: падения молча не принимаются', (kind) => {
    expect(acceptanceOf({ ...FIXTURES[kind], numbers: { passed: 3, failed: 2 } })).toBe('return');
  });

  it.each(['started', 'stage', 'done'])('%s без numbers - accept: numbers там не обязательны', (kind) => {
    expect(acceptanceOf(FIXTURES[kind])).toBe('accept');
  });

  it('started: pendingAck без полного readAck - escalate', () => {
    const pendingAck = ['c-1', 'c-2'];
    expect(acceptanceOf(FIXTURES.started, { pendingAck })).toBe('escalate');
    expect(acceptanceOf({ ...FIXTURES.started, readAck: ['c-1'] }, { pendingAck })).toBe('escalate');
    expect(acceptanceOf({ ...FIXTURES.started, readAck: ['c-1', 'c-2'] }, { pendingAck })).toBe('accept');
    expect(acceptanceOf({ ...FIXTURES.started, readAck: ['c-1', 'c-2', 'c-3'] }, { pendingAck })).toBe('accept');
  });

  it('ready_for_accept и вердикты при pendingAck - escalate', () => {
    for (const kind of ['ready_for_accept', 'review_verdict', 'test_verdict']) {
      expect(acceptanceOf(FIXTURES[kind], { pendingAck: ['c-1'] })).toBe('escalate');
    }
    expect(acceptanceOf(FIXTURES.stage, { pendingAck: ['c-1'] })).toBe('accept');
  });

  it.each([
    ['review_verdict', 'approve', 'accept'],
    ['review_verdict', 'reject', 'return'],
    ['test_verdict', 'ok', 'accept'],
    ['test_verdict', 'fail', 'return'],
  ])('%s: verdict %s - %s', (kind, verdict, expected) => {
    expect(acceptanceOf({ ...FIXTURES[kind], verdict })).toBe(expected);
  });

  it.each([
    ['review_verdict', 'ok'],
    ['test_verdict', 'approve'],
    ['review_verdict', undefined],
  ])('%s: неизвестный verdict %s - escalate', (kind, verdict) => {
    expect(acceptanceOf({ ...FIXTURES[kind], verdict })).toBe('escalate');
  });
});
