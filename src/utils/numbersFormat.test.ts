import { describe, it, expect } from 'vitest';

import { pluralize } from './pluralize';
import { formatRub, formatDateRange } from './format';

describe('pluralize — русские формы', () => {
  it('1 → порция', () => { expect(pluralize(1, ['порция', 'порции', 'порций'])).toBe('порция'); });
  it('2 → порции', () => { expect(pluralize(2, ['порция', 'порции', 'порций'])).toBe('порции'); });
  it('4 → порции', () => { expect(pluralize(4, ['порция', 'порции', 'порций'])).toBe('порции'); });
  it('5 → порций', () => { expect(pluralize(5, ['порция', 'порции', 'порций'])).toBe('порций'); });
  it('11 → порций (не «порция»)', () => { expect(pluralize(11, ['порция', 'порции', 'порций'])).toBe('порций'); });
  it('21 → порция', () => { expect(pluralize(21, ['порция', 'порции', 'порций'])).toBe('порция'); });
});

describe('formatRub — округление без float в тексте', () => {
  it('округляет копейки', () => { expect(formatRub(1234.56)).toContain('1\u00A0235'); });
  it('не печатает -0', () => { expect(formatRub(-0.2)).not.toContain('-'); });
  it('пустое значение — тире', () => { expect(formatRub(null)).toBe('—'); });
});

describe('formatDateRange — длинный месяц', () => {
  it('14 ноября — 20 ноября', () => {
    expect(formatDateRange('2026-11-14', '2026-11-20')).toBe('14 ноября — 20 ноября');
  });
  it('разные месяцы/годы', () => {
    expect(formatDateRange('2026-12-31', '2027-01-02')).toBe('31 декабря — 2 января');
  });
});
