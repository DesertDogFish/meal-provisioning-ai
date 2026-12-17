// k4682/k4765: движок флоу - переходы по таблице, attention/manualMode, пресеты O.3 и валидация схемы.
import { describe, expect, it } from 'vitest';

import { needsOwner, nextState, stageByColumn } from './engine.mjs';
import { PRESET_NAMES, applyManualMode, preset } from './presets.mjs';
import { validateFlow } from './validate.mjs';

const at = (stage) => ({ stage });
const COLUMNS = ['todo', 'in_progress', 'review', 'testing', 'pre_release', 'done'];

// Этап для фикстур валидатора: по умолчанию терминальный, переходы задаются явно.
const stage = (id, extra = {}) => ({
  id, column: 'in_progress', attention: 'auto', checks: [], onFail: 'block', transitions: {}, final: true, ...extra,
});
const flowOf = (stages, start = Object.keys(stages)[0]) => ({ id: 'test', start, stages });
const errorsOf = (flow) => validateFlow(flow).errors.join(' | ');

describe('nextState: переходы по таблице', () => {
  const flow = preset('standard'); // todo → coding → review → pre_release → done

  it('явное событие двигает на этап из transitions', () => {
    expect(nextState(flow, at('todo'), 'start')).toEqual({ stage: 'coding' });
    expect(nextState(flow, at('coding'), 'submit')).toEqual({ stage: 'review' });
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
    const state = Object.freeze({ stage: 'todo' });
    const next = nextState(flow, state, 'start');
    expect(next).not.toBe(state);
    expect(state).toEqual({ stage: 'todo' });
  });

  it('провал проверок при onFail=block оставляет этап', () => {
    expect(nextState(flow, at('coding'), 'fail')).toEqual({ stage: 'coding' });
  });

  it('провал проверок при onFail=back идёт по таблице на return, а не по history', () => {
    expect(nextState(flow, at('review'), 'fail')).toEqual({ stage: 'coding' });
    expect(nextState(preset('full'), at('testing'), 'fail')).toEqual({ stage: 'coding' });
  });

  it('провал при onFail=back без return возвращает на start', () => {
    const custom = flowOf({
      a: stage('a', { final: false, onFail: 'back', transitions: { default: 'b' } }),
      b: stage('b', { onFail: 'back', final: false }),
    }, 'a');
    expect(nextState(custom, at('a'), 'fail').stage).toBe('a');
    expect(nextState(custom, at('b'), 'fail').stage).toBe('a');
  });

  it('этап по колонке: реплей manual_move и миграция mid-flow', () => {
    expect(stageByColumn(flow, 'review')).toBe('review');
    expect(stageByColumn(flow, 'in_progress')).toBe('coding');
    expect(stageByColumn(flow, 'ghost')).toBeNull();
    expect(stageByColumn(flow, '')).toBeNull();
  });
});

describe('needsOwner: attention этапа', () => {
  it('базовые пресеты без owner: все этапы auto (O.3)', () => {
    for (const name of PRESET_NAMES) {
      const flow = preset(name);
      for (const id of Object.keys(flow.stages)) expect(needsOwner(flow, at(id))).toBe(false);
    }
  });

  it('manualMode делает owner рабочие этапы, todo/done остаются auto', () => {
    const flow = applyManualMode(preset('full'), true);
    for (const s of ['coding', 'review', 'testing', 'pre_release']) expect(needsOwner(flow, at(s))).toBe(true);
    for (const s of ['todo', 'done']) expect(needsOwner(flow, at(s))).toBe(false);
    expect(needsOwner(applyManualMode(preset('full'), false), at('coding'))).toBe(false);
  });

  it('неизвестный этап требует владельца', () => {
    expect(needsOwner(preset('full'), at('ghost'))).toBe(true);
  });
});

describe('пресеты O.3', () => {
  const CHAINS = {
    lite: ['todo', 'coding', 'pre_release', 'done'],
    standard: ['todo', 'coding', 'review', 'pre_release', 'done'],
    full: ['todo', 'coding', 'review', 'testing', 'pre_release', 'done'],
  };
  const COLUMNS_OF = {
    todo: 'todo', coding: 'in_progress', review: 'review', testing: 'testing', pre_release: 'pre_release', done: 'done',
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

  it.each(PRESET_NAMES)('%s раскладывает этапы по семантическим колонкам', (name) => {
    for (const [id, column] of Object.entries(COLUMNS_OF)) {
      const flow = preset(name);
      if (!flow.stages[id]) continue;
      expect(flow.stages[id].column).toBe(column);
    }
  });

  it('release-этап называется pre_release и живёт в pre_release, а не в review', () => {
    const flow = preset('lite');
    expect(flow.stages.release).toBeUndefined();
    expect(flow.stages.pre_release.column).toBe('pre_release');
  });

  it('testing только в full и в своей колонке', () => {
    expect(preset('standard').stages.testing).toBeUndefined();
    expect(preset('full').stages.testing.column).toBe('testing');
  });

  it('возврат тестера идёт в coding, а не в review', () => {
    const flow = preset('full');
    expect(nextState(flow, at('testing'), 'return').stage).toBe('coding');
    expect(nextState(flow, at('review'), 'return').stage).toBe('coding');
    expect(nextState(flow, at('coding'), 'return').stage).toBe('coding');
  });

  it.each(PRESET_NAMES)('%s валиден по схеме и колонкам', (name) => {
    expect(validateFlow(preset(name), COLUMNS)).toEqual({ ok: true, errors: [] });
  });

  it('extends мержит этапы: наследованные, переопределённые, новые', () => {
    const lite = preset('lite');
    const standard = preset('standard');
    const full = preset('full');
    expect(standard.start).toBe(lite.start);
    expect(standard.stages.todo).toEqual(lite.stages.todo);
    expect(standard.stages.review.id).toBe('review');
    // transitions заменены целиком, остальные поля coding - от родителя
    expect(standard.stages.coding.transitions).toEqual({
      submit: 'review', accept: 'review', return: 'coding', block: 'coding', default: 'review',
    });
    expect(standard.stages.coding.column).toBe(lite.stages.coding.column);
    expect(full.stages.review.transitions).toEqual({
      approve: 'testing', accept: 'testing', return: 'coding', default: 'testing',
    });
    expect(full.stages.pre_release).toEqual(standard.stages.pre_release);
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
  const done = stage('done', { column: 'done' });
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
    const flow = flowOf({ a: stage('a', { final: false, transitions: { default: 'ghost' } }) });
    expect(errorsOf(flow)).toMatch(/этап «a» → «default»: неизвестный этап «ghost»/);
  });

  it('пустой целевой этап', () => {
    const flow = flowOf({ a: stage('a', { final: false, transitions: { default: '' } }) });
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

  it('финальный этап может быть без transitions вовсе', () => {
    expect(validateFlow(flowOf({ done: stage('done', { transitions: undefined }) }))).toEqual({ ok: true, errors: [] });
  });

  it('финальный этап не может иметь transitions', () => {
    const flow = flowOf({ a: stage('a', { transitions: { default: 'a' } }) });
    expect(errorsOf(flow)).toMatch(/этап «a»: финальный этап не может иметь transitions/);
  });

  it('недостижимый этап', () => {
    const flow = flowOf({ a: stage('a'), b: stage('b') }, 'a');
    expect(errorsOf(flow)).toMatch(/этап «b»: недостижим от start «a»/);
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

  it('check не из каталога §8.4', () => {
    expect(errorsOf(flowOf({ a: stage('a', { checks: ['teleport'] }) })))
      .toMatch(/checks\[0\] «teleport» - нет в каталоге/);
  });

  it('колонка проверяется по таблице columns, когда она передана', () => {
    expect(errorsOf(flowOf({ a: stage('a', { column: 'ghost' }) }))).toBe('');
    expect(validateFlow(flowOf({ a: stage('a', { column: 'ghost' }) }), COLUMNS).errors.join(' | '))
      .toMatch(/колонка «ghost» не найдена в таблице columns/);
  });

  it('start не найден', () => {
    expect(errorsOf(flowOf({ a: stage('a') }, 'ghost'))).toMatch(/start: этап «ghost» не найден/);
  });
});
