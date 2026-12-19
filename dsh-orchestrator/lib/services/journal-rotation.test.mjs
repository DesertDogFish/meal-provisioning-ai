// Ротация журналов сервисом пакета: план, архив, идемпотентность, пути из конфига.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { rotateJournal } from './journal-rotation.mjs';

const RETRO = [
  '# Журнал улучшений',
  '',
  'шапка',
  '',
  '## Итерация 1 · k1',
  'текст 1',
  '## Итерация 2 · k2',
  'текст 2',
  '## Итерация 3 · k3',
  'текст 3',
  '## Итерация 4 · k4',
  'текст 4',
  '## Итерация 5 · k5',
  'текст 5',
  '',
].join('\n');

const NOW = new Date('2026-12-14T10:00:00.000Z');
let dir;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rotate-service-'));
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), RETRO, 'utf8');
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

const archives = () => {
  const root = path.join(dir, 'tasks', 'archive');
  return fs.existsSync(root) ? fs.readdirSync(root, { recursive: true }).map(String).filter((f) => f.endsWith('.md')) : [];
};

describe('rotateJournal', () => {
  it('по умолчанию только план: файл не меняется, архива нет', () => {
    const result = rotateJournal({ root: dir, keep: 2, now: NOW, log: () => {} });

    assert.equal(result.code, 0);
    assert.equal(result.changed, true);
    assert.equal(result.applied, false);
    assert.deepEqual(result.moved, { count: 3, first: '1', last: '3' });
    assert.equal(fs.readFileSync(path.join(dir, 'tasks', 'retro-log.md'), 'utf8'), RETRO);
    assert.deepEqual(archives(), []);
  });

  it('--apply: архив с записями, живой файл короче, повтор идемпотентен', () => {
    const applied = rotateJournal({ root: dir, keep: 2, apply: true, now: NOW, log: () => {} });

    assert.equal(applied.applied, true);
    assert.match(applied.archive, /tasks\/archive\/2026-12\/retro-log-rotated-1-3\.md/);
    const live = fs.readFileSync(path.join(dir, 'tasks', 'retro-log.md'), 'utf8');
    assert.doesNotMatch(live, /## Итерация 3/);
    assert.match(live, /## Итерация 5/);
    const [archive] = archives();
    const archiveText = fs.readFileSync(path.join(dir, 'tasks', 'archive', archive), 'utf8');
    assert.match(archiveText, /## Итерация 1/);
    assert.match(archiveText, /## Итерация 3/);
    assert.doesNotMatch(archiveText, /## Итерация 4/);

    const again = rotateJournal({ root: dir, keep: 2, apply: true, now: NOW, log: () => {} });
    assert.equal(again.changed, false);
    assert.equal(archives().length, 1, 'второй прогон не создаёт второй архив');
  });

  it('пути журналов и архива - из переданного workspace-конфига', () => {
    fs.mkdirSync(path.join(dir, 'logs', 'old'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'logs', 'retro.md'), RETRO, 'utf8');
    const paths = { retro: 'logs/retro.md', archive: 'logs/old' };

    const result = rotateJournal({ root: dir, paths, keep: 2, apply: true, now: NOW, log: () => {} });

    assert.equal(result.file, 'logs/retro.md');
    assert.match(result.archive, /^logs\/old\/2026-12\/retro-rotated-1-3\.md$/);
    assert.ok(fs.existsSync(path.join(dir, result.archive)));
    assert.doesNotMatch(fs.readFileSync(path.join(dir, 'logs', 'retro.md'), 'utf8'), /## Итерация 3/);
  });

  it('неизвестный журнал и отсутствующий файл - код 2 с причиной', () => {
    const unknown = rotateJournal({ root: dir, file: 'tasks/other.md', log: () => {} });
    assert.equal(unknown.code, 2);
    assert.match(unknown.error, /ротация поддерживается только для/);

    const missing = rotateJournal({ root: dir, file: 'tasks/metrics-raw.jsonl', log: () => {} });
    assert.equal(missing.code, 2);
    assert.match(missing.error, /не найден/);
  });
});
