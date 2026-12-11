import { describe, it, expect } from 'vitest';

import { formatFileSize } from './fileSize';

describe('formatFileSize (k1191)', () => {
  it('байты до 1 КБ', () => {
    expect(formatFileSize(0)).toBe('0 Б');
    expect(formatFileSize(512)).toBe('512 Б');
    expect(formatFileSize(1023)).toBe('1023 Б');
  });

  it('килобайты: округление до целого', () => {
    expect(formatFileSize(1024)).toBe('1 КБ');
    expect(formatFileSize(1536)).toBe('2 КБ');
    expect(formatFileSize(1024 * 1024 - 1)).toBe('1024 КБ');
  });

  it('мегабайты: один знак после запятой через ru-формат', () => {
    expect(formatFileSize(1024 * 1024)).toBe('1,0 МБ');
    expect(formatFileSize(Math.round(1.5 * 1024 * 1024))).toBe('1,5 МБ');
  });
});
