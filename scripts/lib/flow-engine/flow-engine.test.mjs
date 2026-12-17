// k4682: движок флоу - переходы по таблице, attention, пресеты и валидация схемы.
import { describe, expect, it } from 'vitest';

import { needsOwner, nextState } from './engine.mjs';
import { PRESET_NAMES, preset } from './presets.mjs';
import { validateFlow } from './validate.mjs';

const at = (stage, history = []) => ({ stage, history });

// Этап для фикстур валидатора: по умолчанию терминальный, переходы задаются явно.
const stage = (id, extra = {}) => ({
  id, column: 'c2', attention: 'auto', checks: [], onFail: 'block', transitions: {}, final: true, ...extra,
});
const flowOf = (stages, start = Object.keys(stages)[0]) => ({ id: 'test', start, stages });
const errorsOf = (flow) => validateFlow(flow).errors.join(' | ');

describe('nextState: переходы по таблице', () => {
  const flow = preset('standard'); // todo → coding → review → release → done

  it('явное событие двигает на этап из transitions и пишет history', () => {
    const s1 = nextState(flow, at('todo'), 'start');
    expect(s1).toEqual({ stage: 'coding', history: ['todo'], blocked: false });
    const s2 = nextState(flow, s1, 'submit');
    expect(s2.stage).toBe('review');
    expect(s2.history).toEqual(['todo', 'coding']);
  });

  it('без события действует переход по умолчанию', () => {
    expect(nextState(flow, at('coding')).stage).toBe('review');
  });

  it('неизвестное событие не двигает состояние', () => {
    const state = at('coding');
    expect(nextState(flow, state, 'nonsense')).toBe(state);
  });

  it('неизвестный этап в состоянии не двигает состояние', () => {
    const state = at('ghost');
    expect(nextState(flow, state, 'start')).toBe(state);
  });

  it('вход не мутируется', () => {
    const state = Object.freeze({ stage: 'todo', history: Object.freeze([]) });
    const next = nextState(flow, state, 'start');
    expect(next).not.toBe(state);
    expect(state).toEqual({ stage: 'todo', history: [] });
  });

  it('провал проверок (fail) при onFail=block оставляет этап и метит blocked', () => {
    const next = nextState(flow, at('coding'), 'fail');
    expect(next.stage).toBe('coding');
    expect(next.blocked).toBe(true);
  });

  it('провал проверок при onFail=back возвращает на предыдущий этап из history', () => {
    expect(nextState(flow, at('review', ['todo', 'coding']), 'fail'))
      .toEqual({ stage: 'coding', history: ['todo'], blocked: false });
  });

  it('провал при onFail=back без history возвращает на стартовый этап', () => {
    expect(nextState(flow, at('review'), 'fail').stage).toBe('todo');
  });

  it('после перехода blocked снимается', () => {
    const blocked = nextState(flow, at('coding'), 'fail');
    expect(nextState(flow, blocked, 'submit').blocked).toBe(false);
  });
});

describe('needsOwner: attention этапа', () => {
  const flow = preset('full');

  it('owner на рабочих этапах, auto на краях', () => {
    for (const s of ['coding', 'review', 'testing', 'release']) expect(needsOwner(flow, at(s))).toBe(true);
    for (const s of ['todo', 'done']) expect(needsOwner(flow, at(s))).toBe(false);
  });

  it('неизвестный этап требует владельца', () => {
    expect(needsOwner(flow, at('ghost'))).toBe(true);
  });
});

describe('пресеты', () => {
  const CHAINS = {
    lite: ['todo', 'coding', 'release', 'done'],
    standard: ['todo', 'coding', 'review', 'release', 'done'],
    full: ['todo', 'coding', 'review', 'testing', 'release', 'done'],
  };

  it.each(PRESET_NAMES)('%s проходит свою цепочку по переходам по умолчанию', (name) => {
    const flow = preset(name);
    const seen = [flow.start];
    let state = at(flow.start);
    for (let i = 0; i < 20 && !flow.stages[state.stage].final; i++) {
      state = nextState(flow, state);
      seen.push(state.stage);
    }
    expect(seen).toEqual(CHAINS[name]);
  });

  it.each(PRESET_NAMES)('%s валиден', (name) => {
    expect(validateFlow(preset(name))).toEqual({ ok: true, errors: [] });
  });

  it('extends мержит этапы: наследованные, переопределённые, новые', () => {
    const lite = preset('lite');
    const standard = preset('standard');
    const full = preset('full');
    expect(standard.start).toBe(lite.start);
    expect(standard.stages.todo).toEqual(lite.stages.todo);
    expect(standard.stages.review.id).toBe('review');
    // transitions заменены целиком, остальные поля coding - от родителя
    expect(standard.stages.coding.transitions).toEqual({ submit: 'review', default: 'review' });
    expect(standard.stages.coding.column).toBe(lite.stages.coding.column);
    expect(lite.stages.release.checks).toEqual(['review-approve', 'ci-green']);
    expect(standard.stages.release.checks).toEqual(['ci-green']);
    expect(full.stages.review.transitions).toEqual({ approve: 'testing', default: 'testing' });
    expect(full.stages.release).toEqual(standard.stages.release);
  });

  it('неизвестный пресет - ошибка со списком доступных', () => {
    expect(() => preset('nope')).toThrow(/неизвестный пресет «nope»/);
  });

  it('пресет возвращается копией: правка результата не портит следующий вызов', () => {
    preset('lite').stages.todo.transitions.start = 'done';
    expect(preset('lite').stages.todo.transitions.start).toBe('coding');
  });
});

describe('validateFlow: плохие схемы', () => {
  const done = stage('done');
  const linear = () => flowOf({
    a: stage('a', { final: false, transitions: { default: 'b' } }),
    b: stage('b', { final: false, transitions: { default: 'done' } }),
    done,
  }, 'a');

  it('правильная схема - ok', () => {
    expect(validateFlow(linear())).toEqual({ ok: true, errors: [] });
  });

  it('не объект', () => {
    expect(validateFlow(null)).toEqual({ ok: false, errors: ['flow: нужен объект { id, start, stages }'] });
  });

  it('неизвестный этап в transition', () => {
    const flow = flowOf({ a: stage('a', { transitions: { default: 'ghost' } }) });
    expect(errorsOf(flow)).toMatch(/этап «a» → «default»: неизвестный этап «ghost»/);
  });

  it('пустой целевой этап', () => {
    const flow = flowOf({ a: stage('a', { transitions: { default: '' } }) });
    expect(errorsOf(flow)).toMatch(/этап «a» → «default»: пустой целевой этап/);
  });

  it('цикл без выхода', () => {
    const flow = flowOf({
      a: stage('a', { final: false, transitions: { default: 'b' } }),
      b: stage('b', { final: false, transitions: { default: 'a' } }),
      done,
    });
    expect(errorsOf(flow)).toMatch(/цикл без выхода: a → b → a/);
  });

  it('цикл с выходом к финальному этапу - не ошибка', () => {
    const flow = flowOf({
      a: stage('a', { final: false, transitions: { default: 'b', stop: 'done' } }),
      b: stage('b', { final: false, transitions: { default: 'a' } }),
      done,
    });
    expect(validateFlow(flow)).toEqual({ ok: true, errors: [] });
  });

  it('этап без перехода по умолчанию', () => {
    const flow = flowOf({ a: stage('a', { final: false, transitions: { next: 'done' } }), done });
    expect(errorsOf(flow)).toMatch(/этап «a»: нет перехода по умолчанию/);
  });

  it('пустой id этапа', () => {
    expect(errorsOf(flowOf({ a: stage('') }))).toMatch(/этап «a»: пустой id/);
  });

  it('id не совпадает с ключом', () => {
    expect(errorsOf(flowOf({ a: stage('b') }))).toMatch(/этап «a»: id «b» не совпадает с ключом/);
  });

  it('плохие attention, onFail и checks', () => {
    const flow = flowOf({ a: stage('a', { attention: 'robot', onFail: 'retry', checks: [''] }) });
    const text = errorsOf(flow);
    expect(text).toMatch(/attention «robot» - нужен owner \| auto/);
    expect(text).toMatch(/onFail «retry» - нужен back \| block/);
    expect(text).toMatch(/checks\[0\] - пустой id проверки/);
  });

  it('start не найден', () => {
    expect(errorsOf(flowOf({ a: stage('a') }, 'ghost'))).toMatch(/start: этап «ghost» не найден/);
  });
});
