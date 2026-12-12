import { describe, expect, it } from 'vitest';

import { declaredModes, modeFindings } from './mode-guard.mjs';

const BRIEF = '## Режим среза: plan, code\n';
const stage = (name, mode) => ({ kind: 'stage', name, sec: 60, ...(mode ? { mode } : {}) });

describe('mode-guard', () => {
  it('declaredModes читает строку брифа', () => {
    expect(declaredModes(BRIEF)).toEqual(['plan', 'code']);
    expect(declaredModes('без режимов')).toEqual([]);
  });

  it('stage без mode при объявленных режимах - замечание', () => {
    const f = modeFindings({ records: [stage('implement')], briefText: BRIEF });
    expect(f).toHaveLength(1);
    expect(f[0]).toMatch(/без --mode/);
  });

  it('mode не из брифа - замечание', () => {
    const f = modeFindings({ records: [stage('implement', 'research')], briefText: BRIEF });
    expect(f[0]).toMatch(/не из брифа/);
  });

  it('без объявленных режимов stage не проверяется (старый формат)', () => {
    expect(modeFindings({ records: [stage('implement')] })).toEqual([]);
  });

  it('blocked не требует режима', () => {
    expect(modeFindings({ records: [stage('blocked')], briefText: BRIEF })).toEqual([]);
  });

  it('расхождение суммы режимов с итогом >10% - замечание, 10% и меньше - нет', () => {
    expect(modeFindings({ logLine: '[этапы: code 20 · итого 20] [режимы: code 25]' })).toHaveLength(1);
    expect(modeFindings({ logLine: '[этапы: code 20 · итого 20] [режимы: code 21]' })).toEqual([]);
  });

  it('маркер «не применимо» не считается', () => {
    expect(modeFindings({ logLine: '[этапы: code 20 · итого 20] [режимы: не применимо]' })).toEqual([]);
  });
});
