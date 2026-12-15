/**
 * process-14.12: обоснование простоя проверяется по фактам, а не по тексту.
 *
 * Раньше guard принимал строку «простой обоснован до <ISO>: нет подходящей карточки
 * (заблокирована: причина)» на слово. Оркестратор 4 итерации подряд (240–243) продлевал
 * одну и ту же фразу «Todo ждёт решения владельца», хотя в Todo лежали готовые карточки,
 * включая ci-red k3243 при красном CI. Здесь четыре проверки:
 *   1) «заблокирована» называет k-id карточки, которая реально заблокирована
 *      (нет файла / Status: BLOCKED / пометка в note); «ждёт решения владельца» без
 *      карточки — не обоснование;
 *   2) «нет файла» — у всех Todo действительно нет файла; «пересечение файлов» —
 *      названная карточка в Review;
 *   3) в Todo нет ci-red карточки при свежем красном CI (первый слот — на неё);
 *   4) одно и то же обоснование 3+ итераций подряд — не обоснование, а отсрочка.
 */
import { cardCategory } from './process-card.mjs';
import { parseCardEstimate } from './estimate-calibration.mjs';

const ID = /\bk\d+\b/g;
const BLOCKED_STATUS = /^Status:\s*(BLOCKED|BLOCKED_BY_OWNER)/im;
const BLOCKED_NOTE = /\[BLOCKED\b|Блок:\s*\S/i;

export function cardRef(card) {
  return (String(card?.note || '').match(/tasks\/[A-Za-z0-9_./-]+\.md/) || [])[0] || null;
}

/** Реально заблокирована ли карточка: причина или null. */
export function blockedReason(card, { taskExists = () => true, readTaskText = () => '' } = {}) {
  const ref = cardRef(card);
  if (!ref || !taskExists(ref)) return 'нет файла задачи';
  if (BLOCKED_STATUS.test(String(readTaskText(ref) || ''))) return 'Status: BLOCKED';
  if (BLOCKED_NOTE.test(String(card?.note || ''))) return 'пометка в note';
  return null;
}

/** Готовые карточки Todo: файл задачи есть, оценка есть, с карточкой из Review не пересекаются. */
export function readyTodoCards(board, { taskExists = () => true, readTaskText = () => '' } = {}) {
  const cards = board?.cards || [];
  const columns = board?.columns || [];
  const todoCol = columns.find((c) => /todo/i.test(c.title || ''))?.id ?? 'c1';
  const reviewCol = columns.find((c) => /review/i.test(c.title || ''))?.id ?? 'c3';
  const reviewRefs = new Set(cards.filter((c) => c.columnId === reviewCol).map(cardRef).filter(Boolean));
  return cards.filter((c) => {
    if (c.columnId !== todoCol) return false;
    const ref = cardRef(c);
    if (!ref || !taskExists(ref)) return false;
    if (reviewRefs.has(ref)) return false;
    if (!parseCardEstimate(c.note)) return false;
    if (blockedReason(c, { taskExists, readTaskText })) return false;
    return true;
  });
}

/**
 * Проверка обоснования простоя. Возвращает { error } — null значит обоснование принято.
 * parsed — результат parseShortfallReason; reason — полный текст после срока.
 */
export function validateIdleJustification({
  parsed = null, reason = '', board = null,
  taskExists = () => true, readTaskText = () => '',
  ciStatus = null, currentSha = null, now = new Date(),
} = {}) {
  if (!parsed?.ok) return { error: parsed?.problem || 'обоснование не разобрано' };
  const cards = board?.cards || [];
  const doneCol = board?.completedColumnId ?? 'c4';
  const todo = cards.filter((c) => c.columnId === 'c1');
  const ids = [...new Set([...String(reason).matchAll(ID)].map((m) => m[0]))];

  if (parsed.id === 'blocked') {
    if (!ids.length) {
      return { error: 'категория «заблокирована» должна называть k-id реально заблокированной карточки (нет файла / Status: BLOCKED / пометка в note); «ждёт решения владельца» без карточки — не обоснование' };
    }
    for (const id of ids) {
      const card = cards.find((c) => c.id === id);
      if (!card) return { error: `карточка ${id} из обоснования не найдена на доске` };
      if (card.columnId === doneCol) return { error: `карточка ${id} уже в Done — она не может блокировать работу` };
      const why = blockedReason(card, { taskExists, readTaskText });
      if (!why) return { error: `карточка ${id} не заблокирована (есть файл${card.columnId === 'c1' ? ', лежит в Todo' : ''}) — её можно запускать, простой не обоснован` };
    }
    const ready = readyTodoCards(board, { taskExists, readTaskText });
    if (ready.length) {
      return { error: `${ready[0].id} готова - запусти: файл есть, оценка есть, с Review не пересекается` };
    }
    const openTodo = todo.filter((c) => !blockedReason(c, { taskExists, readTaskText }));
    if (openTodo.length) {
      return { error: `${openTodo[0].id} не заблокирована — «заблокирована» принимается, только если все Todo реально заблокированы` };
    }
  }

  if (parsed.id === 'no-file') {
    const ready = todo.filter((c) => { const ref = cardRef(c); return ref && taskExists(ref); });
    if (ready.length) return { error: `категория «нет файла» неверна: у ${ready.map((c) => c.id).join(', ')} файл задачи есть` };
  }

  if (parsed.id === 'file-overlap') {
    const reviewCol = (board?.columns || []).find((c) => /review/i.test(c.title || ''))?.id ?? 'c3';
    if (!ids.length) return { error: 'категория «пересечение файлов» должна называть k-id карточки в Review' };
    for (const id of ids) {
      const card = cards.find((c) => c.id === id);
      if (!card) return { error: `карточка ${id} из обоснования не найдена на доске` };
      if (card.columnId !== reviewCol) return { error: `карточка ${id} не в Review (сейчас ${card.columnId}) — пересечения файлов нет` };
    }
  }

  // 3) свежий красный CI на текущем коммите + ci-red карточка в Todo = работа есть.
  const at = ciStatus ? Date.parse(String(ciStatus.at || '')) : NaN;
  const fresh = Number.isFinite(at) && now.getTime() - at <= 86400000;
  const sameSha = Boolean(ciStatus?.sha && currentSha && String(ciStatus.sha).toLowerCase() === String(currentSha).toLowerCase());
  if (fresh && ciStatus.red && sameSha) {
    const ciCard = todo.find((c) => cardCategory(c) === 'ci-red');
    if (ciCard) {
      return { error: `в Todo ${ciCard.id} (ci-red) при красном CI на ${String(currentSha).slice(0, 8)} — первый слот идёт на неё, простой не обоснован` };
    }
  }

  return { error: null };
}

/** Нормализация обоснования без срока: для правила «одно и то же 3+ итераций». */
export function normalizeIdleReason(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\bk\d+\b/g, 'k#')
    .replace(/[0-9]+/g, '#')
    .replace(/[^a-zа-я#]+/g, ' ')
    .trim();
}

/**
 * Повтор обоснования простоя, который действует СЕЙЧАС: серия одинаковых обоснований,
 * заканчивающаяся последней итерацией. Исторические серии (работа давно возобновилась)
 * нарушением не считаются — иначе guard краснел бы вечно за старые записи.
 */
export function repeatedIdleJustifications(retroText, { count = 3 } = {}) {
  const entries = String(retroText ?? '').split(/^## Итерация /m).slice(1);
  const justs = entries.map((e) => {
    const m = e.match(/простой обоснован до [0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z[:\s]*([^\n]*)/i);
    return m ? { raw: String(m[1]).trim(), norm: normalizeIdleReason(m[1]) } : null;
  });
  const last = justs.length - 1;
  if (last < 0 || !justs[last]?.norm) return [];
  let n = 1;
  for (let i = last - 1; i >= 0 && justs[i]?.norm === justs[last].norm; i--) n += 1;
  return n >= count ? [{ text: justs[last].raw, count: n }] : [];
}
