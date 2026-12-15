// process-14.12: обоснование простоя проверяется по фактам; tmp/-настройки общие для worktree.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  blockedReason, normalizeIdleReason, readyTodoCards, repeatedIdleJustifications, validateIdleJustification,
} from './lib/idle-justification.mjs';
import { mainCheckoutRoot, readSessionFile, resolveSessionFile, sessionFileLabel } from './lib/session-files.mjs';

let tmp = null;
afterEach(() => {
  if (tmp && fs.existsSync(tmp)) fs.rmSync(tmp, { recursive: true, force: true });
  tmp = null;
});

const BOARD = {
  completedColumnId: 'c4',
  columns: [{ id: 'c1', title: 'Todo' }, { id: 'c2', title: 'In Progress' }, { id: 'c3', title: 'Review' }, { id: 'c4', title: 'Done' }],
  cards: [
    { id: 'k1', columnId: 'c1', title: 'готовая карточка', note: 'Задача: tasks/k1.md' },
    { id: 'k2', columnId: 'c3', title: 'в ревью', note: 'Задача: tasks/k2.md' },
  ],
};
const parsed = (cat, detail) => ({ ok: true, id: cat, detail });

describe('idle-justification: факты вместо текста', () => {
  it('«заблокирована» без k-id — не обоснование', () => {
    const r = validateIdleJustification({ parsed: parsed('blocked', 'Todo ждёт решения владельца по приоритетам'), reason: 'нет подходящей карточки (заблокирована: Todo ждёт решения владельца по приоритетам)', board: BOARD });
    expect(r.error).toMatch(/должна называть k-id/);
  });

  it('«заблокирована» с готовой карточкой — не обоснование', () => {
    const r = validateIdleJustification({
      parsed: parsed('blocked', 'k1 ждёт решения'), reason: 'нет подходящей карточки (заблокирована: k1 ждёт решения)',
      board: BOARD, taskExists: (ref) => ref === 'tasks/k1.md', readTaskText: () => 'Status: READY\n',
    });
    expect(r.error).toMatch(/k1 не заблокирована/);
  });

  it('«заблокирована» с реально заблокированной карточкой — принято', () => {
    const r = validateIdleJustification({
      parsed: parsed('blocked', 'k1 — Status: BLOCKED'), reason: 'нет подходящей карточки (заблокирована: k1 — Status: BLOCKED)',
      board: BOARD, taskExists: () => true, readTaskText: () => 'Status: BLOCKED\n',
    });
    expect(r.error).toBeNull();
    expect(blockedReason({ note: 'Задача: tasks/k1.md\nБлок: ждём владельца' }, { taskExists: () => true, readTaskText: () => 'Status: READY\n' })).toBe('пометка в note');
  });

  it('«нет файла» и «пересечение файлов» проверяются по доске', () => {
    const noFile = validateIdleJustification({
      parsed: parsed('no-file', 'у карточек нет файла'), reason: 'нет подходящей карточки (нет файла: все)',
      board: BOARD, taskExists: () => true, readTaskText: () => '',
    });
    expect(noFile.error).toMatch(/«нет файла» неверна/);
    const overlapBad = validateIdleJustification({
      parsed: parsed('file-overlap', 'k1 занята'), reason: 'нет подходящей карточки (пересечение файлов: k1)',
      board: BOARD, taskExists: () => true, readTaskText: () => '',
    });
    expect(overlapBad.error).toMatch(/не в Review/);
    const overlapOk = validateIdleJustification({
      parsed: parsed('file-overlap', 'k2 занята'), reason: 'нет подходящей карточки (пересечение файлов: k2)',
      board: BOARD, taskExists: () => true, readTaskText: () => '',
    });
    expect(overlapOk.error).toBeNull();
  });

  it('«заблокирована» отклоняется, пока есть готовая карточка Todo (файл + оценка, не пересекается с Review)', () => {
    const board = {
      ...BOARD,
      cards: [
        { id: 'k1', columnId: 'c1', title: 'заблокирована', note: 'Задача: tasks/k1.md\nБлок: ждём' },
        { id: 'k2', columnId: 'c1', title: 'готова', note: 'Задача: tasks/k2.md\nОценка: C3 · 20 мин' },
        { id: 'k3', columnId: 'c3', title: 'в ревью', note: 'Задача: tasks/k3.md' },
      ],
    };
    const r = validateIdleJustification({
      parsed: parsed('blocked', 'k1 — Блок: ждём'), reason: 'нет подходящей карточки (заблокирована: k1 — Блок: ждём)',
      board, taskExists: () => true, readTaskText: () => 'Status: READY\n',
    });
    expect(r.error).toMatch(/k2 готова - запусти/);
    expect(readyTodoCards(board, { taskExists: () => true, readTaskText: () => 'Status: READY\n' }).map((c) => c.id)).toEqual(['k2']);
    // пересечение с Review — не готовая
    const overlap = { ...board, cards: board.cards.concat([{ id: 'k4', columnId: 'c1', title: 'та же задача', note: 'Задача: tasks/k3.md\nОценка: C2 · 10 мин' }]) };
    expect(readyTodoCards(overlap, { taskExists: () => true, readTaskText: () => 'Status: READY\n' }).map((c) => c.id)).toEqual(['k2']);
  });

  it('ci-red карточка в Todo при свежем красном CI — простой не обоснован', () => {
    const board = { ...BOARD, cards: [...BOARD.cards, { id: 'k3243', columnId: 'c1', title: 'CI: typecheck:no-any и backend coverage gate', note: 'Задача: tasks/ci.md' }] };
    const now = new Date('2026-12-14T12:00:00Z');
    const ciStatus = { red: true, jobs: ['Frontend Tests'], sha: 'abc123', at: '2026-12-14T11:00:00Z' };
    const r = validateIdleJustification({
      parsed: parsed('blocked', 'k1 — Status: BLOCKED'), reason: 'нет подходящей карточки (заблокирована: k1 — Status: BLOCKED)',
      board, taskExists: () => true, readTaskText: () => 'Status: BLOCKED\n', ciStatus, currentSha: 'abc123', now,
    });
    expect(r.error).toMatch(/k3243 \(ci-red\) при красном CI/);
    // чужой sha статуса — правило не применяется (статус не про этот коммит)
    const other = validateIdleJustification({
      parsed: parsed('blocked', 'k1 — Status: BLOCKED'), reason: 'нет подходящей карточки (заблокирована: k1 — Status: BLOCKED)',
      board, taskExists: () => true, readTaskText: () => 'Status: BLOCKED\n', ciStatus, currentSha: 'zzz999', now,
    });
    expect(other.error).toBeNull();
  });

  it('повтор обоснования 3+ итераций подряд ловится, разные — нет', () => {
    const same = [1, 2, 3].map((n) => `## Итерация ${n} · k1\nпростой обоснован до 2026-12-1${n}T23:59:00Z: нет подходящей карточки (заблокирована: k2 — Status: BLOCKED, ждём)\n`).join('');
    expect(repeatedIdleJustifications(same, { count: 3 })).toHaveLength(1);
    const diff = '## Итерация 1 · k1\nпростой обоснован до 2026-12-11T23:59:00Z: нет подходящей карточки (нет файла: a)\n## Итерация 2 · k1\nпростой обоснован до 2026-12-12T23:59:00Z: нет подходящей карточки (заблокирована: k2 — Status: BLOCKED)\n## Итерация 3 · k1\nпростой обоснован до 2026-12-13T23:59:00Z: нет подходящей карточки (пересечение файлов: k3)\n';
    expect(repeatedIdleJustifications(diff, { count: 3 })).toEqual([]);
    // Историческая серия не краснит, если последняя итерация уже с другим обоснованием.
    const history = same + '## Итерация 4 · k1\nпростой обоснован до 2026-12-14T23:59:00Z: нет подходящей карточки (пересечение файлов: k3)\n';
    expect(repeatedIdleJustifications(history, { count: 3 })).toEqual([]);
    // Серия, которая ещё действует (последняя итерация — та же фраза), ловится.
    const active = '## Итерация 1 · k1\nпростой обоснован до 2026-12-11T23:59:00Z: нет подходящей карточки (пересечение файлов: k3)\n## Итерация 2 · k1\nпростой обоснован до 2026-12-12T23:59:00Z: нет подходящей карточки (пересечение файлов: k3)\n## Итерация 3 · k1\nпростой обоснован до 2026-12-13T23:59:00Z: нет подходящей карточки (пересечение файлов: k3)\n';
    expect(repeatedIdleJustifications(active, { count: 3 })).toHaveLength(1);
    expect(normalizeIdleReason('Нет подходящей карточки (заблокирована: k2 — Status: BLOCKED)')).toBe(normalizeIdleReason('нет подходящей карточки (заблокирована: k9 - Status: BLOCKED)'));
  });
});

describe('session-files: tmp/ главного checkout общий для worktree', () => {
  it('worktree читает tmp/coder-pool.json из главного дерева, а свой — в приоритете', () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sess-'));
    const main = path.join(tmp, 'repo');
    const wt = path.join(tmp, 'wt-x');
    fs.mkdirSync(path.join(main, 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(main, 'scripts', 'guard.mjs'), '// fixture\n', 'utf8');
    const sh = (cmd, cwd) => execFileSync('bash', ['-lc', cmd], { cwd, encoding: 'utf8' });
    sh('git init -q && git config user.email t@t && git config user.name t && git add -A >/dev/null 2>&1; git commit -q --allow-empty -m base', main);
    // tmp/ появляется ПОСЛЕ коммита — в worktree его не будет (gitignored/untracked), как в жизни.
    fs.mkdirSync(path.join(main, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(main, 'tmp', 'coder-pool.json'), JSON.stringify({ size: 3 }), 'utf8');
    sh(`git worktree add -q "${wt}" -b wt-x`, main);

    expect(mainCheckoutRoot(wt).toLowerCase()).toBe(main.toLowerCase());
    const resolved = resolveSessionFile('tmp/coder-pool.json', { cwd: wt });
    expect(resolved.shared).toBe(true);
    expect(JSON.parse(readSessionFile('tmp/coder-pool.json', { cwd: wt })).size).toBe(3);
    expect(sessionFileLabel('tmp/coder-pool.json', { cwd: wt })).toMatch(/главного checkout/);

    // свой tmp/ в worktree перекрывает общий
    fs.mkdirSync(path.join(wt, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(wt, 'tmp', 'coder-pool.json'), JSON.stringify({ size: 1 }), 'utf8');
    expect(resolveSessionFile('tmp/coder-pool.json', { cwd: wt }).shared).toBe(false);
    expect(JSON.parse(readSessionFile('tmp/coder-pool.json', { cwd: wt })).size).toBe(1);
  });
});
