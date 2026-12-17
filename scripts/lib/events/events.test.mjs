import { describe, expect, it } from 'vitest';

import { acceptanceOf } from './acceptance.mjs';
import { BASE_FIELDS, CARD_PATTERN, EVENT_KINDS, EVENT_SCHEMA, EVENT_STAGES, REQUIRED_BY_KIND } from './schema.mjs';
import { validateEvent } from './validate.mjs';

const BASE = Object.freeze({ ts: '2026-12-17T10:35:48+03:00', card: 'k4638', agent: 'coder-2g' });

/** Фикстура на каждый kind: минимально полное корректное событие. */
const FIXTURES = Object.freeze({
  started: { ...BASE, kind: 'started', summary: 'взял карточку k4638' },
  stage: { ...BASE, kind: 'stage', stage: 'implement', sec: 123, summary: 'пишу формат события' },
  ready_for_accept: { ...BASE, kind: 'ready_for_accept', summary: 'срез готов', numbers: { passed: 12, failed: 0 }, artifacts: ['tmp/report-k4638.md'] },
  blocked: { ...BASE, kind: 'blocked', summary: 'стенд не отвечает', reason: 'env: стенд :8080 не отвечает' },
  done: { ...BASE, kind: 'done', summary: 'сдано', numbers: { passed: 12, failed: 0 }, artifacts: ['tmp/report-k4638.md'] },
});

const ready = (patch = {}) => ({ ...FIXTURES.ready_for_accept, ...patch });
const errorsOf = (event) => validateEvent(event).errors;
const hasError = (event, prefix) => errorsOf(event).some((e) => e.startsWith(prefix));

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

  it('stage: sec = 0 допустим', () => {
    expect(validateEvent({ ...FIXTURES.stage, sec: 0 }).ok).toBe(true);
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
  it.each(Object.entries({ started: 'accept', stage: 'accept', ready_for_accept: 'accept', blocked: 'accept', done: 'accept' }))(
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
});
