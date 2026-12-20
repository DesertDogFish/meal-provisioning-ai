// k4703, k4810: Соул ролей - два слоя (владелец и вставки оркестратора), права по
// слоям, канонический свитч automation.*, снапшоты soul_versions и сборка брифа.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openStore } from '../../dsh-orchestrator/lib/store/index.mjs';
import {
  ACTORS, ACTOR_LEAD, ACTOR_SYSTEM, ACTOR_USER, AGENT_SETTINGS_SWITCH, ROLES,
  REASON_NEEDS_OWNER_INSTRUCTION, REASON_OWNER_ONLY, addInsertion, agentSettingsLocked,
  composeBrief, getInsertions, getSoul, insertionsKey, listSoulVersions, removeInsertion,
  restoreSoulVersion, setSoul, soulKey,
} from '../../dsh-orchestrator/lib/role-soul.mjs';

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
    expect(listSoulVersions(store, 'coder')).toEqual([]);
  });

  it('setSoul пишет role.soul.<role> и не трогает вставки', () => {
    expect(setSoul(store, 'coder', 'Ты кодер.', { actor: ACTOR_USER }).ok).toBe(true);
    expect(store.settings.get('role.soul.coder')).toBe('Ты кодер.');
    expect(getSoul(store, 'coder')).toBe('Ты кодер.');
    expect(getInsertions(store, 'coder')).toEqual([]);
  });

  it('вставки оркестратора не перезаписывают Соул владельца', () => {
    setSoul(store, 'reviewer', 'Соул владельца.', { actor: ACTOR_USER });
    addInsertion(store, 'reviewer', { author: 'lead', text: 'Смотри миграции.' }, { actor: ACTOR_LEAD });
    addInsertion(store, 'reviewer', { author: 'lead', text: 'Второе правило.' }, { actor: ACTOR_LEAD });
    expect(getSoul(store, 'reviewer')).toBe('Соул владельца.');
    expect(getInsertions(store, 'reviewer').map((i) => i.text)).toEqual(['Смотри миграции.', 'Второе правило.']);
  });

  it('вставка получает автора и время', () => {
    const res = addInsertion(store, 'tester', { author: 'lead', text: 'Прогоняй guard --strict.' }, { actor: ACTOR_LEAD });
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
    setSoul(store, 'coder', 'кодер', { actor: ACTOR_USER });
    setSoul(store, 'orchestrator', 'оркестратор', { actor: ACTOR_USER });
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
    addInsertion(store, 'coder', { author: 'lead', text: 'a' }, { actor: ACTOR_LEAD });
    addInsertion(store, 'coder', { author: 'lead', text: 'b' }, { actor: ACTOR_LEAD });
    addInsertion(store, 'coder', { author: 'lead', text: 'c' }, { actor: ACTOR_LEAD });
    const res = removeInsertion(store, 'coder', 1, { actor: ACTOR_LEAD });
    expect(res.removed.text).toBe('b');
    expect(getInsertions(store, 'coder').map((i) => i.text)).toEqual(['a', 'c']);
  });

  it('индекс вне диапазона - RangeError', () => {
    addInsertion(store, 'coder', { author: 'lead', text: 'a' }, { actor: ACTOR_LEAD });
    expect(() => removeInsertion(store, 'coder', 1, { actor: ACTOR_LEAD })).toThrow(RangeError);
    expect(() => removeInsertion(store, 'coder', -1, { actor: ACTOR_LEAD })).toThrow(RangeError);
    expect(() => removeInsertion(store, 'coder', 0.5, { actor: ACTOR_LEAD })).toThrow(RangeError);
  });
});

describe('role-soul: канонический свитч automation.agentCannotChangeSettings', () => {
  it('по умолчанию включён (дефолт true) - агент не меняет Соул', () => {
    expect(agentSettingsLocked(store)).toBe(true);
    const res = setSoul(store, 'coder', 'нельзя');
    expect(res.ok).toBe(false);
    expect(getSoul(store, 'coder')).toBe('');
  });

  it('читается только канонический ключ: легаси agentCannotChangeSettings игнорируется', () => {
    store.settings.set('agentCannotChangeSettings', false);
    expect(agentSettingsLocked(store)).toBe(true);
    store.settings.set(AGENT_SETTINGS_SWITCH, false);
    expect(agentSettingsLocked(store)).toBe(false);
  });

  it('выключен - агент снова меняет Соул и вставки (прежнее поведение)', () => {
    store.settings.set(AGENT_SETTINGS_SWITCH, false);
    expect(setSoul(store, 'coder', 'можно').ok).toBe(true);
    expect(addInsertion(store, 'coder', { author: 'lead', text: 'тоже можно' }).ok).toBe(true);
  });

  it('включён - setSoul от агента отклоняется с предложением владельцу', () => {
    const res = setSoul(store, 'coder', 'Новый Соул');
    expect(res.ok).toBe(false);
    expect(res.reason).toBe(AGENT_SETTINGS_SWITCH);
    expect(res.proposal.to).toBe(ACTOR_USER);
    expect(res.proposal.value).toBe('Новый Соул');
    expect(getSoul(store, 'coder')).toBe('');
  });

  it('включён - вставки от агента не добавляются и не удаляются', () => {
    addInsertion(store, 'coder', { author: 'lead', text: 'старая' }, { actor: ACTOR_LEAD });
    expect(addInsertion(store, 'coder', { author: 'lead', text: 'новая' }).ok).toBe(false);
    expect(removeInsertion(store, 'coder', 0).ok).toBe(false);
    expect(getInsertions(store, 'coder').map((i) => i.text)).toEqual(['старая']);
  });

  it('владелец при свитче меняет и Соул, и вставки', () => {
    expect(setSoul(store, 'coder', 'от владельца', { actor: ACTOR_USER }).ok).toBe(true);
    expect(addInsertion(store, 'coder', { author: 'владелец', text: 'правило' }, { actor: ACTOR_USER }).ok).toBe(true);
    expect(getSoul(store, 'coder')).toBe('от владельца');
    expect(getInsertions(store, 'coder')).toHaveLength(1);
  });
});

describe('role-soul: акторы и права по слоям (§17.2)', () => {
  it('акторы - канонический список, владелец - user; owner отклоняется', () => {
    expect(ACTORS).toEqual(['user', 'lead', 'agent', 'system']);
    expect(() => setSoul(store, 'coder', 'x', { actor: 'owner' })).toThrow(TypeError);
  });

  it('system - не владелец: при свитче мутация отклоняется', () => {
    const res = setSoul(store, 'coder', 'x', { actor: ACTOR_SYSTEM });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe(AGENT_SETTINGS_SWITCH);
  });

  it('оркестратор вставляет правила в роли воркеров без ownerInstruction', () => {
    expect(addInsertion(store, 'coder', { author: 'lead', text: 'Пиши тесты' }, { actor: ACTOR_LEAD }).ok).toBe(true);
  });

  it('оркестратор не меняет текст Соула - это слой владельца', () => {
    const res = setSoul(store, 'coder', 'x', { actor: ACTOR_LEAD });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe(REASON_OWNER_ONLY);
    expect(getSoul(store, 'coder')).toBe('');
    expect(setSoul(store, 'coder', 'владелец', { actor: ACTOR_USER }).ok).toBe(true);
    const restore = restoreSoulVersion(store, 'coder', 1, { actor: ACTOR_LEAD });
    expect(restore.ok).toBe(false);
    expect(restore.reason).toBe(REASON_OWNER_ONLY);
    expect(getSoul(store, 'coder')).toBe('владелец');
  });

  it('в Соул оркестратора вставки - только по команде владельца', () => {
    const denied = addInsertion(store, 'orchestrator', { author: 'lead', text: 'решение сессии' }, { actor: ACTOR_LEAD });
    expect(denied.ok).toBe(false);
    expect(denied.reason).toBe(REASON_NEEDS_OWNER_INSTRUCTION);
    expect(getInsertions(store, 'orchestrator')).toEqual([]);
    const allowed = addInsertion(store, 'orchestrator', { author: 'lead', text: 'решение сессии' }, {
      actor: ACTOR_LEAD, ownerInstruction: 'владелец: запиши принятое решение',
    });
    expect(allowed.ok).toBe(true);
    expect(removeInsertion(store, 'orchestrator', 0, { actor: ACTOR_LEAD }).ok).toBe(false);
    expect(removeInsertion(store, 'orchestrator', 0, { actor: ACTOR_LEAD, ownerInstruction: 'владелец: убери' }).ok).toBe(true);
  });
});

describe('role-soul: soul_versions - снапшоты и restore', () => {
  it('каждый setSoul пишет снапшот с автором', () => {
    setSoul(store, 'coder', 'первый', { actor: ACTOR_USER });
    const second = setSoul(store, 'coder', 'второй', { actor: ACTOR_USER });
    expect(second.version).toBe(2);
    expect(listSoulVersions(store, 'coder').map((v) => [v.version, v.soulText, v.changedBy]))
      .toEqual([[2, 'второй', 'user'], [1, 'первый', 'user']]);
  });

  it('restore возвращает старую версию и пишет её новой версией', () => {
    setSoul(store, 'coder', 'первый', { actor: ACTOR_USER });
    setSoul(store, 'coder', 'второй', { actor: ACTOR_USER });
    const res = restoreSoulVersion(store, 'coder', 1, { actor: ACTOR_USER });
    expect(res.ok).toBe(true);
    expect(res.soul).toBe('первый');
    expect(res.restoredFrom).toBe(1);
    expect(res.version).toBe(3);
    expect(getSoul(store, 'coder')).toBe('первый');
    expect(listSoulVersions(store, 'coder').map((v) => [v.version, v.soulText])).toEqual([[3, 'первый'], [2, 'второй'], [1, 'первый']]);
  });

  it('restore без прав ничего не меняет и не пишет версию', () => {
    setSoul(store, 'coder', 'первый', { actor: ACTOR_USER });
    const res = restoreSoulVersion(store, 'coder', 1);
    expect(res.ok).toBe(false);
    expect(getSoul(store, 'coder')).toBe('первый');
    expect(listSoulVersions(store, 'coder')).toHaveLength(1);
  });

  it('несуществующая версия - RangeError, а не тихий пустой Соул', () => {
    setSoul(store, 'coder', 'первый', { actor: ACTOR_USER });
    expect(() => restoreSoulVersion(store, 'coder', 9, { actor: ACTOR_USER })).toThrow(RangeError);
    expect(() => restoreSoulVersion(store, 'coder', 0, { actor: ACTOR_USER })).toThrow(RangeError);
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
