// k5887: вердикты ревью - журнал store; tasks/reviews.jsonl - импорт хвоста и явный экспорт.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { openStore } from '../store/index.mjs';
import { reviewProblems } from '../guard/lib/cycle-guard.mjs';
import { fixReviewRow, gitCommitExists, importReviews, parseReviewRows, readReviews, renderReviews } from './reviews.mjs';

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

// k6009: у вердикта ревью есть штатный путь исправления/удаления - guard не красный навсегда.
describe('k6009: правка и удаление ошибочного вердикта', () => {
  const seeded = () => {
    const store = openStore({ file: ':memory:' });
    store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
    store.cards.create({ id: 'k1', columnId: 'todo', title: 'Срез' });
    store.cards.create({ id: 'k2', columnId: 'todo', title: 'Другой' });
    return store;
  };
  const verdict = (store, card = 'k1', over = {}) => store.events.append({
    kind: 'review_verdict', cardId: card, agent: 'lead',
    payload: { verdict: 'approve', notes: 'PASS', ...over },
  });
  const audits = (store) => store.events.list({ kind: 'review_row_changed', limit: 10 });

  it('правка пустого commitRef делает вердикт зелёным для guard', () => {
    const store = seeded();
    try {
      const event = verdict(store);
      const rows = () => store.reviews.list({ card: 'k1' });
      const problems = () => reviewProblems({ reviews: rows(), commitExists: () => true });
      assert.equal(problems().length, 1);
      assert.match(problems()[0].text, /approve без коммита кодера/);

      const result = store.reviews.correct(event.id, { commitRef: 'abc1234' });
      assert.equal(result.action, 'update');
      assert.equal(rows()[0].commit, 'abc1234');
      assert.match(store.reviews.render(), /abc1234/);
      assert.deepEqual(problems(), []);

      const [audit] = audits(store);
      assert.equal(audit.cardId, 'k1');
      assert.equal(audit.payload.reviewEventId, event.id);
      assert.equal(audit.payload.card, 'k1');
      assert.equal(audit.payload.action, 'update');
      assert.equal(audit.payload.before.commit, '');
      assert.equal(audit.payload.after.commit, 'abc1234');
    } finally { store.close(); }
  });

  it('remove удаляет вердикт и сохраняет before в аудите', () => {
    const store = seeded();
    try {
      const event = verdict(store);
      const result = store.reviews.remove(event.id);
      assert.equal(result.action, 'remove');
      assert.deepEqual(store.reviews.list({ card: 'k1' }), []);
      assert.equal(store.reviews.approved('k1'), false);
      const [audit] = audits(store);
      assert.equal(audit.payload.action, 'remove');
      assert.equal(audit.payload.before.commit, '');
      assert.equal(audit.payload.after, null);
    } finally { store.close(); }
  });

  it('остальные вердикты не затронуты', () => {
    const store = seeded();
    try {
      const first = verdict(store, 'k1');
      const second = verdict(store, 'k2', { commitRef: 'def5678' });
      const secondBefore = store.events.get(second.id);
      store.reviews.correct(first.id, { commitRef: 'abc1234' });
      assert.deepEqual(store.events.get(second.id), secondBefore);
      assert.deepEqual(store.reviews.list({ card: 'k2' }).map((row) => row.commit), ['def5678']);
    } finally { store.close(); }
  });

  it('чужой вид события не правится и не удаляется', () => {
    const store = seeded();
    try {
      const stage = store.events.append({ kind: 'stage', cardId: 'k1', agent: 'coder', payload: { stage: 'implement' } });
      assert.throws(() => store.reviews.correct(stage.id, { commitRef: 'abc1234' }), /не вердикт ревью/);
      assert.throws(() => store.reviews.remove(stage.id), /не вердикт ревью/);
      assert.ok(store.events.get(stage.id));
      assert.equal(audits(store).length, 0);
    } finally { store.close(); }
  });

  it('повтор идемпотентен: unchanged без второго события аудита', () => {
    const store = seeded();
    try {
      const event = verdict(store);
      assert.equal(store.reviews.correct(event.id, { commitRef: 'abc1234' }).action, 'update');
      assert.equal(store.reviews.correct(event.id, { commitRef: 'abc1234' }).action, 'unchanged');
      assert.equal(audits(store).length, 1);
      assert.equal(store.reviews.remove(event.id).action, 'remove');
      assert.equal(store.reviews.remove(event.id).action, 'unchanged');
      assert.equal(audits(store).length, 2);
    } finally { store.close(); }
  });

  it('сервис отказывает: чужая карточка, несуществующий sha, оба аргумента', () => {
    const store = seeded();
    try {
      const event = verdict(store, 'k1');
      assert.throws(() => fixReviewRow({ store, eventId: event.id, card: 'k2', commitRef: 'abc1234', commitExists: () => true }), /принадлежит карточке k1/);
      assert.throws(() => fixReviewRow({ store, eventId: event.id, card: 'k1', commitRef: 'deadbeef', commitExists: () => false }), /нет в репозитории/);
      assert.throws(() => fixReviewRow({ store, eventId: event.id, card: 'k1' }), /нужен commitRef/);
      assert.throws(() => fixReviewRow({ store, eventId: event.id, card: 'k1', commitRef: 'abc1234', remove: true }), /вместе/);
      assert.equal(audits(store).length, 0);
      assert.equal(store.reviews.list({ card: 'k1' })[0].commit, '');
    } finally { store.close(); }
  });

  it('gitCommitExists: HEAD есть, выдуманного sha нет', () => {
    const dir = tempDir();
    const git = (...args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
    git('init', '-q');
    fs.writeFileSync(path.join(dir, 'a.txt'), 'a', 'utf8');
    git('add', 'a.txt');
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'init');
    const sha = git('rev-parse', 'HEAD').stdout.trim();
    assert.match(sha, /^[0-9a-f]{40}$/);
    assert.equal(gitCommitExists(sha, { cwd: dir }), true);
    assert.equal(gitCommitExists('deadbeef', { cwd: dir }), false);
    assert.equal(gitCommitExists('--help', { cwd: dir }), false);
  });

  it('CLI: fix правит вердикт по id события, list --json отдаёт eventId', () => {
    const dir = tempDir();
    const db = path.join(dir, '.dsh', 'orchestrator.db');
    const store = openStore({ file: db });
    let eventId;
    try {
      store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
      store.cards.create({ id: 'k1', columnId: 'todo', title: 'Срез' });
      eventId = store.events.append({ kind: 'review_verdict', cardId: 'k1', agent: 'lead', payload: { verdict: 'approve' } }).id;
    } finally { store.close(); }
    const git = (...args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
    git('init', '-q');
    fs.writeFileSync(path.join(dir, 'a.txt'), 'a', 'utf8');
    git('add', 'a.txt');
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'init');
    const sha = git('rev-parse', 'HEAD').stdout.trim();
    const cli = (...args) => spawnSync(process.execPath, [CLI, 'reviews', ...args], { cwd: dir, encoding: 'utf8' });

    const listed = cli('list', '--card', 'k1', '--json', '--store', db);
    assert.equal(listed.status, 0, listed.stderr);
    assert.equal(JSON.parse(listed.stdout)[0].eventId, eventId);

    const refused = cli('fix', '--card', 'k1', '--event', String(eventId), '--commit', 'deadbeef', '--store', db);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /нет в репозитории/);

    const fixed = cli('fix', '--card', 'k1', '--event', String(eventId), '--commit', sha, '--store', db);
    assert.equal(fixed.status, 0, fixed.stderr);
    assert.match(fixed.stdout, /исправлен вердикт: событие #\d+ · аудит #\d+/);
    const out = openStore({ file: db });
    try {
      assert.equal(out.reviews.list({ card: 'k1' })[0].commit, sha);
      assert.equal(out.events.list({ kind: 'review_row_changed' }).length, 1);
    } finally { out.close(); }
  });
});
