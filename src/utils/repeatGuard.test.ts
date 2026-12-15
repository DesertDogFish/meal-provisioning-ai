/// <reference types="vitest/globals" />
import { describe, it, expect } from 'vitest';

import { createRepeatGuard } from './repeatGuard';

/**
 * k1644 (ревью P2-3): Enter + blur — одно действие. Гард пропускает повтор
 * того же значения в пределах окна, но не блокирует новое значение и повтор
 * спустя окно (пользователь осознанно ввёл то же число снова).
 */
describe('createRepeatGuard', () => {
  it('повтор того же значения в окне — пропуск, первое значение — отправка', () => {
    let t = 1000;
    const g = createRepeatGuard(1500, () => t);
    expect(g.isRepeat('i1', '100')).toBe(false);
    t += 5;
    expect(g.isRepeat('i1', '100')).toBe(true);
    expect(g.isRepeat('i1', 'null')).toBe(false);
    expect(g.isRepeat('i1', 'null')).toBe(true);
  });

  it('разные позиции не мешают друг другу', () => {
    let t = 0;
    const g = createRepeatGuard(1500, () => t);
    expect(g.isRepeat('i1', '100')).toBe(false);
    expect(g.isRepeat('i2', '100')).toBe(false);
  });

  it('спустя окно то же значение отправляется снова', () => {
    let t = 0;
    const g = createRepeatGuard(1500, () => t);
    expect(g.isRepeat('i1', '100')).toBe(false);
    t = 2000;
    expect(g.isRepeat('i1', '100')).toBe(false);
  });
});
