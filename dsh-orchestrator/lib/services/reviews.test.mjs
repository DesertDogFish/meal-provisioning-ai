// k5887: вердикты ревью - журнал store; tasks/reviews.jsonl - импорт хвоста и явный экспорт.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { openStore } from '../store/index.mjs';
import { importReviews, parseReviewRows, readReviews, renderReviews } from './reviews.mjs';

const CLI = fileURLToPath(new URL('../../bin/cli.mjs', import.meta.url));

const dirs = [];
const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reviews-store-'));
  dirs.push(dir);
  return dir;
};
const journal = (rows) => {
  const file = path.join(tempDir(), 'reviews.jsonl');
  fs.writeFileSync(file, rows.map((row) => (typeof row === 'string' ? row : JSON.stringify(row))).join('\n') + '\n', 'utf8');
  return file;
};
const row = (over = {}) => ({
  at: '2026-12-19T10:00:00.000Z',
  card: 'k1',
  reviewer: 'review-1',
  verdict: 'approve',
  notes: 'PASS',
  commit: 'abc1234',
  ...over,
});

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('k5887: импорт reviews.jsonl в store', () => {
  it('разбор JSONL: битая строка - invalid, а не падение', () => {
    assert.deepEqual(parseReviewRows('{"card":"k1"}\nне json\n\n{"card":"k2"}'), {
      rows: [{ card: 'k1' }, { card: 'k2' }],
      invalid: 1,
    });
  });

  it('повторный импорт ничего не дублирует (card+commit+verdict)', () => {
    const store = openStore({ file: ':memory:' });
    try {
      const file = journal([row(), row({ verdict: 'block', commit: 'def5678' }), 'битая строка', row({ commit: '' })]);
      assert.deepEqual(importReviews({ store, file }), { imported: 2, skipped: 0, invalid: 2, rows: 3 });
      assert.deepEqual(importReviews({ store, file }), { imported: 0, skipped: 2, invalid: 2, rows: 3 });
      assert.equal(store.reviews.list({ card: 'k1' }).length, 2);
    } finally {
      store.close();
    }
  });

  it('store хранит все поля вердикта: card, reviewer, verdict, numbers, notes, commit, at', () => {
    const store = openStore({ file: ':memory:' });
    try {
      const full = row({
        verdict: 'block',
        numbers: { passed: 3, failed: 2, remarksCount: 2 },
        minutes: 7,
        reviewDir: 'D:/snap',
        treeHash: 'a'.repeat(64),
        tests: { sides: ['frontend'] },
      });
      importReviews({ store, file: journal([full]) });
      const [stored] = store.reviews.list({ card: 'k1' });
      assert.deepEqual(
        { at: stored.at, card: stored.card, reviewer: stored.reviewer, verdict: stored.verdict, numbers: stored.numbers, notes: stored.notes, commit: stored.commit },
        { at: full.at, card: 'k1', reviewer: 'review-1', verdict: 'block', numbers: full.numbers, notes: 'PASS', commit: 'abc1234' },
      );
      // Поля сверх O.2 не теряются: minutes/reviewDir/treeHash/tests едут в payload.
      assert.equal(stored.minutes, 7);
      assert.equal(stored.reviewDir, 'D:/snap');
      assert.deepEqual(stored.tests, { sides: ['frontend'] });
    } finally {
      store.close();
    }
  });

  it('экспорт односторонний: файл - рендер store, правка файла не меняет store', () => {
    const store = openStore({ file: ':memory:' });
    try {
      importReviews({ store, file: journal([row()]) });
      const out = path.join(tempDir(), 'reviews.jsonl');
      renderReviews({ store, out });
      assert.equal(fs.readFileSync(out, 'utf8'), store.reviews.render());
      fs.appendFileSync(out, JSON.stringify(row({ card: 'k2', commit: 'fff' })) + '\n');
      assert.deepEqual(store.reviews.list().map((r) => r.card), ['k1']);
    } finally {
      store.close();
    }
  });

  it('пустой store не затирает непустой архив: экспорт без --force отказывает', () => {
    const store = openStore({ file: ':memory:' });
    try {
      const out = path.join(tempDir(), 'reviews.jsonl');
      const archive = JSON.stringify(row()) + '\n';
      fs.writeFileSync(out, archive, 'utf8');
      assert.throws(() => renderReviews({ store, out }), /отказ перезаписи/);
      assert.equal(fs.readFileSync(out, 'utf8'), archive);
      renderReviews({ store, out, force: true });
      assert.equal(fs.readFileSync(out, 'utf8'), '');
    } finally {
      store.close();
    }
  });

  it('CLI: import идемпотентен, render - явный экспорт store', () => {
    const dir = tempDir();
    const file = path.join(dir, 'reviews.jsonl');
    fs.writeFileSync(file, JSON.stringify(row()) + '\n', 'utf8');
    const db = path.join(dir, '.dsh', 'orchestrator.db');
    const cli = (...args) => spawnSync(process.execPath, [CLI, 'reviews', ...args], { cwd: dir, encoding: 'utf8' });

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
      assert.equal(fs.readFileSync(out, 'utf8'), store.reviews.render());
    } finally {
      store.close();
    }
  });

  it('без store файл не читается даже как фолбэк: рантайм-источник только store', () => {
    const dir = tempDir();
    fs.mkdirSync(path.join(dir, 'tasks'));
    fs.writeFileSync(path.join(dir, 'tasks', 'reviews.jsonl'), JSON.stringify(row()) + '\n', 'utf8');
    assert.deepEqual(readReviews({ file: path.join(dir, '.dsh', 'orchestrator.db') }), []);
  });
});

describe('k5949: gates.forbidBypass запрещает импорт журнала ревью', () => {
  it('сервис отказывает с штатным путём review-record, store не меняется', () => {
    const store = openStore({ file: ':memory:' });
    try {
      store.settings.set('gates.forbidBypass', true);
      const file = journal([row()]);
      assert.throws(
        () => importReviews({ store, file }),
        (error) => error.code === 'BYPASS_FORBIDDEN' && /Штатный путь: .*review_verdict/.test(error.message),
      );
      assert.deepEqual(store.reviews.list(), []);
    } finally {
      store.close();
    }
  });

  it('при выключенной ручке импорт работает как раньше', () => {
    const store = openStore({ file: ':memory:' });
    try {
      store.settings.set('gates.forbidBypass', false);
      assert.equal(importReviews({ store, file: journal([row()]) }).imported, 1);
    } finally {
      store.close();
    }
  });

  it('CLI: reviews import отказывает при включённой ручке', () => {
    const dir = tempDir();
    const file = path.join(dir, 'reviews.jsonl');
    fs.writeFileSync(file, JSON.stringify(row()) + '\n', 'utf8');
    const db = path.join(dir, '.dsh', 'orchestrator.db');
    const store = openStore({ file: db });
    try {
      store.settings.set('gates.forbidBypass', true);
    } finally {
      store.close();
    }
    const result = spawnSync(process.execPath, [CLI, 'reviews', 'import', '--file', file, '--store', db], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /обход запрещён/);
    assert.match(result.stderr, /Штатный путь: .*review_verdict/);
  });
});
