// k5894: правило guard «улучшения» - store читается readOnly, нарушение инварианта
// «путь/эффект/дата/архив» красное, чистый набор - строка отчёта.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { runGuard } from './index.mjs';
import { readImprovementsSource } from './lib/board-source.mjs';
import { openStore } from '../store/index.mjs';

let dir;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-improvements-'));
  fs.mkdirSync(path.join(dir, '.dsh'), { recursive: true });
  const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
  store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
  store.columns.save({ id: 'done', title: 'Done', position: 1 });
  store.close();
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

const dbFile = () => path.join(dir, '.dsh', 'orchestrator.db');
const guard = () => runGuard({ root: dir, write: () => {} });
const improvementProblems = (verdict) => verdict.problems.filter((problem) => problem.rule === 'улучшения');

/** Прямая запись в store (в обход репозитория) - именно от неё страхует guard. */
function rawInsert(sql, ...values) {
  const db = new DatabaseSync(dbFile());
  db.prepare(sql).run(...values);
  db.close();
}

const INSERT = `INSERT INTO improvement_candidates
  (signal, title, metric, path, path_ref, status, activated_at, created_at, updated_at)
  VALUES (?, 'x', ?, ?, ?, ?, ?, ?, ?)`;

describe('guard: улучшения', () => {
  it('подтверждённое без пути - красное с командой починки', () => {
    rawInsert(INSERT, 'rework', 'rework', null, null, 'confirmed', '2026-12-19T10:00:00.000Z', '2026-12-19T09:00:00.000Z', '2026-12-19T10:00:00.000Z');
    const problems = improvementProblems(guard());
    assert.equal(problems.length, 1);
    assert.match(problems[0].text, /подтверждённое улучшение #1 .* без пути/);
    assert.match(problems[0].fix, /improvement_choose/);
  });

  it('архив без эпитафии - красное', () => {
    rawInsert(INSERT, 'guard_hit', 'guard_hit', 'practice', 'p', 'archived', '2026-12-19T10:00:00.000Z', '2026-12-19T09:00:00.000Z', '2026-12-19T10:00:00.000Z');
    const problems = improvementProblems(guard());
    assert.equal(problems.length, 1);
    assert.match(problems[0].text, /в архиве без эпитафии/);
  });

  it('чистый набор - правило не красит, строка отчёта с числами', () => {
    rawInsert(INSERT, 'rework', 'rework', 'inject', 'inj-1', 'active', '2026-12-19T10:00:00.000Z', '2026-12-19T09:00:00.000Z', '2026-12-19T10:00:00.000Z');
    const verdict = guard();
    assert.deepEqual(improvementProblems(verdict), []);
    assert.ok(verdict.ok.some((line) => /^улучшения: 1 в работе \(0 без пути, 1 с путём\), 0 подтверждено, 0 в архиве; инжект 1\/10$/.test(line)));
  });

  it('store другой версии схемы: источник улучшений читается readOnly и не мигрирует, правило молчит', () => {
    const db = new DatabaseSync(dbFile());
    db.exec('PRAGMA user_version = 13');
    db.close();
    const source = readImprovementsSource({ storeFile: dbFile() });
    assert.equal(source.available, false);
    assert.match(source.reason, /схема v13, код v\d+/);

    const check = new DatabaseSync(dbFile(), { readOnly: true });
    assert.equal(Number(check.prepare('PRAGMA user_version').get().user_version), 13, 'источник улучшений не мигрировал store');
    check.close();
    // Правило молчит: чужая версия store - не долг улучшений.
    assert.deepEqual(improvementProblems(guard()), []);
  });
});
