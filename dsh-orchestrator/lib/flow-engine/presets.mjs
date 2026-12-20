/**
 * k4682/k4765/k5907: пресеты флоу по O.3 - lite / standard / full, с наследованием через extends.
 *
 * Пресет - обычный flow { id, start, stages } (см. engine.mjs). Пресет может
 * наследовать другой: этапы родителя наследуются, одноимённые - переопределяются,
 * новые - добавляются. Мерж на уровне этапа: указанные поля заменяют родительские
 * (transitions заменяется целиком - половинчатая таблица переходов опаснее
 * отсутствующей), остальные остаются от родителя.
 *
 * k5907/k6000: пресеты совпадают с фактическим циклом карточки на доске:
 *   lite     todo → coding(in_progress) → done
 *   quick    lite для мелкого бага: без review/testing, отдельное имя режима в событиях
 *   standard lite + review:             coding → review → done
 *   full     standard + testing:        review → testing → done
 * Этапы plan/approve/pre_release из старой спеки убраны из базовых пресетов: в живом
 * цикле их нет (релиз - отдельный процесс), а проверки этапов пусты - переходы идут по
 * фактам start / accept / return, без обязательных ручных артефактов вроде
 * ready_for_accept. Каталог checks (evaluateChecks) остаётся для кастомных схем.
 *
 * Колонки этапов - семантические id доски (§6.2): todo, in_progress, review,
 * testing, done. attention в базовых пресетах всегда 'auto': ручной режим (§8.3) -
 * чистая трансформация applyManualMode, а не вторая таблица.
 *
 * События флоу (O.3): start, submit, accept, approve, pass, complete, return, block.
 * block - не переход этапа: слой события (flow_event/applyEvent) ставит status=blocked
 * с причиной, ключ в transitions документационный (k5991).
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
        column: 'in_progress', attention: 'auto', checks: [], onFail: 'block',
        transitions: { submit: 'done', accept: 'done', complete: 'done', return: 'coding', block: 'coding', default: 'done' },
      },
      done: {
        column: 'done', attention: 'auto', checks: [], onFail: 'block', final: true,
        transitions: {},
      },
    },
  },
  // k6000: quick - короткий путь мелкого бага (RED→GREEN). Этапы те же, что у lite:
  // без ревью и тестирования; отдельное имя делает режим различимым в событиях и типах.
  quick: {
    extends: 'lite',
  },
  standard: {
    extends: 'lite',
    stages: {
      // только переходы: остальные поля coding наследуются от lite (мерж, не с нуля)
      coding: { transitions: { submit: 'review', accept: 'review', return: 'coding', block: 'coding', default: 'review' } },
      review: {
        column: 'review', attention: 'auto', checks: [], onFail: 'back',
        transitions: { approve: 'done', accept: 'done', complete: 'done', return: 'coding', block: 'review', default: 'done' },
      },
    },
  },
  full: {
    extends: 'standard',
    stages: {
      review: { transitions: { approve: 'testing', accept: 'testing', return: 'coding', block: 'review', default: 'testing' } },
      testing: {
        column: 'testing', attention: 'auto', checks: [], onFail: 'back',
        transitions: { pass: 'done', accept: 'done', complete: 'done', return: 'coding', block: 'testing', default: 'done' },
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
