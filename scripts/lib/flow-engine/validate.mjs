/**
 * k4682: проверка схемы флоу - все ошибки сразу, строками «где: что не так».
 *
 * Проверяются структура flow, поля этапа, переходы только на существующие этапы,
 * наличие выхода по умолчанию у нефинального этапа и отсутствие цикла без выхода
 * к финальному этапу. Движок (engine.mjs) схему не проверяет: validateFlow
 * вызывается до запуска флоу.
 */
import { ATTENTIONS, DEFAULT_EVENT, ON_FAILS } from './engine.mjs';

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isFilled = (v) => typeof v === 'string' && v.trim().length > 0;

/** Цели переходов этапа, которые реально существуют в flow (рёбра графа). */
function targetsOf(stages, id) {
  const transitions = isObject(stages[id]?.transitions) ? stages[id].transitions : {};
  return Object.values(transitions).filter((t) => typeof t === 'string' && isObject(stages[t]));
}

/** Первый цикл в наборе этапов (DFS по цветам) или null: путь вида a → b → a. */
function findCycle(ids, targets) {
  const allowed = new Set(ids);
  const color = new Map();
  const stack = [];
  const visit = (id) => {
    color.set(id, 1);
    stack.push(id);
    for (const t of targets.get(id) ?? []) {
      if (!allowed.has(t)) continue;
      if (color.get(t) === 1) return [...stack.slice(stack.indexOf(t)), t];
      if (!color.get(t)) {
        const found = visit(t);
        if (found) return found;
      }
    }
    stack.pop();
    color.set(id, 2);
    return null;
  };
  for (const id of ids) {
    if (color.get(id)) continue;
    const found = visit(id);
    if (found) return found;
  }
  return null;
}

/**
 * Этапы, застрявшие в цикле без выхода: из них нельзя дойти до финального этапа.
 * Ошибка одна на все застрявшие этапы - с путём одного цикла, а не строка на этап.
 */
function cycleErrors(stages) {
  const ids = Object.keys(stages).filter((id) => isObject(stages[id]));
  const targets = new Map(ids.map((id) => [id, targetsOf(stages, id)]));
  const incoming = new Map(ids.map((id) => [id, []]));
  for (const id of ids) for (const t of targets.get(id)) incoming.get(t).push(id);
  // Терминальный: финальный или без исходящих; от них обратным обходом - кто может до них дойти.
  const exits = new Set(ids.filter((id) => stages[id].final === true || targets.get(id).length === 0));
  const queue = [...exits];
  while (queue.length) {
    for (const from of incoming.get(queue.pop())) {
      if (exits.has(from)) continue;
      exits.add(from);
      queue.push(from);
    }
  }
  const stuck = ids.filter((id) => !exits.has(id));
  if (!stuck.length) return [];
  const cycle = findCycle(stuck, targets) ?? [stuck[0]];
  return [`цикл без выхода: ${cycle.join(' → ')} - из него нельзя дойти до финального этапа`];
}

/** Ошибки одного этапа: поля, переходы, наличие выхода. */
function stageErrors(key, stage, stages) {
  const errors = [];
  const label = `этап «${key}»`;
  if (!isObject(stage)) return [...errors, `${label}: нужен объект этапа`];
  if (!isFilled(stage.id)) errors.push(`${label}: пустой id`);
  else if (stage.id !== key) errors.push(`${label}: id «${stage.id}» не совпадает с ключом`);
  if (!isFilled(stage.column)) errors.push(`${label}: нужна колонка доски (column)`);
  if (!ATTENTIONS.includes(stage.attention)) errors.push(`${label}: attention «${String(stage.attention)}» - нужен owner | auto`);
  if (!Array.isArray(stage.checks)) errors.push(`${label}: checks - массив id проверок`);
  else stage.checks.forEach((c, i) => { if (!isFilled(c)) errors.push(`${label}: checks[${i}] - пустой id проверки`); });
  if (!ON_FAILS.includes(stage.onFail)) errors.push(`${label}: onFail «${String(stage.onFail)}» - нужен back | block`);
  const transitions = stage.transitions;
  if (!isObject(transitions)) {
    errors.push(`${label}: transitions - объект { событие: этап }`);
    return errors;
  }
  for (const [event, target] of Object.entries(transitions)) {
    if (!isFilled(event)) errors.push(`${label}: пустое имя события в transitions`);
    if (!isFilled(target)) errors.push(`${label} → «${event}»: пустой целевой этап`);
    else if (!isObject(stages[target])) errors.push(`${label} → «${event}»: неизвестный этап «${target}»`);
  }
  if (stage.final !== true && !(DEFAULT_EVENT in transitions)) {
    errors.push(`${label}: нет перехода по умолчанию (${DEFAULT_EVENT}) - из нефинального этапа должен быть выход`);
  }
  return errors;
}

/** Проверка схемы флоу: { ok, errors } - все ошибки сразу, а не первая. */
export function validateFlow(flow) {
  if (!isObject(flow)) return { ok: false, errors: ['flow: нужен объект { id, start, stages }'] };
  const errors = [];
  if (!isFilled(flow.id)) errors.push('id: нужен непустой id флоу');
  const stages = isObject(flow.stages) ? flow.stages : null;
  if (!stages) errors.push('stages: нужен объект этапов { id: stage }');
  else if (!Object.keys(stages).length) errors.push('stages: нужен хотя бы один этап');
  if (!isFilled(flow.start)) errors.push('start: нужен id начального этапа');
  else if (stages && !isObject(stages[flow.start])) errors.push(`start: этап «${flow.start}» не найден в stages`);
  if (stages) {
    for (const [key, stage] of Object.entries(stages)) errors.push(...stageErrors(key, stage, stages));
    errors.push(...cycleErrors(stages));
  }
  return { ok: errors.length === 0, errors };
}
