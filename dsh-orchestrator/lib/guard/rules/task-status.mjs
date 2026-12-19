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
 *   - пустое/неизвестное значение = «статуса нет»: расхождением не считаем, спорить не о чем;
 *   - строка с пометкой «генерируется» - производная от колонки (её пишет kanban status --apply):
 *     в расхождения не идёт, доска ведёт; устаревшая производная - это кэш, а не ошибка.
 */
import fs from 'node:fs';
import { projectFs } from '../context.mjs';

/** Первая колонка доски - Triage (k3541): новая карточка ждёт разбора и оценки. */
export const TRIAGE_COLUMN = 'c3467';

/** Колонка доски → какие Status: файла задачи для неё законны. */
export const COLUMN_EXPECTED_STATUS = {
  [TRIAGE_COLUMN]: ['TRIAGE'],
  c1: ['READY'],
  c2: ['IN_PROGRESS'],
  c3: ['REVIEW'],
  c4: ['DONE'],
};

/** Человеческие имена колонок для отчёта (совпадают с дефолтной доской). */
export const COLUMN_NAMES = { [TRIAGE_COLUMN]: 'Triage', c1: 'Todo', c2: 'In Progress', c3: 'Review', c4: 'Done' };

/**
 * Терминальные колонки доски: Done и архив.
 * Archive - тоже закрытое состояние (completedAt там история завершения), поэтому
 * «карточка закрыта?» решает одно множество, а не свой список в каждом правиле.
 */
export function completedColumnIds(board) {
  const archive = (board?.columns ?? []).find((c) => /archive/i.test(String(c.id)) || /архив/i.test(String(c.title ?? '')));
  return new Set([board?.completedColumnId, archive?.id].filter(Boolean));
}

/** Маркер производного Status: строку пишет kanban status --apply, руками не правят. */
export const GENERATED_MARK = '(генерируется, не править руками)';

/**
 * Ссылка на файл задачи из note карточки: tasks/<имя>.md или tasks/done/<месяц>/<имя>.md.
 *
 * k5920: считается только явная ссылка - строка «Задача: <путь>» или строка, начинающаяся
 * с пути. Упоминание пути в прозе (спека, журнал, пример в тексте) файлом задачи карточки
 * не является: иначе guard видел «один файл в разных колонках» у самодостаточных карточек.
 */
/**
 * Все упоминания файлов задач в тексте note, включая прозу: для правил охвата
 * («файлов задач без карточки»), где важно, знает ли доска о файле вообще,
 * а не является ли он файлом задачи конкретной карточки (это - taskFileFromNote).
 */
export function taskFilesMentionedInNote(note) {
  return [...String(note ?? '').matchAll(/tasks\/(?:done\/[0-9-]+\/)?[A-Za-z0-9_.-]+\.md/g)].map((m) => m[0]);
}

export function taskFileFromNote(note) {
  for (const line of String(note ?? '').split(/\r?\n/)) {
    const m = line.match(/^[ \t]*(?:Задача:[ \t]*)?(tasks\/(?:done\/[0-9-]+\/)?[A-Za-z0-9_.-]+\.md)(?![A-Za-z0-9_.-])/);
    if (m) return m[1];
  }
  return null;
}

/** Нормализованный статус из сырой строки после «Status:». '' = статуса нет. */
export function normalizeTaskStatus(raw) {
  const s = String(raw ?? '').toUpperCase().replace(/\*/g, '');
  const m = s.match(/^\s*([A-Z_]+(?:\s+[A-Z_]+)?)/);
  if (!m) return '';
  const head = m[1].replace(/[\s-]+/g, '_');
  if (head === 'IN' || head === 'IN_PROGRESS') return 'IN_PROGRESS';
  if (head === 'IN_REVIEW' || head === 'REVIEW') return 'REVIEW';
  if (head === 'DONE' || head === 'CLOSED' || head === 'COMPLETE') return 'DONE';
  if (head === 'READY') return 'READY';
  if (head === 'TRIAGE') return 'TRIAGE';
  return '';
}

/** Сырая строка Status: из текста файла задачи. null = строки нет. */
export function statusLineFromTaskText(text) {
  const m = String(text ?? '').match(/^Status:.*$/m);
  return m ? m[0] : null;
}

/** Строка Status помечена как производная от доски (её нельзя править руками). */
export function isGeneratedStatusLine(line) {
  return /генерируется/i.test(String(line ?? ''));
}

/** Канонический вид производной строки Status. */
export function formatStatusLine(status) {
  return `Status: ${status} ${GENERATED_MARK}`;
}

/** Status: из текста файла задачи. null = строки Status: нет. */
export function statusFromTaskText(text) {
  const line = statusLineFromTaskText(text);
  if (line == null) return null;
  return normalizeTaskStatus(line.replace(/^Status:\s*/, '')) || null;
}

/**
 * Расхождения доски и файлов задач.
 * @returns {{items: Array, cards: number, manual: number, generated: number, stale: number}}
 *   items: только РУЧНЫЕ Status, разошедшиеся с колонкой (старое правило);
 *   manual - файлов с ручным Status, generated - с производным,
 *   stale - производные, ещё не переписанные под колонку (кэш, не ошибка);
 *   cardAhead - карточка в Done, а файл ещё не DONE (карточка впереди файла).
 */
export function boardStatusDrift(board, { readFile = (p) => projectFs.readFileSync(p, 'utf8') } = {}) {
  const byFile = new Map();
  for (const c of board?.cards || []) {
    const ref = taskFileFromNote(c.note);
    if (!ref) continue;
    byFile.set(ref, [...(byFile.get(ref) || []), c]);
  }
  const items = [];
  let manual = 0;
  let generated = 0;
  let stale = 0;
  for (const [file, cards] of byFile) {
    if (cards.length > 1) continue;
    if (/tasks\/done\//.test(file)) continue;
    let text;
    try {
      text = readFile(file);
    } catch {
      continue;
    }
    const line = statusLineFromTaskText(text);
    if (!line) continue;
    const fileStatus = normalizeTaskStatus(line.replace(/^Status:\s*/, ''));
    if (!fileStatus) continue;
    const allowed = COLUMN_EXPECTED_STATUS[cards[0].columnId] || [];
    const matches = allowed.includes(fileStatus);
    if (isGeneratedStatusLine(line)) {
      generated++;
      if (!matches) stale++;
      continue;
    }
    manual++;
    if (!matches) {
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
  return { items, cards: (board?.cards || []).length, manual, generated, stale };
}
