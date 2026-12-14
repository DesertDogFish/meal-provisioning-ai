/**
 * Правило «колонка доски ↔ Status: файла задачи» одной точкой.
 *
 * Почему отдельный модуль: до refactor-а один и тот же разбор Status: жил в guard (7з)
 * и в drift (класс 1), с двумя копиями нормализации и двумя разными сообщениями об одном
 * состоянии. Теперь правило здесь, а drift.mjs - единственная точка отчёта: guard читает
 * его результат, а не перепроверяет доску своим способом.
 *
 * Семантика Status: (важна, номера строк устаревают):
 *   - берётся только строка, начинающаяся с `Status:`, остальное (комментарий в скобках,
 *     «· карточка k1715») отбрасывается;
 *   - регистр и звёздочные пометки не важны: READY / Ready / **IN_PROGRESS** - одно и то же;
 *   - пустое/неизвестное значение = «статуса нет»: расхождением не считаем, спорить не о чем.
 */
import fs from 'node:fs';

/** Колонка доски → какие Status: файла задачи для неё законны. */
export const COLUMN_EXPECTED_STATUS = {
  c1: ['READY'],
  c2: ['IN_PROGRESS'],
  c3: ['REVIEW'],
  c4: ['DONE'],
};

/** Человеческие имена колонок для отчёта (совпадают с дефолтной доской). */
export const COLUMN_NAMES = { c1: 'Todo', c2: 'In Progress', c3: 'Review', c4: 'Done' };

/** Ссылка на файл задачи из note карточки: tasks/<имя>.md или tasks/done/<месяц>/<имя>.md. */
export function taskFileFromNote(note) {
  const m = String(note ?? '').match(/tasks\/((?:done\/[0-9-]+\/)?[A-Za-z0-9_.-]+\.md)/);
  return m ? m[0] : null;
}

/** Нормализованный статус из сырой строки после «Status:». '' = статуса нет. */
export function normalizeTaskStatus(raw) {
  const s = String(raw ?? '').toUpperCase().replace(/\*/g, '');
  // подчёркивание входит в токен: «IN_REVIEW» раньше обрезалось до «IN» и читалось как IN_PROGRESS
  const m = s.match(/^\s*([A-Z_]+(?:\s+[A-Z_]+)?)/);
  if (!m) return '';
  const head = m[1].replace(/[\s-]+/g, '_');
  if (head === 'IN' || head === 'IN_PROGRESS') return 'IN_PROGRESS';
  if (head === 'IN_REVIEW' || head === 'REVIEW') return 'REVIEW';
  if (head === 'DONE' || head === 'CLOSED' || head === 'COMPLETE') return 'DONE';
  if (head === 'READY') return 'READY';
  return '';
}

/** Status: из текста файла задачи. null = строки Status: нет. */
export function statusFromTaskText(text) {
  const t = String(text ?? '');
  if (!/^Status:/m.test(t)) return null;
  const line = t.slice(t.search(/^Status:/m)).split(/\r?\n/)[0].replace(/^Status:\s*/, '');
  return normalizeTaskStatus(line) || null;
}

/**
 * Расхождения доски и файлов задач.
 * @returns {{items: Array, cards: number}}
 *   items: { card, column, columnName, file, fileStatus, cardAhead }
 *   cardAhead - карточка в Done, а файл ещё не DONE (карточка впереди файла).
 */
export function boardStatusDrift(board, { readFile = (p) => fs.readFileSync(p, 'utf8') } = {}) {
  const byFile = new Map();
  for (const c of board?.cards || []) {
    const ref = taskFileFromNote(c.note);
    if (!ref) continue;
    byFile.set(ref, [...(byFile.get(ref) || []), c]);
  }
  const items = [];
  for (const [file, cards] of byFile) {
    if (cards.length > 1) continue; // пачка багов: один файл на 1–10 карточек
    if (/tasks\/done\//.test(file)) continue; // файл уже закрыт
    let text;
    try {
      text = readFile(file);
    } catch {
      continue; // файла нет - этим занимается правило сирот, не это
    }
    const fileStatus = statusFromTaskText(text);
    if (!fileStatus) continue;
    const allowed = COLUMN_EXPECTED_STATUS[cards[0].columnId] || [];
    if (!allowed.includes(fileStatus)) {
      items.push({
        card: cards[0].id,
        column: cards[0].columnId,
        columnName: COLUMN_NAMES[cards[0].columnId],
        file: file.replace('tasks/', ''),
        fileStatus,
        cardAhead: cards[0].columnId === 'c4' && fileStatus !== 'DONE',
      });
    }
  }
  return { items, cards: (board?.cards || []).length };
}
