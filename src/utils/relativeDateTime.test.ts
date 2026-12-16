import { describe, expect, it } from 'vitest';

import {
  formatRelativeDateTime,
  formatRelativeDateTimeComma,
  relativeDateTimeParts,
} from './relativeDateTime';

/** 16.12.2026 15:00 локально - опора для «сегодня/вчера». */
const now = new Date(2026, 11, 16, 15, 0, 0);
const at = (d: number, h: number, min: number) => new Date(2026, 11, d, h, min).toISOString();

describe('relativeDateTime: одна подпись времени для интеграций и «Разбора»', () => {
  it('сегодня/вчера - словами, старше - ДД.ММ, время всегда ЧЧ:ММ', () => {
    expect(relativeDateTimeParts(at(16, 9, 2), now)).toEqual({ day: 'сегодня', clock: '09:02' });
    expect(relativeDateTimeParts(at(15, 18, 12), now)).toEqual({ day: 'вчера', clock: '18:12' });
    expect(relativeDateTimeParts(at(5, 18, 4), now)).toEqual({ day: '05.12', clock: '18:04' });
  });

  it('пусто и мусор - null/пустая строка, а не «Invalid Date»', () => {
    expect(relativeDateTimeParts(null, now)).toBeNull();
    expect(relativeDateTimeParts('не дата', now)).toBeNull();
    expect(formatRelativeDateTime(undefined, now)).toBe('');
  });

  it('два разделителя макета: пробел и запятая', () => {
    expect(formatRelativeDateTime(at(16, 9, 2), now)).toBe('сегодня 09:02');
    expect(formatRelativeDateTimeComma(at(16, 9, 2), now)).toBe('сегодня, 09:02');
  });
});
