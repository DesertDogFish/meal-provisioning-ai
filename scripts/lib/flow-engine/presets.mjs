/**
 * k4682: пресеты флоу - lite / standard / full, с наследованием через extends.
 *
 * Пресет - обычный flow { id, start, stages } (см. engine.mjs). Пресет может
 * наследовать другой: этапы родителя наследуются, одноимённые - переопределяются,
 * новые - добавляются. Мерж на уровне этапа: указанные поля заменяют родительские
 * (transitions заменяется целиком - половинчатая таблица переходов опаснее
 * отсутствующей), остальные остаются от родителя.
 *
 *   lite     todo → coding(owner) → release(owner) → done
 *   standard lite + review(owner):      coding → review → release
 *   full     standard + testing(owner):  review → testing → release
 */

const PRESET_DEFS = Object.freeze({
  lite: {
    start: 'todo',
    stages: {
      todo: {
        id: 'todo', column: 'c1', attention: 'auto', checks: [], onFail: 'block',
        transitions: { start: 'coding', default: 'coding' },
      },
      coding: {
        id: 'coding', column: 'c2', attention: 'owner', checks: ['report-numbers'], onFail: 'block',
        transitions: { submit: 'release', default: 'release' },
      },
      release: {
        id: 'release', column: 'c3', attention: 'owner', checks: ['review-approve', 'ci-green'], onFail: 'back',
        transitions: { done: 'done', default: 'done' },
      },
      done: {
        id: 'done', column: 'c4', attention: 'auto', checks: [], onFail: 'block', final: true,
        transitions: {},
      },
    },
  },
  standard: {
    extends: 'lite',
    stages: {
      // только переходы: остальные поля coding наследуются от lite (мерж, не с нуля)
      coding: { transitions: { submit: 'review', default: 'review' } },
      review: {
        id: 'review', column: 'c3', attention: 'owner', checks: ['review-approve'], onFail: 'back',
        transitions: { approve: 'release', default: 'release' },
      },
      // approve теперь проверяет review, у release остаётся только CI
      release: { checks: ['ci-green'] },
    },
  },
  full: {
    extends: 'standard',
    stages: {
      review: { transitions: { approve: 'testing', default: 'testing' } },
      testing: {
        id: 'testing', column: 'c2', attention: 'owner', checks: ['tests-pass'], onFail: 'back',
        transitions: { pass: 'release', default: 'release' },
      },
    },
  },
});

export const PRESET_NAMES = Object.freeze(Object.keys(PRESET_DEFS));

/** Разрешение наследования: этапы родителя + переопределения пресета. */
function resolve(name, chain) {
  if (!Object.hasOwn(PRESET_DEFS, name)) {
    throw new Error(`неизвестный пресет «${name}» (есть: ${PRESET_NAMES.join(', ')})`);
  }
  if (chain.includes(name)) throw new Error(`цикл extends: ${[...chain, name].join(' → ')}`);
  const def = PRESET_DEFS[name];
  const parent = def.extends ? resolve(def.extends, [...chain, name]) : null;
  const stages = { ...(parent?.stages ?? {}) };
  for (const [id, stage] of Object.entries(def.stages ?? {})) {
    stages[id] = { ...(stages[id] ?? {}), ...stage };
  }
  // Копия: правка результата не должна портить определения следующих вызовов.
  return structuredClone({ id: name, start: def.start ?? parent?.start, stages });
}

/** Разрешённый пресет по имени; наследование и мерж этапов уже применены. */
export function preset(name) {
  return resolve(name, []);
}
