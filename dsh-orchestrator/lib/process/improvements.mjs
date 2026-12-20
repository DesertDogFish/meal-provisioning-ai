// k5894: чистые правила жизненного цикла улучшения (§15.6) - решение по эффекту,
// просрочка, план sweep и проверки guard. Здесь нет store: те же функции гоняют сервис,
// тик и guard, поэтому порог нельзя «случайно» применить по-разному.
//
// Инвариант владельца: ни одно улучшение не висит без пути/эффекта/даты, а мёртвое
// архивируется автоматически. Правило guard красное, если инвариант нарушен в store
// (старые строки, прямая запись, сбой sweep), - сервис обязан это чинить, а не guard.
import { LIVE_IMPROVEMENT_STATUSES, WORKING_IMPROVEMENT_STATUSES } from '../store/improvements.mjs';

/** Лимит инжекта §15.6: не больше 10 живых строк, вытеснение - с записью. */
export const DEFAULT_INJECT_LIMIT = 10;
/** Сколько кандидат может висеть без пути, прежде чем уйдёт в архив. */
export const DEFAULT_OPEN_WINDOW_HOURS = 48;
/** Окно замера эффекта по умолчанию (пре-регистрируется при выборе пути). */
export const DEFAULT_EFFECT_WINDOW_DAYS = 7;
/** Минимум наблюдений на каждой стороне «до/после»: меньше - это ещё не эффект. */
export const DEFAULT_MIN_SAMPLES = 3;
/** Запас после конца окна: сбор наблюдений окна может отставать от часов на минуты. */
export const DEFAULT_GRACE_HOURS = 1;

const HOUR_MS = 3600000;
const toMs = (value) => {
  const ms = Date.parse(String(value ?? ''));
  return Number.isFinite(ms) ? ms : null;
};

/** Живой кандидат: с ним ещё можно что-то сделать (open/active). */
export const isLiveImprovement = (row) => LIVE_IMPROVEMENT_STATUSES.includes(row?.status);

/** Работающие инжекты: бюджет §15.6 считает действующие и подтверждённые. */
export const workingInjections = (rows = []) => rows.filter((row) => row?.path === 'inject'
  && WORKING_IMPROVEMENT_STATUSES.includes(row?.status));

/** Окно замера истекло (с запасом) - пора решать, а не тянуть. */
export function windowElapsed(row, now = Date.now(), graceHours = DEFAULT_GRACE_HOURS) {
  const end = toMs(row?.windowTo);
  return end !== null && Number(now) > end + graceHours * HOUR_MS;
}

/** Возраст кандидата в часах от создания; null - дата не разобрана. */
export function ageHours(row, now = Date.now()) {
  const created = toMs(row?.createdAt);
  return created === null ? null : Math.max(0, (Number(now) - created) / HOUR_MS);
}

/**
 * Решение по эффекту из чисел bootstrap-сравнения «до/после».
 * effect ориентирован на пользу (direction): > 0 - стало лучше.
 *   confirmed - CI не пересекает 0 в нужную сторону;
 *   reverted  - CI целиком отрицательный (хуже) или окно истекло без эффекта;
 *   expired   - окно истекло, а наблюдений/данных не хватило;
 *   extend    - окно ещё идёт, решать рано.
 */
export function effectDecision({
  effect, ci, nA = 0, nB = 0, minSamples = DEFAULT_MIN_SAMPLES, windowOver = false,
} = {}) {
  const pair = Array.isArray(ci) && ci.length === 2 && ci.every((value) => Number.isFinite(value)) ? ci : null;
  if (effect === null || effect === undefined || !Number.isFinite(effect) || !pair) return windowOver ? 'expired' : 'extend';
  if (Number(nA) < minSamples || Number(nB) < minSamples) return windowOver ? 'expired' : 'extend';
  if (pair[0] > 0) return 'confirmed';
  if (pair[1] < 0) return 'reverted';
  return windowOver ? 'reverted' : 'extend';
}

/**
 * Проверки guard по строкам store: красный - нарушен инвариант «путь/эффект/дата/архив».
 * Возвращает {problems: [{rule, text, fix}], okLine}.
 */
export function improvementProblems(rows = [], {
  now = Date.now(),
  injectLimit = DEFAULT_INJECT_LIMIT,
  openWindowHours = DEFAULT_OPEN_WINDOW_HOURS,
  graceHours = DEFAULT_GRACE_HOURS,
} = {}) {
  const problems = [];
  const add = (text, fix) => problems.push({ rule: 'улучшения', text, fix });
  const list = Array.isArray(rows) ? rows : [];
  for (const row of list) {
    const id = '#' + (row?.id ?? '?');
    const signal = row?.signal ? ' (' + row.signal + ')' : '';
    if (!row?.path && ['active', 'confirmed'].includes(row?.status)) {
      add((row.status === 'confirmed' ? 'подтверждённое' : 'включённое') + ' улучшение ' + id + signal + ' без пути - решение без доставки',
        'выбери ровно один путь (improvement_choose): inject | card | practice');
    }
    if (['active', 'confirmed'].includes(row?.status) && !row?.activatedAt) {
      add('улучшение ' + id + signal + ' со статусом ' + row.status + ' без даты включения',
        'дата включения ставится при выборе пути (improvement_choose), а не руками');
    }
    if (['active', 'confirmed'].includes(row?.status) && row?.path && !row?.pathRef) {
      add('улучшение ' + id + signal + ' с путём ' + (row?.path ?? '?') + ' без конкретной ссылки - путь-ярлык',
        'укажи path_ref: id инжект-правила, карточки или тег практики');
    }
    if (row?.status === 'open') {
      const age = ageHours(row, now);
      if (age !== null && age > openWindowHours) {
        add('кандидат ' + id + signal + ' висит без пути ' + Math.floor(age) + ' ч (окно ' + openWindowHours + ' ч)',
          'выбери путь или он уйдёт в архив: improvement_choose / improvement_close с эпитафией');
      }
    }
    if (row?.status === 'active' && windowElapsed(row, now, graceHours) && !row?.decidedAt) {
      add('у улучшения ' + id + signal + ' окно истекло, а решение по эффекту не записано',
        'evaluateImprovement в тике или improvement_close: подтвердить/откатить и освободить место');
    }
    if (row?.status === 'reverted' && !row?.archivedAt) {
      add('откаченное улучшение ' + id + signal + ' не в архиве - мёртвое висит живым',
        'архивируй с эпитафией: improvement_close с epitaph');
    }
    if (row?.status === 'archived' && !row?.epitaph) {
      add('улучшение ' + id + signal + ' в архиве без эпитафии - непонятно, почему закрыто',
        'эпитафия обязательна при архиве: причина, числа эффекта, что откатить');
    }
  }
  const injects = workingInjections(list).length;
  if (injects > injectLimit) {
    add('живых инжектов ' + injects + ' > лимита §15.6 ' + injectLimit,
      'вытесни самый слабый инжект с записью причины (inject_rules -> paused) и закрой его улучшение');
  }
  const live = list.filter((row) => LIVE_IMPROVEMENT_STATUSES.includes(row?.status));
  const open = live.filter((row) => row.status === 'open').length;
  const active = live.filter((row) => row.status === 'active').length;
  const confirmed = list.filter((row) => row?.status === 'confirmed').length;
  const archived = list.filter((row) => row?.status === 'archived').length;
  return {
    problems,
    okLine: 'улучшения: ' + live.length + ' в работе (' + open + ' без пути, ' + active + ' с путём), '
      + confirmed + ' подтверждено, ' + archived + ' в архиве; инжект ' + injects + '/' + injectLimit,
  };
}

/**
 * Что сделать с кандидатом сейчас (sweep тика): архив без пути по окну, решение по эффекту
 * после окна, архив откаченного. Решения - здесь, исполнение - в сервисе.
 * @returns {{row: object, action: 'archive'|'evaluate', reason: string}[]}
 */
export function sweepPlan(rows = [], {
  now = Date.now(),
  openWindowHours = DEFAULT_OPEN_WINDOW_HOURS,
  graceHours = DEFAULT_GRACE_HOURS,
} = {}) {
  const plan = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row?.status === 'open') {
      const age = ageHours(row, now);
      if (age !== null && age > openWindowHours) plan.push({ row, action: 'archive', reason: 'path_timeout' });
    } else if (row?.status === 'active' && windowElapsed(row, now, graceHours)) {
      plan.push({ row, action: 'evaluate', reason: 'window_elapsed' });
    } else if (row?.status === 'reverted' && !row?.archivedAt) {
      plan.push({ row, action: 'archive', reason: 'reverted' });
    }
  }
  return plan;
}

/** Одна строка улучшения для отчёта: id, сигнал, путь, статус, окно, эффект. */
export function formatImprovement(row) {
  const parts = [
    '#' + (row?.id ?? '?'),
    String(row?.signal ?? '?'),
    row?.path ? row.path + (row.pathRef ? ':' + row.pathRef : '') : 'без пути',
    String(row?.status ?? '?'),
  ];
  if (row?.windowTo) parts.push('окно до ' + row.windowTo);
  if (row?.effect?.decision) parts.push('эффект ' + row.effect.decision);
  if (row?.epitaph) parts.push('эпитафия: ' + row.epitaph);
  return parts.join(' · ');
}
