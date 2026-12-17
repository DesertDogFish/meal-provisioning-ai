// k4703: Соул ролей - два слоя (владелец и вставки оркестратора), единый свитч и сборка брифа.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openStore } from './store/index.mjs';
import {
  ACTOR_OWNER, AGENT_SETTINGS_SWITCH, ROLES, addInsertion, agentSettingsLocked, composeBrief,
  getInsertions, getSoul, insertionsKey, removeInsertion, setSoul, soulKey,
} from './role-soul.mjs';

let dir;
let store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'role-soul-'));
  store = openStore({ file: path.join(dir, 'orchestrator.db') });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

describe('role-soul: хранение', () => {
  it('пустой Соул и пустые вставки - это "", а не ошибка', () => {
    expect(getSoul(store, 'coder')).toBe('');
    expect(getInsertions(store, 'coder')).toEqual([]);
  });

  it('setSoul пишет role.soul.<role> и не трогает вставки', () => {
    expect(setSoul(store, 'coder', 'Ты кодер.').ok).toBe(true);
    expect(store.settings.get('role.soul.coder')).toBe('Ты кодер.');
    expect(getSoul(store, 'coder')).toBe('Ты кодер.');
    expect(getInsertions(store, 'coder')).toEqual([]);
  });

  it('вставки оркестратора не перезаписывают Соул владельца', () => {
    setSoul(store, 'reviewer', 'Соул владельца.');
    addInsertion(store, 'reviewer', { author: 'lead', text: 'Смотри миграции.' });
    addInsertion(store, 'reviewer', { author: 'lead', text: 'Второе правило.' });
    expect(getSoul(store, 'reviewer')).toBe('Соул владельца.');
    expect(getInsertions(store, 'reviewer').map((i) => i.text)).toEqual(['Смотри миграции.', 'Второе правило.']);
  });

  it('вставка получает автора и время', () => {
    const res = addInsertion(store, 'tester', { author: 'lead', text: 'Прогоняй guard --strict.' });
    expect(res.insertion.author).toBe('lead');
    expect(res.insertion.text).toBe('Прогоняй guard --strict.');
    expect(Number.isFinite(Date.parse(res.insertion.ts))).toBe(true);
  });

  it('мусор во вставках фильтруется, а не роняет чтение', () => {
    store.settings.set('role.insertions.coder', [
      { author: 'lead', text: 'ok', ts: 't1' }, null, { author: 'x' }, { text: '   ' },
    ]);
    expect(getInsertions(store, 'coder')).toEqual([{ author: 'lead', text: 'ok', ts: 't1' }]);
  });

  it('отдельные роли - отдельные ключи', () => {
    setSoul(store, 'coder', 'кодер');
    setSoul(store, 'orchestrator', 'оркестратор');
    expect(getSoul(store, 'coder')).toBe('кодер');
    expect(getSoul(store, 'orchestrator')).toBe('оркестратор');
    expect(getSoul(store, 'tester')).toBe('');
    expect(soulKey('coder')).toBe('role.soul.coder');
    expect(insertionsKey('tester')).toBe('role.insertions.tester');
  });

  it('все объявленные роли принимаются, незнакомая - TypeError', () => {
    for (const role of ROLES) expect(getSoul(store, role)).toBe('');
    expect(() => getSoul(store, 'nope')).toThrow(TypeError);
    expect(() => addInsertion(store, 'nope', { author: 'lead', text: 'x' })).toThrow(TypeError);
  });

  it('addInsertion требует автора и текст', () => {
    expect(() => addInsertion(store, 'coder', { author: '', text: 'x' })).toThrow(TypeError);
    expect(() => addInsertion(store, 'coder', { author: 'lead', text: '  ' })).toThrow(TypeError);
  });
});

describe('role-soul: remove по индексу', () => {
  it('убирает нужную вставку, порядок остальных сохраняется', () => {
    addInsertion(store, 'coder', { author: 'lead', text: 'a' });
    addInsertion(store, 'coder', { author: 'lead', text: 'b' });
    addInsertion(store, 'coder', { author: 'lead', text: 'c' });
    const res = removeInsertion(store, 'coder', 1);
    expect(res.removed.text).toBe('b');
    expect(getInsertions(store, 'coder').map((i) => i.text)).toEqual(['a', 'c']);
  });

  it('индекс вне диапазона - RangeError', () => {
    addInsertion(store, 'coder', { author: 'lead', text: 'a' });
    expect(() => removeInsertion(store, 'coder', 1)).toThrow(RangeError);
    expect(() => removeInsertion(store, 'coder', -1)).toThrow(RangeError);
    expect(() => removeInsertion(store, 'coder', 0.5)).toThrow(RangeError);
  });
});

describe('role-soul: единый свитч agentCannotChangeSettings', () => {
  it('выключен - агент меняет Соул и вставки (прежнее поведение)', () => {
    expect(agentSettingsLocked(store)).toBe(false);
    expect(setSoul(store, 'coder', 'можно').ok).toBe(true);
    expect(addInsertion(store, 'coder', { author: 'lead', text: 'тоже можно' }).ok).toBe(true);
  });

  it('включён - setSoul от агента отклоняется с предложением владельцу', () => {
    store.settings.set(AGENT_SETTINGS_SWITCH, true);
    expect(agentSettingsLocked(store)).toBe(true);
    const res = setSoul(store, 'coder', 'Новый Соул');
    expect(res.ok).toBe(false);
    expect(res.reason).toBe(AGENT_SETTINGS_SWITCH);
    expect(res.proposal.to).toBe('owner');
    expect(res.proposal.value).toBe('Новый Соул');
    expect(getSoul(store, 'coder')).toBe('');
  });

  it('включён - вставки от агента не добавляются и не удаляются', () => {
    addInsertion(store, 'coder', { author: 'lead', text: 'старая' });
    store.settings.set(AGENT_SETTINGS_SWITCH, true);
    expect(addInsertion(store, 'coder', { author: 'lead', text: 'новая' }).ok).toBe(false);
    expect(removeInsertion(store, 'coder', 0).ok).toBe(false);
    expect(getInsertions(store, 'coder').map((i) => i.text)).toEqual(['старая']);
  });

  it('владелец при свитче меняет и Соул, и вставки', () => {
    store.settings.set(AGENT_SETTINGS_SWITCH, true);
    expect(setSoul(store, 'coder', 'от владельца', { actor: ACTOR_OWNER }).ok).toBe(true);
    expect(addInsertion(store, 'coder', { author: 'владелец', text: 'правило' }, { actor: ACTOR_OWNER }).ok).toBe(true);
    expect(getSoul(store, 'coder')).toBe('от владельца');
    expect(getInsertions(store, 'coder')).toHaveLength(1);
  });
});

describe('role-soul: composeBrief', () => {
  it('пустой Соул → только инжект', () => {
    const inject = '## Правила (обязательный инжект)\n- не коммить в main';
    expect(composeBrief({ inject })).toBe(inject);
    expect(composeBrief({ soul: '   ', insertions: [], inject })).toBe(inject);
  });

  it('порядок: Соул → 2 вставки (с авторами) → инжект → задание → карточка', () => {
    const text = composeBrief({
      soul: 'СОУЛ',
      insertions: [
        { author: 'lead', text: 'ВСТАВКА-1', ts: '2026-12-17T12:00:00.000Z' },
        { author: 'владелец', text: 'ВСТАВКА-2', ts: '' },
      ],
      inject: 'ИНЖЕКТ',
      task: 'ЗАДАНИЕ',
      card: 'КАРТОЧКА',
    });
    const positions = ['СОУЛ', 'lead', 'ВСТАВКА-1', 'владелец', 'ВСТАВКА-2', 'ИНЖЕКТ', 'ЗАДАНИЕ', 'КАРТОЧКА']
      .map((needle) => text.indexOf(needle));
    expect(positions.every((i) => i >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it('одинаковые блоки не дублируются', () => {
    expect(composeBrief({ soul: 'ОДНО И ТО ЖЕ', inject: 'ОДНО И ТО ЖЕ' })).toBe('ОДНО И ТО ЖЕ');
    expect(composeBrief({ task: 'X', card: 'X', inject: '' })).toBe('X');
  });

  it('пустые блоки пропускаются, вставок нет - их заголовка нет', () => {
    expect(composeBrief({ inject: '', task: 'ЗАДАНИЕ', card: '' })).toBe('ЗАДАНИЕ');
    expect(composeBrief({ inject: 'И' })).not.toContain('вставка');
  });

  it('каждая вставка - отдельным блоком со своим автором', () => {
    const text = composeBrief({
      insertions: [{ author: 'lead', text: 'первая', ts: 't1' }, { author: 'reviewer', text: 'вторая', ts: 't2' }],
      inject: 'ИНЖЕКТ',
    });
    expect(text).toContain('вставка 1 · lead · t1\nпервая');
    expect(text).toContain('вставка 2 · reviewer · t2\nвторая');
  });
});
