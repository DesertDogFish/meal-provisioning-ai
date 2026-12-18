/**
 * Единый владелец оценки карточки: note-конвенция «Оценка: C4 · 20 мин» и структурные
 * поля complexity / estimateMinutes. Пока поля заполнены не везде, поле в приоритете,
 * note - фолбэк на время перехода.
 *
 * Поле минут приходит под двумя именами: estimateMinutes - контракт инструментов карточки,
 * estimateMin - колонка cards.estimate_min (сущность store). Читаем оба, это одно значение.
 */

/** Note-конвенция: C1-C5 и положительные минуты, в том числе дробные (7.5). */
const NOTE_ESTIMATE_RE = /Оценка:\s*C(\d)\s*·\s*(\d+(?:[.,]\d+)?)\s*мин/i;

/** Сложность 1..5 или null. */
const complexityOf = (value) => (Number.isInteger(value) && value >= 1 && value <= 5 ? value : null);

/** Минуты оценки: конечное число больше нуля или null. */
const minutesOf = (value) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null);

/** Оценка из note карточки; нет строки или мусор - null. */
function parseNoteEstimate(note) {
  const match = String(note ?? '').match(NOTE_ESTIMATE_RE);
  if (!match) return null;
  const complexity = complexityOf(Number(match[1]));
  const minutes = minutesOf(Number(match[2].replace(',', '.')));
  return complexity === null || minutes === null ? null : { complexity, minutes };
}

/**
 * Оценка карточки: { complexity, minutes, source: 'field' | 'note' } или null, если оценки нет.
 * Полная пара полей сильнее note; неполное или битое поле - note-фолбэк.
 */
export function readEstimate(card) {
  if (!card || typeof card !== 'object') return null;
  const complexity = complexityOf(card.complexity);
  const minutes = minutesOf(card.estimateMinutes ?? card.estimateMin);
  if (complexity !== null && minutes !== null) return { complexity, minutes, source: 'field' };
  const note = parseNoteEstimate(card.note);
  return note ? { ...note, source: 'note' } : null;
}

/** Каноническая note-строка оценки «Оценка: C4 · 20 мин»; мусор - null. */
export function formatEstimate(estimate) {
  const complexity = complexityOf(estimate?.complexity);
  const minutes = minutesOf(estimate?.minutes);
  return complexity === null || minutes === null ? null : 'Оценка: C' + complexity + ' · ' + minutes + ' мин';
}
