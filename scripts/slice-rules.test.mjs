// Тест лежит в scripts/, а не рядом с модулем в scripts/lib/: vitest.scripts.config.ts
// включает только scripts/*.test.mjs, тесты scripts/lib/*.test.mjs в прогон не попадают.
import { describe, expect, it } from 'vitest';

import { BRIEF_MODES } from '../dsh-orchestrator/lib/process/brief-env.mjs';
import { COMMON_CONTRACT, MODE_RULES, renderRulesReportLine, renderSliceRulesBlock, sliceRules } from '../dsh-orchestrator/lib/process/slice-rules.mjs';

const modeNames = Object.keys(BRIEF_MODES);

describe('slice-rules: общий контракт', () => {
  it('непустой, у каждого пункта уникальный id и текст', () => {
    expect(COMMON_CONTRACT.length).toBeGreaterThanOrEqual(3);
    const ids = COMMON_CONTRACT.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of COMMON_CONTRACT) {
      expect(r.id).toMatch(/^К\d+$/);
      expect(r.text.trim()).not.toBe('');
    }
  });

  it('дефолтный режим code добавляет профильный слой', () => {
    const s = sliceRules('');
    expect(s.modes).toEqual(['code']);
    expect(s.total).toBe(COMMON_CONTRACT.length + MODE_RULES.code.length);
  });
});

describe('slice-rules: профильные слои', () => {
  it('покрыты ровно режимы brief-env (новый режим без правил валит тест)', () => {
    expect(Object.keys(MODE_RULES).sort()).toEqual([...modeNames].sort());
  });

  it.each(modeNames)('режим %s: 3-8 пунктов, свой блок, id с префиксом режима', (mode) => {
    const rules = MODE_RULES[mode];
    expect(rules.length).toBeGreaterThanOrEqual(3);
    expect(rules.length).toBeLessThanOrEqual(8);
    const ids = rules.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of rules) {
      // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- mode - константа теста
      expect(r.id).toMatch(new RegExp('^' + mode + '-\\d+$'));
      expect(r.text.trim()).not.toBe('');
    }
    const block = renderSliceRulesBlock(mode);
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- mode - константа теста
    expect(block).toMatch(new RegExp('Режим ' + mode + ':'));
    for (const r of rules) expect(block).toContain('- ' + r.id + '. ');
  });

  it('несколько режимов: порядок списка, без дублей, сумма правил', () => {
    const s = sliceRules('tests,code,tests');
    expect(s.modes).toEqual(['tests', 'code']);
    expect(s.groups.map((g) => g.mode)).toEqual(['tests', 'code']);
    expect(s.total).toBe(COMMON_CONTRACT.length + MODE_RULES.tests.length + MODE_RULES.code.length);
    const block = renderSliceRulesBlock('tests,code');
    expect(block.indexOf('Режим tests:')).toBeLessThan(block.indexOf('Режим code:'));
  });

  it('пресет full раскрывается в plan, code, tests, checks', () => {
    const s = sliceRules('full');
    expect(s.modes).toEqual(['plan', 'code', 'tests', 'checks']);
    expect(s.total).toBe(COMMON_CONTRACT.length + ['plan', 'code', 'tests', 'checks'].reduce((n, m) => n + MODE_RULES[m].length, 0));
  });

  it('неизвестный режим: только общий контракт, без профильного блока', () => {
    const s = sliceRules('teleport');
    expect(s.modes).toEqual([]);
    expect(s.unknown).toEqual(['teleport']);
    expect(s.total).toBe(COMMON_CONTRACT.length);
    const block = renderSliceRulesBlock('teleport');
    expect(block).toMatch(/## Правила среза: только общий контракт/);
    expect(block).toMatch(/ВНИМАНИЕ: неизвестный режим teleport/);
    expect(block).not.toMatch(/Режим /);
  });

  it('неизвестный режим рядом с известным не отменяет известный', () => {
    const s = sliceRules('code,teleport');
    expect(s.modes).toEqual(['code']);
    expect(s.unknown).toEqual(['teleport']);
    expect(s.total).toBe(COMMON_CONTRACT.length + MODE_RULES.code.length);
  });
});

describe('slice-rules: строка отчёта', () => {
  it('N совпадает с числом правил блока, поля для агента на месте', () => {
    const line = renderRulesReportLine('code,fix');
    const n = COMMON_CONTRACT.length + MODE_RULES.code.length + MODE_RULES.fix.length;
    expect(line).toBe('правила: ' + n + ' · соблюдены: <идентификаторы или «все»> · отклонены: <идентификатор и причина или «нет»>');
  });

  it('без режима считает дефолтный code', () => {
    expect(renderRulesReportLine('')).toMatch(new RegExp('^правила: ' + (COMMON_CONTRACT.length + MODE_RULES.code.length) + ' '));
  });
});
