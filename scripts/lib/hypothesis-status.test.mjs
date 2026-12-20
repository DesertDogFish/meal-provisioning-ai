// Тесты scripts/lib/hypothesis-status.mjs — одного источника состояния H для
// guard, hypotheses.mjs и iteration-close (k3872).
import { describe, expect, it } from 'vitest';
import { hypothesisStatus, lastRetroIteration, observationsOf } from '../../dsh-orchestrator/lib/guard/lib/hypothesis-status.mjs';

const REG = '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n';
const ROW = (id, status = 'проверяется', date = '12.12') => `| ${id} | ${date} | гипотеза | предсказание | ${status} |\n`;
const OBS = (id, n) => `- Наблюдение по ${id} (итерация ${n}): x\n`;
const RETRO = (last) => Array.from({ length: last }, (_, i) => `## Итерация ${i + 1} · k1\nx\n`).join('');

const status = (opts = {}) => hypothesisStatus({ registry: [{ id: 'H1', date: '12.12', text: 't', status: 'проверяется' }], ...opts });

describe('hypothesis-status: закрываемая итерация не считается в трендах', () => {
  it('H на границе порога: после записи итерации «буксует», при закрытии - ещё нет', () => {
    const cycleText = REG + ROW('H1') + OBS('H1', 5);
    // ретро до 8: без движения 3 (порог >3 не превышен)
    const before = status({ cycleText, retroText: RETRO(8) });
    expect(before.stuck).toEqual([]);
    expect(before.rows[0].idle).toBe(3);
    // записали итерацию 9 - та же H теперь «буксует» (4 > 3), хотя ничего не изменилось
    const afterWrite = status({ cycleText, retroText: RETRO(9) });
    expect(afterWrite.stuck).toEqual(['H1']);
    // закрытие судит на начале итерации 9: состояние то же, что видел guard до записей
    const duringClose = status({ cycleText, retroText: RETRO(9), closingIteration: 9 });
    expect(duringClose.stuck).toEqual([]);
    expect(duringClose.rows[0].idle).toBe(3);
  });

  it('наблюдение этой же итерации не ухудшает и не улучшает закрываемую H', () => {
    const cycleText = REG + ROW('H1') + OBS('H1', 8);
    const duringClose = status({ cycleText, retroText: RETRO(9), closingIteration: 9 });
    // eval = 8, наблюдение на 8 -> без движения 0
    expect(duringClose.rows[0].state).toBe('движется');
    expect(duringClose.rows[0].idle).toBe(0);
  });

  it('без --closing-iteration поведение прежнее: судим по последней итерации', () => {
    const s = status({ cycleText: REG + ROW('H1') + OBS('H1', 5), retroText: RETRO(9) });
    expect(s.iter).toBe(9);
    expect(s.lastIter).toBe(9);
    expect(s.stuck).toEqual(['H1']);
  });
});

describe('hypothesis-status: дедлайн и заморозка', () => {
  it('дедлайн = последнее наблюдение + 5 итераций, просрочка видна', () => {
    const s = status({ cycleText: REG + ROW('H1') + OBS('H1', 5), retroText: RETRO(11) });
    expect(s.rows[0].deadline).toBe(10);
    expect(s.overdue.map((x) => x.id)).toEqual(['H1']);
  });

  it('«нужен ещё замер, n=k» снимает просрочку явно', () => {
    const registry = [{ id: 'H1', date: '12.12', text: 't', status: 'проверяется', evidence: 'нужен ещё замер, n=2' }];
    const s = status({ registry, cycleText: REG + OBS('H1', 5), retroText: RETRO(11) });
    expect(s.overdue).toEqual([]);
    expect(s.extended.map((x) => x.id)).toEqual(['H1']);
  });

  it('явный дедлайн в доказательстве главнее вычисленного', () => {
    const registry = [{ id: 'H1', date: '12.12', text: 't', status: 'проверяется', evidence: 'дедлайн: итерация 6' }];
    const s = status({ registry, cycleText: REG + OBS('H1', 1), retroText: RETRO(10) });
    expect(s.rows[0].deadline).toBe(6);
    expect(s.overdue.map((x) => x.id)).toEqual(['H1']);
  });

  it('свежая H без наблюдений - «новая», старая - «мёртвая»', () => {
    const today = '15.12';
    const registry = [
      { id: 'H1', date: today, text: 't', status: 'проверяется' },
      { id: 'H2', date: '01.01', text: 't', status: 'проверяется' },
    ];
    const s = status({ registry, cycleText: REG, retroText: RETRO(5), today });
    expect(s.fresh).toEqual(['H1']);
    expect(s.dead).toEqual(['H2']);
  });
});

describe('hypothesis-status: наблюдения', () => {
  it('считаются только строки с номером итерации, повтор в одной итерации - один раз', () => {
    const cycleText = REG + OBS('H1', 5) + OBS('H1', 5) + OBS('H1', 6) + '- Наблюдение по H1: без номера\n';
    const obs = observationsOf(cycleText);
    expect([...obs.get('H1')].sort()).toEqual([5, 6]);
    expect(lastRetroIteration(RETRO(7))).toBe(7);
  });
});
