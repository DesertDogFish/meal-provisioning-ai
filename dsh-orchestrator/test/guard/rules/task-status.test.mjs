// Правило «колонка доски ↔ Status: файла задачи»: одна нормализация для guard и drift.
import { describe, it } from 'node:test';
import { expect } from '../../../testlib/expect.mjs';

import { boardStatusDrift, completedColumnIds, formatStatusLine, isGeneratedStatusLine, normalizeTaskStatus, statusFromTaskText, taskFileFromNote, taskFilesMentionedInNote } from '../../../lib/guard/rules/task-status.mjs';

const CARD = (id, columnId, note) => ({ id, columnId, note });

describe('task-status: нормализация Status', () => {
  it('регистр, звёздочки и хвост-комментарий не важны', () => {
    expect(normalizeTaskStatus('READY')).toBe('READY');
    expect(normalizeTaskStatus('**IN_PROGRESS** · карточка k1715')).toBe('IN_PROGRESS');
    expect(normalizeTaskStatus('IN PROGRESS')).toBe('IN_PROGRESS');
    expect(normalizeTaskStatus('IN_REVIEW (фиксы внесены)')).toBe('REVIEW');
    expect(normalizeTaskStatus('closed')).toBe('DONE');
    expect(normalizeTaskStatus('непонятно')).toBe('');
  });

  it('Status: берётся только из своей строки, иначе null', () => {
    expect(statusFromTaskText('# Задача\nStatus: IN_PROGRESS\nещё текст')).toBe('IN_PROGRESS');
    expect(statusFromTaskText('# Задача без статуса')).toBeNull();
    expect(statusFromTaskText('Status:')).toBeNull();
  });

  it('ссылка на файл задачи понимает и активный, и закрытый путь', () => {
    expect(taskFileFromNote('Задача: tasks/improve-2.md')).toBe('tasks/improve-2.md');
    expect(taskFileFromNote('Задача: tasks/done/2026-12/improve-2.md')).toBe('tasks/done/2026-12/improve-2.md');
    expect(taskFileFromNote('без ссылки')).toBeNull();
  });
  it('k5920: путь в прозе - не ссылка, только «Задача:» или начало строки', () => {
    // Проза: путь упомянут в тексте (спека, журнал) - карточка не владеет этим файлом.
    expect(taskFileFromNote('Цель: починить парсер; в тексте упомянуты tasks/metrics-log.md и tasks/orchestrator-plugin-epic.md')).toBeNull();
    expect(taskFileFromNote('Факт: guard выдал orchestrator-plugin-epic.md (k4618:archive, k5908:c1), путь tasks/orchestrator-plugin-epic.md поправлен в note.')).toBeNull();
    expect(taskFileFromNote('Задача: см. tasks/improve-2.md')).toBeNull();
    // Явная ссылка: строка «Задача: путь» (в любом месте note) или строка, начинающаяся с пути.
    expect(taskFileFromNote('Задача: tasks/improve-2.md\nКратко: x')).toBe('tasks/improve-2.md');
    expect(taskFileFromNote('Цель: x\n\nЗадача: tasks/improve-2.md')).toBe('tasks/improve-2.md');
    expect(taskFileFromNote('tasks/improve-2.md\nЦель: x')).toBe('tasks/improve-2.md');
    expect(taskFileFromNote('  Задача: tasks/done/2026-12/improve-2.md')).toBe('tasks/done/2026-12/improve-2.md');
  });
  it('k5920: охват файлов - все упоминания в note, проза включительно', () => {
    expect(taskFilesMentionedInNote('Цель: tasks/a.md; ещё tasks/done/2026-12/b.md')).toEqual(['tasks/a.md', 'tasks/done/2026-12/b.md']);
    expect(taskFilesMentionedInNote('без ссылок')).toEqual([]);
  });
});

describe('task-status: расхождения доски и файлов', () => {
  const readFrom = (files) => (p) => {
    if (!(p in files)) throw new Error('нет файла ' + p);
    return files[p];
  };

  it('колонка и Status совпадают - расхождений нет', () => {
    const board = { cards: [CARD('k1', 'c1', 'Задача: tasks/t.md')] };
    expect(boardStatusDrift(board, { readFile: readFrom({ 'tasks/t.md': 'Status: READY\n' }) })).toEqual({ items: [], cards: 1, manual: 1, generated: 0, stale: 0 });
  });

  it('k3541: Triage - своя колонка и свой Status TRIAGE', () => {
    expect(normalizeTaskStatus('TRIAGE')).toBe('TRIAGE');
    const board = { cards: [CARD('k1', 'c3467', 'Задача: tasks/t.md')] };
    expect(boardStatusDrift(board, { readFile: readFrom({ 'tasks/t.md': 'Status: TRIAGE\n' }) }).items).toEqual([]);
  });

  it('колонка In Progress, а файл READY - расхождение', () => {
    const board = { cards: [CARD('k1', 'c2', 'Задача: tasks/t.md')] };
    const { items } = boardStatusDrift(board, { readFile: readFrom({ 'tasks/t.md': 'Status: READY\n' }) });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ card: 'k1', column: 'c2', columnName: 'In Progress', file: 't.md', fileStatus: 'READY', cardAhead: false });
  });

  it('карточка в Done, а файл не DONE - помечено «карточка впереди файла»', () => {
    const board = { cards: [CARD('k1', 'c4', 'Задача: tasks/t.md')] };
    const { items } = boardStatusDrift(board, { readFile: readFrom({ 'tasks/t.md': 'Status: REVIEW\n' }) });
    expect(items[0].cardAhead).toBe(true);
  });

  it('пачка карточек на один файл и закрытый путь в done/ не спорят', () => {
    const board = { cards: [CARD('k1', 'c1', 'Задача: tasks/t.md'), CARD('k2', 'c2', 'Задача: tasks/t.md'), CARD('k3', 'c1', 'Задача: tasks/done/2026-12/t.md')] };
    const { items } = boardStatusDrift(board, { readFile: readFrom({ 'tasks/t.md': 'Status: READY\n' }) });
    expect(items).toEqual([]);
  });

  it('нет файла или нет Status - не расхождение (это другие правила)', () => {
    const board = { cards: [CARD('k1', 'c1', 'Задача: tasks/t.md'), CARD('k2', 'c1', 'Задача: tasks/u.md')] };
    const { items } = boardStatusDrift(board, { readFile: readFrom({ 'tasks/u.md': '# без статуса\n' }) });
    expect(items).toEqual([]);
  });

  it('производный Status не спорит с колонкой и считается отдельно', () => {
    const board = { cards: [CARD('k1', 'c2', 'Задача: tasks/t.md')] };
    const ok = boardStatusDrift(board, { readFile: readFrom({ 'tasks/t.md': 'Status: IN_PROGRESS (генерируется, не править руками)\n' }) });
    expect(ok).toEqual({ items: [], cards: 1, manual: 0, generated: 1, stale: 0 });
    const stale = boardStatusDrift(board, { readFile: readFrom({ 'tasks/t.md': formatStatusLine('READY') + '\n' }) });
    expect(stale.items).toEqual([]);
    expect(stale).toMatchObject({ manual: 0, generated: 1, stale: 1 });
  });

  it('ручной Status даёт старое правило', () => {
    const board = { cards: [CARD('k1', 'c2', 'Задача: tasks/t.md')] };
    const r = boardStatusDrift(board, { readFile: readFrom({ 'tasks/t.md': 'Status: READY\n' }) });
    expect(r.items).toHaveLength(1);
    expect(r).toMatchObject({ manual: 1, generated: 0 });
  });

  it('маркер - одна точка: formatStatusLine парсится обратно', () => {
    const line = formatStatusLine('REVIEW');
    expect(isGeneratedStatusLine(line)).toBe(true);
    expect(isGeneratedStatusLine('Status: REVIEW')).toBe(false);
    expect(statusFromTaskText('# Задача\n' + line)).toBe('REVIEW');
  });
});

describe('task-status: терминальные колонки', () => {
  it('Done и Archive закрыты, остальные - нет', () => {
    const board = { completedColumnId: 'c4', columns: [{ id: 'c1' }, { id: 'c4' }, { id: 'archive', title: 'Archive' }] };
    const ids = completedColumnIds(board);
    expect([...ids].sort()).toEqual(['archive', 'c4']);
    expect(ids.has('c1')).toBe(false);
  });

  it('архив находится и по заголовку, без колонок остаётся только Done', () => {
    expect(completedColumnIds({ completedColumnId: 'c4', columns: [{ id: 'arch', title: 'Архив' }] }).has('arch')).toBe(true);
    expect([...completedColumnIds({ completedColumnId: 'c4' })]).toEqual(['c4']);
  });
});
