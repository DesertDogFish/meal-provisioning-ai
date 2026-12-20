// k4603: TTL агента - возраст от первого start-замера, граница порога и следующее имя жизни.
import { describe, expect, it } from 'vitest';

import { DEFAULT_MAX_SESSION_MINUTES, agentAgeMinutes, maxSessionMinutes, nextAgentName, shouldRecreate } from '../../dsh-orchestrator/lib/agent-lifecycle.mjs';

const NOW = new Date('2026-12-17T09:00:00Z');
const at = (min) => new Date(NOW.getTime() - min * 60000).toISOString();
const start = (agent, min, extra = {}) => ({ kind: 'start', agent, ts: at(min), ...extra });

describe('agentAgeMinutes', () => {
  it('нет start-записей - молодая жизнь (null), а не ноль минут', () => {
    expect(agentAgeMinutes({ agent: 'coder-x', records: [], now: NOW })).toBeNull();
    expect(agentAgeMinutes({ agent: 'coder-x', records: [{ kind: 'finish', agent: 'coder-x', ts: at(90) }], now: NOW })).toBeNull();
  });

  it('возраст от ПЕРВОГО старта, а не от последнего', () => {
    const records = [start('coder-x', 5), start('coder-x', 120), start('coder-x', 60)];
    expect(agentAgeMinutes({ agent: 'coder-x', records, now: NOW })).toBe(120);
  });

  it('чужие агенты и битые ts не считаются', () => {
    const records = [start('coder-y', 500), { kind: 'start', agent: 'coder-x', ts: 'не дата' }, start('coder-x', 30)];
    expect(agentAgeMinutes({ agent: 'coder-x', records, now: NOW })).toBe(30);
  });

  it('ровно 60 минут - граница, будущий старт - 0', () => {
    expect(agentAgeMinutes({ agent: 'coder-x', records: [start('coder-x', 60)], now: NOW })).toBe(60);
    expect(agentAgeMinutes({ agent: 'coder-x', records: [{ kind: 'start', agent: 'coder-x', ts: '2026-12-17T10:00:00Z' }], now: NOW })).toBe(0);
  });
});

describe('shouldRecreate', () => {
  it('граница включающая: 59 - нет, 60 - да, больше - да', () => {
    expect(shouldRecreate({ ageMin: 59, maxMinutes: 60 })).toBe(false);
    expect(shouldRecreate({ ageMin: 60, maxMinutes: 60 })).toBe(true);
    expect(shouldRecreate({ ageMin: 61, maxMinutes: 60 })).toBe(true);
  });

  it('нет возраста или порог отключён - не пересоздаём', () => {
    expect(shouldRecreate({ ageMin: null, maxMinutes: 60 })).toBe(false);
    expect(shouldRecreate({ ageMin: 100, maxMinutes: 0 })).toBe(false);
    expect(shouldRecreate({ ageMin: 100, maxMinutes: -5 })).toBe(false);
    expect(shouldRecreate({ ageMin: 100, maxMinutes: 'abc' })).toBe(false);
  });
});

describe('maxSessionMinutes', () => {
  it('дефолт 60, если настройки нет, она 0 или мусор', () => {
    expect(DEFAULT_MAX_SESSION_MINUTES).toBe(60);
    expect(maxSessionMinutes({})).toBe(60);
    expect(maxSessionMinutes({ agents: {} })).toBe(60);
    expect(maxSessionMinutes({ agents: { maxSessionMinutes: 0 } })).toBe(60);
    expect(maxSessionMinutes({ agents: { maxSessionMinutes: -15 } })).toBe(60);
    expect(maxSessionMinutes({ agents: { maxSessionMinutes: 'abc' } })).toBe(60);
  });

  it('заданное число берётся как есть', () => {
    expect(maxSessionMinutes({ agents: { maxSessionMinutes: 15 } })).toBe(15);
    expect(maxSessionMinutes({ agents: { maxSessionMinutes: '45' } })).toBe(45);
  });
});

describe('nextAgentName', () => {
  it('оригинал без суффикса - первая жизнь, следующая -2', () => {
    expect(nextAgentName('coder-x', [])).toBe('coder-x-2');
    expect(nextAgentName('coder-x', ['coder-x'])).toBe('coder-x-2');
  });

  it('занятые имена сдвигают номер, чужие базы не мешают', () => {
    expect(nextAgentName('coder-x', ['coder-x', 'coder-x-2'])).toBe('coder-x-3');
    expect(nextAgentName('coder-x', ['coder-x-7', 'coder-y-9', 'coder-x-abc'])).toBe('coder-x-8');
  });

  it('уже пересозданное имя продолжается от своей базы, а не плодит двойной суффикс', () => {
    expect(nextAgentName('coder-x-2', ['coder-x', 'coder-x-2'])).toBe('coder-x-3');
    expect(nextAgentName('coder-x-2', [])).toBe('coder-x-3');
  });

  it('пустое имя остаётся пустым', () => {
    expect(nextAgentName('', [])).toBe('');
    expect(nextAgentName(null, ['coder-x-2'])).toBe('');
  });
});
