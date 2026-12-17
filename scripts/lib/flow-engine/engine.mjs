/**
 * k4682: ядро движка флоу - этапы как данные, переходы по таблице, без if на каждый тип.
 *
 * Форма данных (контракт будущего плагина; отдельного types.mjs нет - файл вне среза):
 *
 *   Stage {
 *     id: string,                        // непустой, совпадает с ключом в flow.stages
 *     column: string,                    // колонка доски, в которой живёт этап
 *     attention: 'owner' | 'auto',        // кто действует на этапе: человек или машина
 *     checks: string[],                  // id проверок этапа; сами проверки - вне движка
 *     onFail: 'back' | 'block',           // провал проверок: шаг назад или стоим на месте
 *     transitions: { [event]: stageId },  // событие -> следующий этап; 'default' - без события
 *     final?: true,                      // финальный этап: переход по умолчанию не нужен
 *   }
 *   Flow  { id: string, start: stageId, stages: { [stageId]: Stage } }
 *   State { stage: stageId, history: stageId[], blocked: boolean }
 *
 * Правила перехода (nextState - чистая функция по таблице):
 *  - явное событие ищется в transitions этапа;
 *  - без события (event не передан) действует переход по умолчанию 'default';
 *  - неизвестное событие состояние НЕ двигает: опечатка в имени не ведёт флоу дальше;
 *  - событие 'fail' - провал проверок: разбирается по onFail этапа ('back' - на
 *    предыдущий этап из history или на start, 'block' - остаёмся с пометкой blocked).
 */

export const ATTENTIONS = Object.freeze(['owner', 'auto']);
export const ON_FAILS = Object.freeze(['back', 'block']);
export const DEFAULT_EVENT = 'default';
export const FAIL_EVENT = 'fail';

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Этап текущего состояния: нет этапа - нет и перехода. */
function stageOf(flow, state) {
  const stages = isObject(flow?.stages) ? flow.stages : {};
  const id = state?.stage;
  return typeof id === 'string' && isObject(stages[id]) ? stages[id] : null;
}

/** Состояние на этапе target: текущий этап уходит в history, blocked снимается. */
function enter(state, target) {
  const history = Array.isArray(state?.history) ? state.history : [];
  return { ...state, stage: target, history: [...history, state.stage], blocked: false };
}

/** Провал проверок по onFail: 'back' - на предыдущий этап (или start), 'block' - стоим. */
function failed(flow, state, stage) {
  if (stage.onFail !== 'back') return { ...state, blocked: true };
  const history = Array.isArray(state?.history) ? [...state.history] : [];
  const target = history.pop() ?? flow?.start;
  if (!isObject(flow?.stages?.[target])) return { ...state, blocked: true };
  return { ...state, stage: target, history, blocked: false };
}

/**
 * Следующее состояние по таблице переходов. Чистая: вход не меняется; если двигаться
 * некуда - возвращается тот же объект состояния. Схему не проверяет: это validateFlow
 * до запуска флоу.
 */
export function nextState(flow, state, event) {
  const stage = stageOf(flow, state);
  if (!stage) return state;
  if (event === FAIL_EVENT) return failed(flow, state, stage);
  const transitions = isObject(stage.transitions) ? stage.transitions : {};
  const target = transitions[event == null ? DEFAULT_EVENT : String(event)];
  if (typeof target !== 'string' || !isObject(flow.stages[target])) return state;
  return enter(state, target);
}

/**
 * Нужен ли на этапе владелец (attention = owner). Неизвестный этап - true:
 * незнакомое состояние не должно идти дальше молча, его разбирает человек.
 */
export function needsOwner(flow, state) {
  const stage = stageOf(flow, state);
  return stage ? stage.attention === 'owner' : true;
}
