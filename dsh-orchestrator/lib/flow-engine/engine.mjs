/**
 * k4682/k4765: ядро движка флоу - этапы как данные, переходы по таблице, без if на каждый тип.
 *
 * Форма данных (контракт плагина):
 *
 *   Stage {
 *     id: string,                        // непустой, совпадает с ключом в flow.stages
 *     column: string,                    // семантическая колонка доски (§6.2)
 *     attention: 'owner' | 'auto',        // кто действует на этапе: человек или машина
 *     checks: string[],                  // id проверок этапа; сами проверки - вне движка
 *     onFail: 'back' | 'block',           // провал проверок: назад по таблице или blocked
 *     transitions: { [event]: stageId },  // событие -> следующий этап; 'default' - без события
 *     final?: true,                      // финальный этап: переход по умолчанию не нужен
 *   }
 *   Flow  { id: string, start: stageId, stages: { [stageId]: Stage } }
 *   State { stage: stageId }
 *
 * Правила перехода (nextState - чистая функция по таблице):
 *  - явное событие ищется в transitions этапа;
 *  - без события (event не передан) действует переход по умолчанию 'default';
 *  - неизвестное событие состояние НЕ двигает: опечатка в имени не ведёт флоу дальше;
 *  - событие 'fail' (провал проверок) разбирается по onFail этапа: 'back' - по
 *    таблице на transitions.return (или start), 'block' - состояние не меняется,
 *    status=blocked пишет слой события, а не движок;
 *  - ручной перенос (manual_move) - не событие движка: его реплей ведёт runner.
 */

export const ATTENTIONS = Object.freeze(['owner', 'auto']);
export const ON_FAILS = Object.freeze(['back', 'block']);
export const DEFAULT_EVENT = 'default';
export const FAIL_EVENT = 'fail';
export const RETURN_EVENT = 'return';

/** Каталог проверок этапа (§8.4/O.4): движок их не исполняет, но схема их знает. */
export const CHECK_IDS = Object.freeze([
  'report-numbers', 'review-approve', 'tests-pass', 'ci-green-dev', 'ci-green-pr',
  'guard-clean', 'release-checks', 'pr-merged',
]);

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Этап текущего состояния: нет этапа - нет и перехода. */
function stageOf(flow, state) {
  const stages = isObject(flow?.stages) ? flow.stages : {};
  const id = state?.stage;
  return typeof id === 'string' && isObject(stages[id]) ? stages[id] : null;
}

/** Состояние на этапе target: неизвестный этап - не двигаемся. */
function enter(flow, state, target) {
  if (typeof target !== 'string' || !isObject(flow?.stages?.[target])) return state;
  return { ...state, stage: target };
}

/**
 * Следующее состояние по таблице переходов. Чистая: вход не меняется; если двигаться
 * некуда - возвращается тот же объект состояния. Схему не проверяет: это validateFlow
 * до запуска флоу.
 */
export function nextState(flow, state, event) {
  const stage = stageOf(flow, state);
  if (!stage) return state;
  const transitions = isObject(stage.transitions) ? stage.transitions : {};
  if (event === FAIL_EVENT) {
    if (stage.onFail !== 'back') return state;
    return enter(flow, state, transitions[RETURN_EVENT] ?? flow?.start);
  }
  const target = transitions[event == null ? DEFAULT_EVENT : String(event)];
  return enter(flow, state, target);
}

/**
 * Нужен ли на этапе владелец (attention = owner). Неизвестный этап - true:
 * незнакомое состояние не должно идти дальше молча, его разбирает человек.
 */
export function needsOwner(flow, state) {
  const stage = stageOf(flow, state);
  return stage ? stage.attention === 'owner' : true;
}

/**
 * Этап, который живёт в колонке (для реплея manual_move и миграции mid-flow, O.7).
 * Если в колонке несколько этапов - первый по порядку определения.
 */
export function stageByColumn(flow, column) {
  if (typeof column !== 'string' || !column) return null;
  for (const [id, stage] of Object.entries(flow?.stages ?? {})) {
    if (isObject(stage) && stage.column === column) return id;
  }
  return null;
}
