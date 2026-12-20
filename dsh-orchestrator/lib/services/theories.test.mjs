// k5887: реестр теорий - журнал store; tasks/theories.jsonl - импорт хвоста и явный экспорт.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { openStore } from '../store/index.mjs';
import {
  checkTheories, importTheories, parseTheoryLines, readTheoryRecords, readTheoryRegistry, renderTheories,
} from './theories.mjs';

const CLI = fileURLToPath(new URL('../../bin/cli.mjs', import.meta.url));

const dirs = [];
const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'theories-store-'));
  dirs.push(dir);
  return dir;
};
const journal = (rows) => {
  const file = path.join(tempDir(), 'theories.jsonl');
  fs.writeFileSync(file, rows.map((row) => (typeof row === 'string' ? row : JSON.stringify(row))).join('\n') + '\n', 'utf8');
  return file;
};
const record = (over = {}) => ({
  id: 'T-0001',
  at: '2026-12-19T10:00:00.000Z',
  card: 'k1',
  agent: 'coder-1',
  status: 'ждёт проверки',
  observed: 'наблюдение',
  mechanism: 'механизм',
  prediction: 'предсказание',
  measure: 'мера',
  impact: 'эффект',
  ...over,
});

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('k5887: импорт theories.jsonl в store', () => {
  it('разбор JSONL: битая строка - invalid, а не падение', () => {
    assert.deepEqual(parseTheoryLines('{"id":"T-1"}\nне json\n\n{"id":"T-2"}'), {
      records: [{ id: 'T-1' }, { id: 'T-2' }],
      invalid: 1,
    });
  });

  it('повторный импорт ничего не дублирует (канонический JSON записи)', () => {
    const store = openStore({ file: ':memory:' });
    try {
      const first = record();
      const file = journal([first, 'битая строка', '{ "id": "T-0002", "at": "2026-12-19T11:00:00.000Z", "status": "ждёт проверки" }']);
      assert.deepEqual(importTheories({ store, file }), { imported: 2, skipped: 0, invalid: 1, rows: 2 });
      assert.deepEqual(importTheories({ store, file }), { imported: 0, skipped: 2, invalid: 1, rows: 2 });
      assert.equal(store.journals.theories.count(), 2);
    } finally {
      store.close();
    }
  });

  it('журнал, а не реестр: версии одной теории остаются обе, последняя побеждает', () => {
    // Файловая БД: readTheoryRecords открывает store по пути, как рантайм.
    const store = openStore({ file: path.join(tempDir(), 'orchestrator.db') });
    try {
      importTheories({ store, file: journal([record(), record({ status: 'подтверждена', evidence: '5 из 5', path: 'card' })]) });
      assert.equal(store.journals.theories.count(), 2);
      const latest = store.journals.theories.latest();
      assert.equal(latest.length, 1);
      assert.equal(latest[0].status, 'подтверждена');
      assert.equal(latest[0].evidence, '5 из 5');
      assert.deepEqual(readTheoryRecords({ file: store.file }), [record(), record({ status: 'подтверждена', evidence: '5 из 5', path: 'card' })]);
    } finally {
      store.close();
    }
  });

  it('экспорт односторонний: файл - рендер store, правка файла не меняет store', () => {
    const store = openStore({ file: ':memory:' });
    try {
      importTheories({ store, file: journal([record()]) });
      const out = path.join(tempDir(), 'theories.jsonl');
      renderTheories({ store, out });
      assert.equal(fs.readFileSync(out, 'utf8'), store.journals.theories.render());
      fs.appendFileSync(out, JSON.stringify(record({ id: 'T-0002' })) + '\n');
      assert.deepEqual(store.journals.theories.list().map((row) => row.payload.id), ['T-0001']);
    } finally {
      store.close();
    }
  });

  it('пустой store не затирает непустой архив: экспорт без --force отказывает', () => {
    const store = openStore({ file: ':memory:' });
    try {
      const out = path.join(tempDir(), 'theories.jsonl');
      const archive = JSON.stringify(record()) + '\n';
      fs.writeFileSync(out, archive, 'utf8');
      assert.throws(() => renderTheories({ store, out }), /отказ перезаписи/);
      assert.equal(fs.readFileSync(out, 'utf8'), archive);
      renderTheories({ store, out, force: true });
      assert.equal(fs.readFileSync(out, 'utf8'), '');
    } finally {
      store.close();
    }
  });

  it('сверка чисел: совпадение, расхождение строк и лишняя запись в файле', () => {
    const store = openStore({ file: ':memory:' });
    try {
      const file = journal([record(), record({ status: 'подтверждена', path: 'card' })]);
      importTheories({ store, file });
      assert.equal(checkTheories({ store, file }).ok, true);
      const parsed = checkTheories({ store, file });
      assert.deepEqual(parsed.store, { lines: 2, theories: 1 });
      assert.deepEqual(parsed.file, { lines: 2, theories: 1, invalid: 0 });

      fs.appendFileSync(file, JSON.stringify(record({ id: 'T-0009' })) + '\n');
      const mismatch = checkTheories({ store, file });
      assert.equal(mismatch.ok, false);
      assert.match(mismatch.problems.join('\n'), /store 2 ≠ файл 3/);
    } finally {
      store.close();
    }
  });

  it('CLI: import идемпотентен, render - явный экспорт store', () => {
    const dir = tempDir();
    const file = path.join(dir, 'theories.jsonl');
    fs.writeFileSync(file, JSON.stringify(record()) + '\n', 'utf8');
    const db = path.join(dir, '.dsh', 'orchestrator.db');
    const cli = (...args) => spawnSync(process.execPath, [CLI, 'theories', ...args], { cwd: dir, encoding: 'utf8' });

    const first = cli('import', '--file', file, '--store', db);
    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stdout, /создано 1/);
    const second = cli('import', '--file', file, '--store', db);
    assert.equal(second.status, 0, second.stderr);
    assert.match(second.stdout, /создано 0 · пропущено 1/);

    const out = path.join(dir, 'rendered.jsonl');
    const rendered = cli('render', '--out', out, '--store', db);
    assert.equal(rendered.status, 0, rendered.stderr);
    const store = openStore({ file: db });
    try {
      assert.equal(fs.readFileSync(out, 'utf8'), store.journals.theories.render());
    } finally {
      store.close();
    }
  });

  it('без store файл не читается даже как фолбэк: рантайм-источник только store', () => {
    const dir = tempDir();
    fs.mkdirSync(path.join(dir, 'tasks'));
    fs.writeFileSync(path.join(dir, 'tasks', 'theories.jsonl'), JSON.stringify(record()) + '\n', 'utf8');
    const empty = readTheoryRegistry({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    assert.deepEqual(empty, { available: false, records: [], text: '' });
  });
});
