import { describe, expect, it } from 'vitest';

import { decideSaveRoute } from './mealCompositionOffline';

/**
 * k1687: правило «прямой PUT или очередь» (k1651) вынесено из хука в чистую функцию.
 * Ошибка здесь тихо затирает чужие онлайн-правки состава — поэтому проверяем все ветки.
 */
describe('decideSaveRoute: прямой PUT или очередь', () => {
  it('свежий онлайн-снимок без очереди — прямой PUT', () => {
    expect(decideSaveRoute({ offline: false, pending: false })).toBe('direct');
  });

  it('есть недосланные правки — очередь (иначе затрём их на сервере)', () => {
    expect(decideSaveRoute({ offline: false, pending: true })).toBe('pending');
  });

  it('модуль открыт офлайн — очередь, даже если очередь пуста', () => {
    expect(decideSaveRoute({ offline: true, pending: false })).toBe('offline');
  });

  it('офлайн важнее очереди: база устарела в любом случае', () => {
    expect(decideSaveRoute({ offline: true, pending: true })).toBe('offline');
  });
});