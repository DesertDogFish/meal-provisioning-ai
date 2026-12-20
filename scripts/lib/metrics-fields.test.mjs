// k2501: обязательный минимум метрики - значение или причина, без молчаливых прочерков.
import { describe, expect, it } from 'vitest';

import {
  FIELD_KEYS, NA_PREFIX, describeProblem, fieldState, isNaValue, naValue, parseNaSpecs, validateMetricFields,
} from '../../dsh-orchestrator/lib/process/metrics-fields.mjs';

const FULL = Object.fromEntries(FIELD_KEYS.map((k) => [k, '1']));

describe('metrics-fields: причина вместо значения', () => {
  it('канонический вид причины и распознавание', () => {
    expect(naValue('  ревью   не было ')).toBe('нет данных: ревью не было');
    expect(isNaValue('нет данных: ревью не было')).toBe(true);
    expect(isNaValue('5')).toBe(false);
  });

  it('состояние поля: значение, причина, прочерк, пусто, битая причина', () => {
    expect(fieldState('0')).toEqual({ filled: true, na: false, value: '0' });
    expect(fieldState('нет данных: нет ревью')).toEqual({ filled: true, na: true, reason: 'нет ревью' });
    expect(fieldState('—')).toEqual({ filled: false });
    expect(fieldState('')).toEqual({ filled: false });
    expect(fieldState(NA_PREFIX)).toEqual({ filled: false, badNa: true });
  });
});

describe('metrics-fields: разбор --na', () => {
  it('валидные причины по полям', () => {
    const { specs, problems } = parseNaSpecs(['t-review: ревью не было', 'files: дифф пустой']);
    expect(problems).toEqual([]);
    expect(specs.get('t-review')).toBe('ревью не было');
    expect(specs.get('files')).toBe('дифф пустой');
  });

  it('причина с двоеточием внутри сохраняется целиком', () => {
    expect(parseNaSpecs(['t-review: ждали: ревьюер занят']).specs.get('t-review')).toBe('ждали: ревьюер занят');
  });

  it('битый формат, неизвестное поле и пустая причина - проблемы', () => {
    expect(parseNaSpecs(['просто текст']).problems[0].code).toBe('bad-na-spec');
    expect(parseNaSpecs(['trip: x']).problems[0].code).toBe('unknown-field');
    expect(parseNaSpecs(['t-review:']).problems[0].code).toBe('na-without-reason');
  });

  it('две разные причины одного поля не разрешаются молча', () => {
    expect(parseNaSpecs(['files: a', 'files: b']).problems[0].code).toBe('na-duplicate');
    expect(parseNaSpecs(['files: a', 'files: a']).problems).toEqual([]);
  });
});

describe('metrics-fields: проверка строки', () => {
  it('все обязательные заполнены - проблем нет', () => {
    expect(validateMetricFields(FULL)).toEqual([]);
  });

  it('каждое недостающее поле называется отдельно', () => {
    const problems = validateMetricFields({ ...FULL, 't-review': '' });
    expect(problems).toEqual([{ field: 't-review', code: 'missing' }]);
    const all = validateMetricFields({});
    expect(all.map((p) => p.field)).toEqual(FIELD_KEYS);
  });

  it('причина заменяет значение', () => {
    expect(validateMetricFields({ ...FULL, files: '' }, { na: new Map([['files', 'файлов нет']]) })).toEqual([]);
  });

  it('пустая причина не считается', () => {
    const problems = validateMetricFields({ ...FULL, files: '' }, { na: new Map([['files', '  ']]) });
    expect(problems.map((p) => p.code)).toContain('na-without-reason');
  });

  it('значение и причина одного поля вместе - ошибка', () => {
    expect(validateMetricFields(FULL, { na: new Map([['gates', 'не было']]) })).toEqual([{ field: 'gates', code: 'value-and-na' }]);
  });

  it('гейты причиной не заменяются: нужно явное число', () => {
    expect(validateMetricFields({ ...FULL, gates: '' }, { na: new Map([['gates', 'stage gates не записан']]) }))
      .toEqual([{ field: 'gates', code: 'gates-na-forbidden' }]);
  });

  it('«ревью в том же ходе» — не причина: ревью замеряется', () => {
    expect(validateMetricFields({ ...FULL, 't-review': '' }, { na: new Map([['t-review', 'ревью в том же ходе, отдельного замера нет']]) }))
      .toEqual([{ field: 't-review', code: 'review-not-measured' }]);
    expect(validateMetricFields({ ...FULL, 't-review': '' }, { na: new Map([['t-review', 'ревью не было']]) })).toEqual([]);
  });

  it('«нет данных:» без текста в ячейке - ошибка', () => {
    expect(validateMetricFields({ ...FULL, rounds: NA_PREFIX })).toEqual([{ field: 'rounds', code: 'na-without-reason' }]);
  });

  it('причина для неизвестного поля - ошибка', () => {
    expect(validateMetricFields(FULL, { na: new Map([['trip', 'x']]) }).map((p) => p.code)).toContain('unknown-field');
  });
});

describe('metrics-fields: сообщения об отказах', () => {
  it('называет поле и что сделать', () => {
    expect(describeProblem({ field: 't-review', code: 'missing' })).toMatch(/t-review.*--na/);
    expect(describeProblem({ field: 'files', code: 'value-and-na' })).toMatch(/одновременно/);
    expect(describeProblem({ field: 'rounds', code: 'na-without-reason' })).toMatch(/причина пустая/);
  });
});
