// Тесты реестра теорий: блок отчёта → запись JSONL → очередь дашборда.
import fs from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  addTheory, isPendingTheory, nextTheoryId, parseTheoryBlock, parseTheoryLog,
  renderTheoryTemplate, summarizeTheories,
} from './lib/theories.mjs';

const REPORT = [
  '## Отчёт',
  '### Теория для проверки',
  '- наблюдал: 3 из 5 тестов падают на Windows',
  '- объясняет: путь с пробелом ломает spawn',
  '- как проверить: прогнать brief.mjs на пути с пробелом · мерить: exit code и число упавших тестов',
  '- если подтвердится: экранировать пути в brief',
  '',
  '## Что улучшить',
  '- медленно',
].join('\n');

const rec = (over = {}) => ({
  id: 'T-0001', at: '2026-12-10T10:00:00Z', card: 'k1', agent: 'coder-1m', status: 'ждёт проверки',
  observed: 'наблюдение', mechanism: 'механизм', prediction: 'предсказание', measure: 'мера', impact: 'эффект',
  ...over,
});

describe('теории: стандартный блок отчёта', () => {
  it('шаблон несёт 4 поля и правило пустого ответа', () => {
    const t = renderTheoryTemplate();
    for (const label of ['наблюдал', 'объясняет', 'как проверить', 'если подтвердится']) expect(t).toContain(label + ':');
    expect(t).toContain('мерить:');
    expect(t).toContain('наблюдал: нет');
  });

  it('инжект брифа требует блок теории (маркер видит spawn-guard)', () => {
    const inject = fs.readFileSync('scripts/inject-template.md', 'utf8');
    expect(inject).toMatch(/^\[теория\].*Теория для проверки/m);
    expect(inject).toContain('theories.mjs add');
  });

  it('разбирает блок с предсказанием и мерой', () => {
    const p = parseTheoryBlock(REPORT);
    expect(p.found).toBe(true);
    expect(p.errors).toEqual([]);
    expect(p.theory).toEqual({
      observed: '3 из 5 тестов падают на Windows',
      mechanism: 'путь с пробелом ломает spawn',
      prediction: 'прогнать brief.mjs на пути с пробелом',
      measure: 'exit code и число упавших тестов',
      impact: 'экранировать пути в brief',
    });
  });

  it('перенос строки продолжает поле, а следующий раздел закрывает блок', () => {
    const p = parseTheoryBlock([
      '### Теория для проверки',
      '- наблюдал: 2 прогона',
      '  подряд упали',
      '- объясняет: флейк',
      '- как проверить: повторить · мерить: доля чистых',
      '- если подтвердится: карантин',
      '## Хвост',
      '- наблюдал: это уже не теория',
    ].join('\n'));
    expect(p.theory.observed).toBe('2 прогона подряд упали');
  });

  it('нет блока - ошибка, а не молчание', () => {
    const p = parseTheoryBlock('просто отчёт');
    expect(p.found).toBe(false);
    expect(p.errors).toContain('нет блока «Теория для проверки»');
  });

  it('предсказание без «мерить» - ошибка: теорию нельзя проверить', () => {
    const p = parseTheoryBlock(REPORT.replace(' · мерить: exit code и число упавших тестов', ''));
    expect(p.errors.join('; ')).toContain('мерить');
  });

  it('пустой блок валиден для отчёта, но в реестр не идёт', () => {
    const p = parseTheoryBlock('### Теория для проверки\n- наблюдал: нет\n- объясняет: всё зелёное');
    expect(p.empty).toBe(true);
    expect(p.errors).toEqual([]);
    expect(p.reason).toBe('всё зелёное');
  });
});

describe('теории: реестр JSONL', () => {
  it('битая строка журнала пропускается', () => {
    const records = parseTheoryLog(JSON.stringify(rec()) + '\nэто не JSON\n' + JSON.stringify(rec({ id: 'T-0002' })));
    expect(records.map((r) => r.id)).toEqual(['T-0001', 'T-0002']);
  });

  it('id продолжается по максимуму, а не по числу строк', () => {
    expect(nextTheoryId([])).toBe('T-0001');
    expect(nextTheoryId([rec(), rec({ id: 'T-0007' })])).toBe('T-0008');
  });

  it('addTheory пишет запись со статусом «ждёт проверки», карточкой и агентом', () => {
    const res = addTheory({ registryText: '', card: 'k3647', agent: 'coder-1m', reportText: REPORT, at: '2026-12-15T06:00:00Z' });
    expect(res.written).toBe(true);
    expect(res.entry).toMatchObject({ id: 'T-0001', card: 'k3647', agent: 'coder-1m', status: 'ждёт проверки' });
    expect(isPendingTheory(res.entry)).toBe(true);
  });

  it('повторная запись той же теории не дублируется', () => {
    const first = addTheory({ registryText: '', card: 'k3647', agent: 'c1', reportText: REPORT });
    const second = addTheory({ registryText: first.line, card: 'k3647', agent: 'c1', reportText: REPORT });
    expect(second.written).toBe(false);
    expect(second.reason).toBe('уже в реестре');
    expect(second.entry.id).toBe(first.entry.id);
  });

  it('без карточки или агента - ошибка, а не запись-сирота', () => {
    const res = addTheory({ registryText: '', card: '', agent: '', reportText: REPORT });
    expect(res.written).toBe(false);
    expect(res.errors.join('; ')).toContain('--card');
    expect(res.errors.join('; ')).toContain('--agent');
  });

  it('очередь: сколько, старейшая и от кого; подтверждённые не ждут', () => {
    const q = summarizeTheories([
      rec(),
      rec({ id: 'T-0002', at: '2026-12-12T10:00:00Z', agent: 'reviewer-1' }),
      rec({ id: 'T-0003', at: '2026-12-13T10:00:00Z', status: 'подтверждена' }),
    ], { now: new Date('2026-12-15T10:00:00Z') });
    expect(q.count).toBe(2);
    expect(q.oldest.id).toBe('T-0001');
    expect(q.oldest.ageMin).toBeGreaterThan(0);
    expect(q.byAgent).toEqual([{ agent: 'coder-1m', count: 1 }, { agent: 'reviewer-1', count: 1 }]);
  });
});
