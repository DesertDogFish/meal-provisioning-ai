/**
 * k4682/k4765: пресеты флоу по O.3 - lite / standard / full, с наследованием через extends.
 *
 * Пресет - обычный flow { id, start, stages } (см. engine.mjs). Пресет может
 * наследовать другой: этапы родителя наследуются, одноимённые - переопределяются,
 * новые - добавляются. Мерж на уровне этапа: указанные поля заменяют родительские
 * (transitions заменяется целиком - половинчатая таблица переходов опаснее
 * отсутствующей), остальные остаются от родителя.
 *
 * Колонки этапов - семантические id доски (§6.2): todo, in_progress, review,
 * testing, pre_release, done. attention в базовых пресетах всегда 'auto':
 * ручной режим (§8.3) - чистая трансформация applyManualMode, а не вторая таблица.
 *
 *   lite     todo → coding → pre_release → done
 *   standard lite + review:            coding → review → pre_release
 *   full     standard + testing:       review → testing → pre_release
 *
 * События флоу (O.3): start, submit, approve, pass, complete, return, block.
 * block - не переход этапа: его разбирает runner (status=blocked), ключ в
 * transitions документационный.
 *
 * O.3 для standard пишет «pre_release.checks: [ci-green-dev] // без изменений».
 * Здесь пресет наследует четыре проверки lite: пометка «без изменений» и §O.4
 * требуют release-checks/ci-green-pr/pr-merged на всех уровнях, буквальный
 * список из одной проверки ослабил бы standard против lite.
 */

const PRESET_DEFS = Object.freeze({
  lite: {
    start: 'todo',
    stages: {
      todo: {
        column: 'todo', attention: 'auto', checks: [], onFail: 'block',
        transitions: { start: 'coding', default: 'coding' },
      },
      coding: {
        column: 'in_progress', attention: 'auto', checks: ['report-numbers'], onFail: 'block',
        transitions: { submit: 'pre_release', accept: 'pre_release', return: 'coding', block: 'coding', default: 'pre_release' },
      },
      pre_release: {
        column: 'pre_release', attention: 'auto', checks: ['release-checks', 'ci-green-dev', 'ci-green-pr', 'pr-merged'], onFail: 'back',
        transitions: { complete: 'done', accept: 'done', return: 'coding', default: 'done' },
      },
      done: {
        column: 'done', attention: 'auto', checks: [], onFail: 'block', final: true,
        transitions: {},
      },
    },
  },
  standard: {
    extends: 'lite',
    stages: {
      // только переходы: остальные поля coding наследуются от lite (мерж, не с нуля)
      coding: { transitions: { submit: 'review', accept: 'review', return: 'coding', block: 'coding', default: 'review' } },
      review: {
        column: 'review', attention: 'auto', checks: ['review-approve'], onFail: 'back',
        transitions: { approve: 'pre_release', accept: 'pre_release', return: 'coding', default: 'pre_release' },
      },
    },
  },
  full: {
    extends: 'standard',
    stages: {
      review: { transitions: { approve: 'testing', accept: 'testing', return: 'coding', default: 'testing' } },
      testing: {
        column: 'testing', attention: 'auto', checks: ['tests-pass'], onFail: 'back',
        transitions: { pass: 'pre_release', accept: 'pre_release', return: 'coding', default: 'pre_release' },
      },
    },
  },
});

export const PRESET_NAMES = Object.freeze(Object.keys(PRESET_DEFS));

/** Этапы, которые ручной режим переводит на owner; todo/done остаются auto (§8.3). */
export const OWNER_STAGES = Object.freeze(['coding', 'review', 'testing', 'pre_release']);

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
  // id этапа - его ключ: в определениях он не дублируется, но контракт Stage его требует.
  for (const [id, stage] of Object.entries(stages)) stages[id] = { ...stage, id };
  // Копия: правка результата не должна портить определения следующих вызовов.
  return structuredClone({ id: name, start: def.start ?? parent?.start, stages });
}

/** Разрешённый пресет по имени; наследование и мерж этапов уже применены. */
export function preset(name) {
  return resolve(name, []);
}

/**
 * Ручной режим (§8.3, O.3): coding/review/testing/pre_release получают
 * attention 'owner', todo/done остаются 'auto'. Чистая: вход не меняется.
 */
export function applyManualMode(flow, manualMode) {
  if (!manualMode) return flow;
  const stages = {};
  for (const [id, stage] of Object.entries(flow?.stages ?? {})) {
    stages[id] = OWNER_STAGES.includes(id) ? { ...stage, attention: 'owner' } : stage;
  }
  return { ...flow, stages };
}
