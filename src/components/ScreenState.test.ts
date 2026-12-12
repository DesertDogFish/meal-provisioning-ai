/// <reference types="vitest/globals" />
import { describe, it, expect } from 'vitest';

import { resolveScreenState } from './ScreenState';

describe('resolveScreenState — приоритет состояний (k1997)', () => {
  it('error побеждает всё остальное', () => {
    expect(resolveScreenState({ error: 'boom', offline: true, loading: true, empty: true })).toBe('error');
  });

  it('offline раньше loading и empty', () => {
    expect(resolveScreenState({ offline: true, loading: true, empty: true })).toBe('offline');
  });

  it('loading раньше empty', () => {
    expect(resolveScreenState({ loading: true, empty: true })).toBe('loading');
  });

  it('empty — данные есть, список пуст', () => {
    expect(resolveScreenState({ empty: true })).toBe('empty');
  });

  it('пустой ввод и null-ошибка дают ready', () => {
    expect(resolveScreenState({})).toBe('ready');
    expect(resolveScreenState({ error: null, loading: false, empty: false })).toBe('ready');
  });
});
