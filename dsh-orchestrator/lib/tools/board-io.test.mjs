// k5823: версия формата дампа отдельна от версии схемы - старый дамп импортируется после бампа.
// Каждый тест работает на временных БД: доска проекта не трогается.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { openStore } from '../store/index.mjs';
import {
  BoardIoError, DUMP_VERSION, ERROR_CODES, SUPPORTED_DUMP_VERSIONS, createBoardIoTools,
} from './board-io.mjs';

const NOW = new Date('2026-12-18T09:00:00.000Z');

/** Источник и приёмник во временном каталоге; закрытие и уборка - в finally. */
function withStores(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-io-version-'));
  const source = openStore({ file: path.join(dir, 'source.db') });
  const target = openStore({ file: path.join(dir, 'target.db') });
  try {
    return run({ source, target, dir });
  } finally {
    source.close();
    target.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Наполнение: строки во всех таблицах дампа, включая секрет в settings. */
function seed(store) {
  store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
  store.cards.create({ id: 'k1', columnId: 'todo', title: 'Первая', createdAt: '2026-12-01T10:00:00.000Z' });
  store.cards.create({
    id: 'k2', columnId: 'todo', title: 'Дочерняя', parentId: 'k1', orderNo: 1,
    createdAt: '2026-12-02T10:00:00.000Z',
  });
  const comment = store.cards.addComment({
    cardId: 'k1', author: 'owner', source: 'human', text: 'Заметка', createdAt: '2026-12-03T10:00:00.000Z',
  });
  store.cards.ackComment(comment.id, 'coder-1', '2026-12-03T11:00:00.000Z');
  store.cards.releases.create({
    id: 'rel-1', name: 'Релиз 1', sourceBranch: 'dev', releaseBranch: 'release-1', targetBranch: 'main',
    createdAt: '2026-12-04T10:00:00.000Z',
  });
  store.cards.releases.addCheckRun({
    releaseId: 'rel-1', name: 'unit', ok: true, numbers: { passed: 3 }, durationSec: 1,
    ts: '2026-12-04T11:00:00.000Z',
  });
  store.settings.set('board.stop', true);
  store.events.append({ kind: 'tick', actor: 'system', rulesVersion: 'test-rules-1', ts: '2026-12-05T10:00:00.000Z' });
  store.measurements.add({
    cardId: 'k1', agent: 'coder-1', model: 'savant', startTs: '2026-12-05T09:00:00.000Z',
    finishTs: '2026-12-05T09:30:00.000Z', stages: [{ name: 'code', sec: 600 }], stagesSource: 'agent',
  });
}

/** Дамп store с подменённой версией формата - так выглядит файл другой эпохи. */
const exportDump = (store, version) => {
  const { dump } = createBoardIoTools({ store, actor: 'user', now: () => NOW }).boardExport();
  return { ...dump, version };
};

const writeDump = (dir, dump) => {
  const file = path.join(dir, 'dump.json');
  fs.writeFileSync(file, JSON.stringify(dump, null, 2), 'utf8');
  return file;
};

const importDump = (store, file, confirm = true) => createBoardIoTools({ store, actor: 'user', now: () => NOW })
  .boardImport({ path: file, confirm });

const errorOf = (fn) => {
  try {
    fn();
  } catch (error) {
    return error;
  }
  assert.fail('ожидалась ошибка, её нет');
};

test('дамп v5 импортируется в store v6: версия конвертируется, данные те же', () => {
  withStores(({ source, target, dir }) => {
    seed(source);
    const file = writeDump(dir, exportDump(source, 5));
    const result = importDump(target, file);
    assert.equal(result.replayed, false);
    assert.equal(result.report.ok, true);
    assert.equal(result.report.countsMatch, true);
    for (const [name, table] of Object.entries(result.report.tables)) {
      assert.equal(table.after, table.file, name);
    }
    assert.equal(target.cards.get('k1').title, 'Первая');
    assert.equal(target.cards.get('k2').parentId, 'k1');
    assert.equal(target.settings.get('board.stop'), true);
    assert.equal(target.events.list({ limit: 10 }).length, 1);
    assert.equal(target.measurements.list({ limit: 10 }).length, 1);
  });
});

test('каждая объявленная версия дампа принимается импортом', () => {
  for (const version of SUPPORTED_DUMP_VERSIONS) {
    withStores(({ source, target, dir }) => {
      seed(source);
      const file = writeDump(dir, exportDump(source, version));
      assert.equal(importDump(target, file).report.countsMatch, true, 'v' + version);
    });
  }
});

test('дамп будущей версии - отказ с перечнем поддерживаемых', () => {
  withStores(({ source, target, dir }) => {
    seed(source);
    const file = writeDump(dir, exportDump(source, DUMP_VERSION + 1));
    const error = errorOf(() => importDump(target, file));
    assert.ok(error instanceof BoardIoError);
    assert.equal(error.code, ERROR_CODES.SCHEMA_MISMATCH);
    assert.match(error.message, /не поддерживается/);
    assert.match(error.message, new RegExp('поддерживаются: ' + SUPPORTED_DUMP_VERSIONS.join(', ')));
    assert.equal(target.cards.list().length, 0);
  });
});

test('дамп версии старше поддерживаемой - отказ', () => {
  withStores(({ source, target, dir }) => {
    seed(source);
    const oldest = Math.min(...SUPPORTED_DUMP_VERSIONS);
    const file = writeDump(dir, exportDump(source, oldest - 1));
    const error = errorOf(() => importDump(target, file));
    assert.equal(error.code, ERROR_CODES.SCHEMA_MISMATCH);
    assert.match(error.message, new RegExp(String(oldest - 1)));
    assert.equal(target.cards.list().length, 0);
  });
});
