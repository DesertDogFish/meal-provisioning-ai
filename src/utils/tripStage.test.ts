/// <reference types="vitest/globals" />
import { describe, it, expect } from 'vitest';

import {
  DEFAULT_STAGE,
  LEGACY_STAGE_KEY,
  dropLegacyStage,
  readLegacyStage,
  readSavedStage,
  resolveStage,
  stageStorageKey,
  writeSavedStage,
  type StageStorage,
} from './tripStage';

/**
 * Стадия похода — per-trip ключ + приоритет URL.
 * Владелец 10.12.2026: общий `trip:lastStage` заставлял поход B открываться на
 * стадии похода A («дошёл до чеков, вышел — всё скинулось»). Тесты фиксируют
 * три правила: свой ключ у каждого похода, URL главнее, старый ключ — один раз.
 */

/** Простое хранилище в памяти — тесты не зависят от DOM/localStorage. */
function fakeStorage(init: Record<string, string> = {}): StageStorage & { dump(): Record<string, string> } {
  const map = new Map(Object.entries(init));
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    dump: () => Object.fromEntries(map),
  };
}

describe('tripStage — per-trip ключ стадии', () => {
  it('ключ стадии уникален для похода', () => {
    expect(stageStorageKey('2')).toBe('trip:2:lastStage');
    expect(stageStorageKey(2)).toBe('trip:2:lastStage');
    expect(stageStorageKey('1')).not.toBe(stageStorageKey('2'));
  });

  it('стадия одного похода не открывает ту же стадию другого', () => {
    const st = fakeStorage();
    writeSavedStage('2', 'checks', st);
    expect(readSavedStage('2', st)).toBe('checks');
    // поход 1 стадию не сохранял — он не наследует «Чеки» похода 2
    expect(readSavedStage('1', st)).toBeNull();
    expect(resolveStage('1', null, st)).toBe(DEFAULT_STAGE);
  });

  it('запись/чтение: сохранённая стадия возвращается', () => {
    const st = fakeStorage();
    expect(readSavedStage('2', st)).toBeNull();
    writeSavedStage('2', 'store', st);
    expect(readSavedStage('2', st)).toBe('store');
    expect(st.dump()['trip:2:lastStage']).toBe('store');
  });

  it('приватный режим (нет Storage) не бросает', () => {
    expect(readSavedStage('1', null)).toBeNull();
    expect(() => writeSavedStage('1', 'checks', null)).not.toThrow();
    expect(() => dropLegacyStage(null)).not.toThrow();
    expect(resolveStage('1', null, null)).toBe(DEFAULT_STAGE);
  });
});

describe('tripStage — приоритет URL над сохранённой стадией', () => {
  it('?stage= главнее сохранённой: ссылка самодостаточна', () => {
    const st = fakeStorage();
    writeSavedStage('2', 'menu', st);
    expect(resolveStage('2', 'checks', st)).toBe('checks');
    // старый id вкладки в URL тоже маппится в этап
    expect(resolveStage('2', 'checklist', st)).toBe('store');
  });

  it('без ?stage= берётся сохранённая стадия этого похода', () => {
    const st = fakeStorage();
    writeSavedStage('1', 'ready', st);
    expect(resolveStage('1', null, st)).toBe('ready');
    expect(resolveStage('1', '', st)).toBe('ready');
  });

  it('мусор в URL не ломает: parseStage → «Меню»', () => {
    const st = fakeStorage();
    writeSavedStage('1', 'checks', st);
    expect(resolveStage('1', 'garbage', st)).toBe('menu');
  });
});

describe('tripStage — миграция устаревшего общего ключа', () => {
  it('старое значение применяется один раз и удаляется', () => {
    const st = fakeStorage({ [LEGACY_STAGE_KEY]: 'checks' });
    // первое открытие любого похода: стадии ещё нет, применяем старое значение
    expect(resolveStage('2', null, st)).toBe('checks');
    expect(readLegacyStage(st)).toBe('checks');
    dropLegacyStage(st);
    // дальше оно не «перетекает» даже в тот же поход без своей стадии
    expect(readLegacyStage(st)).toBeNull();
    expect(resolveStage('2', null, st)).toBe(DEFAULT_STAGE);
    expect(st.dump()[LEGACY_STAGE_KEY]).toBeUndefined();
  });

  it('своя per-trip стадия главнее устаревшей', () => {
    const st = fakeStorage({ [LEGACY_STAGE_KEY]: 'ready' });
    writeSavedStage('1', 'shopping', st);
    expect(resolveStage('1', null, st)).toBe('shopping');
  });
});
