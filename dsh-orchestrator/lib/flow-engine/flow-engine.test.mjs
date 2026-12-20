// k4682/k4765: движок флоу - переходы по таблице, attention/manualMode, пресеты O.3 и валидация схемы.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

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
    assert.deepEqual(nextState(flow, at('todo'), 'start'), { stage: 'coding' });
    assert.deepEqual(nextState(flow, at('coding'), 'submit'), { stage: 'review' });
  });

  it('без события действует переход по умолчанию', () => {
    assert.equal(nextState(flow, at('coding')).stage, 'review');
  });

  it('неизвестное событие не двигает состояние', () => {
    const state = at('coding');
    assert.equal(nextState(flow, state, 'nonsense'), state);
  });

  it('неизвестный этап в состоянии не двигает состояние', () => {
    const state = at('ghost');
    assert.equal(nextState(flow, state, 'start'), state);
  });

  it('вход не мутируется', () => {
    const state = Object.freeze({ stage: 'todo' });
    const next = nextState(flow, state, 'start');
    assert.notStrictEqual(next, state);
    assert.deepEqual(state, { stage: 'todo' });
  });

  it('провал проверок при onFail=block оставляет этап', () => {
    assert.deepEqual(nextState(flow, at('coding'), 'fail'), { stage: 'coding' });
  });

  it('провал проверок при onFail=back идёт по таблице на return, а не по history', () => {
    assert.deepEqual(nextState(flow, at('review'), 'fail'), { stage: 'coding' });
    assert.deepEqual(nextState(preset('full'), at('testing'), 'fail'), { stage: 'coding' });
  });

  it('провал при onFail=back без return возвращает на start', () => {
    const custom = flowOf({
      a: stage('a', { final: false, onFail: 'back', transitions: { default: 'b' } }),
      b: stage('b', { onFail: 'back', final: false }),
    }, 'a');
    assert.equal(nextState(custom, at('a'), 'fail').stage, 'a');
    assert.equal(nextState(custom, at('b'), 'fail').stage, 'a');
  });

  it('этап по колонке: реплей manual_move и миграция mid-flow', () => {
    assert.equal(stageByColumn(flow, 'review'), 'review');
    assert.equal(stageByColumn(flow, 'in_progress'), 'coding');
    assert.equal(stageByColumn(flow, 'ghost'), null);
    assert.equal(stageByColumn(flow, ''), null);
  });
});

describe('needsOwner: attention этапа', () => {
  it('базовые пресеты без owner: все этапы auto (O.3)', () => {
    for (const name of PRESET_NAMES) {
      const flow = preset(name);
      for (const id of Object.keys(flow.stages)) assert.equal(needsOwner(flow, at(id)), false);
    }
  });

  it('manualMode делает owner рабочие этапы, todo/done остаются auto', () => {
    const flow = applyManualMode(preset('full'), true);
    for (const s of ['coding', 'review', 'testing', 'pre_release']) assert.equal(needsOwner(flow, at(s)), true);
    for (const s of ['todo', 'done']) assert.equal(needsOwner(flow, at(s)), false);
    assert.equal(needsOwner(applyManualMode(preset('full'), false), at('coding')), false);
  });

  it('неизвестный этап требует владельца', () => {
    assert.equal(needsOwner(preset('full'), at('ghost')), true);
  });
});

describe('пресеты O.3', () => {
  const CHAINS = {
    lite: ['todo', 'coding', 'done'],
    quick: ['todo', 'coding', 'done'],
    standard: ['todo', 'coding', 'review', 'done'],
    full: ['todo', 'coding', 'review', 'testing', 'done'],
  };
  const COLUMNS_OF = {
    todo: 'todo', coding: 'in_progress', review: 'review', testing: 'testing', done: 'done',
  };

  for (const name of PRESET_NAMES) {
    it(name + ' проходит свою цепочку по переходам по умолчанию', () => {
      const flow = preset(name);
      const seen = [flow.start];
      let state = at(flow.start);
      for (let i = 0; i < 20 && !flow.stages[state.stage].final; i++) {
        state = nextState(flow, state);
        seen.push(state.stage);
      }
      assert.deepEqual(seen, CHAINS[name]);
    });
  }

  for (const name of PRESET_NAMES) {
    it(name + ' раскладывает этапы по семантическим колонкам', () => {
      for (const [id, column] of Object.entries(COLUMNS_OF)) {
        const flow = preset(name);
        if (!flow.stages[id]) continue;
        assert.equal(flow.stages[id].column, column);
      }
    });
  }

  it('k5907: pre_release не входит в базовый флоу - релиз идёт отдельным процессом', () => {
    for (const name of PRESET_NAMES) {
      assert.equal(preset(name).stages.release, undefined);
      assert.equal(preset(name).stages.pre_release, undefined);
    }
  });

  it('testing только в full и в своей колонке', () => {
    assert.equal(preset('standard').stages.testing, undefined);
    assert.equal(preset('full').stages.testing.column, 'testing');
  });

  it('возврат тестера идёт в coding, а не в review', () => {
    const flow = preset('full');
    assert.equal(nextState(flow, at('testing'), 'return').stage, 'coding');
    assert.equal(nextState(flow, at('review'), 'return').stage, 'coding');
    assert.equal(nextState(flow, at('coding'), 'return').stage, 'coding');
  });

  it('k5907: фактические переходы start / accept / return ведут к Done', () => {
    const flow = preset('standard');
    assert.equal(nextState(flow, at('todo'), 'start').stage, 'coding');
    assert.equal(nextState(flow, at('coding'), 'accept').stage, 'review');
    assert.equal(nextState(flow, at('review'), 'accept').stage, 'done');
    assert.equal(nextState(flow, at('review'), 'approve').stage, 'done');
    assert.equal(nextState(flow, at('review'), 'return').stage, 'coding');
    for (const name of PRESET_NAMES) {
      const current = preset(name);
      for (const id of Object.keys(current.stages)) {
        assert.deepEqual(current.stages[id].checks, [], name + '.' + id + ': checks базового пресета пусты');
      }
    }
  });

  for (const name of PRESET_NAMES) {
    it(name + ' валиден по схеме и колонкам', () => {
      assert.deepEqual(validateFlow(preset(name), COLUMNS), { ok: true, errors: [] });
    });
  }

  it('extends мержит этапы: наследованные, переопределённые, новые', () => {
    const lite = preset('lite');
    const standard = preset('standard');
    const full = preset('full');
    assert.equal(standard.start, lite.start);
    assert.deepEqual(standard.stages.todo, lite.stages.todo);
    assert.equal(standard.stages.review.id, 'review');
    // transitions заменены целиком, остальные поля coding - от родителя
    assert.deepEqual(standard.stages.coding.transitions, {
      submit: 'review', accept: 'review', return: 'coding', block: 'coding', default: 'review',
    });
    assert.equal(standard.stages.coding.column, lite.stages.coding.column);
    assert.deepEqual(full.stages.review.transitions, {
      approve: 'testing', accept: 'testing', return: 'coding', block: 'review', default: 'testing',
    });
    assert.equal(full.stages.testing.column, 'testing');
    assert.equal(standard.stages.pre_release, undefined);
  });

  it('неизвестный пресет - ошибка со списком доступных', () => {
    assert.throws(() => preset('nope'), /неизвестный пресет «nope»/);
  });

  it('пресет возвращается копией: правка результата не портит следующий вызов', () => {
    preset('lite').stages.todo.transitions.start = 'done';
    assert.equal(preset('lite').stages.todo.transitions.start, 'coding');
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
    assert.deepEqual(validateFlow(linear()), { ok: true, errors: [] });
  });

  it('не объект', () => {
    assert.deepEqual(validateFlow(null), { ok: false, errors: ['flow: нужен объект { id, start, stages }'] });
  });

  it('неизвестный этап в transition', () => {
    const flow = flowOf({ a: stage('a', { final: false, transitions: { default: 'ghost' } }) });
    assert.match(errorsOf(flow), /этап «a» → «default»: неизвестный этап «ghost»/);
  });

  it('пустой целевой этап', () => {
    const flow = flowOf({ a: stage('a', { final: false, transitions: { default: '' } }) });
    assert.match(errorsOf(flow), /этап «a» → «default»: пустой целевой этап/);
  });

  it('цикл без выхода', () => {
    const flow = flowOf({
      a: stage('a', { final: false, transitions: { default: 'b' } }),
      b: stage('b', { final: false, transitions: { default: 'a' } }),
      done,
    });
    assert.match(errorsOf(flow), /цикл без выхода: a → b → a/);
  });

  it('цикл с выходом к финальному этапу - не ошибка', () => {
    const flow = flowOf({
      a: stage('a', { final: false, transitions: { default: 'b', stop: 'done' } }),
      b: stage('b', { final: false, transitions: { default: 'a' } }),
      done,
    });
    assert.deepEqual(validateFlow(flow), { ok: true, errors: [] });
  });

  it('этап без перехода по умолчанию', () => {
    const flow = flowOf({ a: stage('a', { final: false, transitions: { next: 'done' } }), done });
    assert.match(errorsOf(flow), /этап «a»: нет перехода по умолчанию/);
  });

  it('финальный этап может быть без transitions вовсе', () => {
    assert.deepEqual(validateFlow(flowOf({ done: stage('done', { transitions: undefined }) })), { ok: true, errors: [] });
  });

  it('финальный этап не может иметь transitions', () => {
    const flow = flowOf({ a: stage('a', { transitions: { default: 'a' } }) });
    assert.match(errorsOf(flow), /этап «a»: финальный этап не может иметь transitions/);
  });

  it('недостижимый этап', () => {
    const flow = flowOf({ a: stage('a'), b: stage('b') }, 'a');
    assert.match(errorsOf(flow), /этап «b»: недостижим от start «a»/);
  });

  it('пустой id этапа', () => {
    assert.match(errorsOf(flowOf({ a: stage('') })), /этап «a»: пустой id/);
  });

  it('id не совпадает с ключом', () => {
    assert.match(errorsOf(flowOf({ a: stage('b') })), /этап «a»: id «b» не совпадает с ключом/);
  });

  it('плохие attention, onFail и checks', () => {
    const flow = flowOf({ a: stage('a', { attention: 'robot', onFail: 'retry', checks: [''] }) });
    const text = errorsOf(flow);
    assert.match(text, /attention «robot» - нужен owner \| auto/);
    assert.match(text, /onFail «retry» - нужен back \| block/);
    assert.match(text, /checks\[0\] - пустой id проверки/);
  });

  it('check не из каталога §8.4', () => {
    assert.match(errorsOf(flowOf({ a: stage('a', { checks: ['teleport'] }) })), /checks\[0\] «teleport» - нет в каталоге/);
  });

  it('колонка проверяется по таблице columns, когда она передана', () => {
    assert.equal(errorsOf(flowOf({ a: stage('a', { column: 'ghost' }) })), '');
    assert.match(validateFlow(flowOf({ a: stage('a', { column: 'ghost' }) }), COLUMNS).errors.join(' | '),
      /колонка «ghost» не найдена в таблице columns/);
  });

  it('start не найден', () => {
    assert.match(errorsOf(flowOf({ a: stage('a') }, 'ghost')), /start: этап «ghost» не найден/);
  });
});
