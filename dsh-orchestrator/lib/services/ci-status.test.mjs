// k5887: статус CI - store; tmp/ci-status.json - только импорт/экспорт.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import { importCiStatus, parseCiStatusJson } from './ci-status.mjs';

const dirs = [];
const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-status-store-'));
  dirs.push(dir);
  return dir;
};
const statusFile = (status) => {
  const file = path.join(tempDir(), 'ci-status.json');
  fs.writeFileSync(file, JSON.stringify(status), 'utf8');
  return file;
};
const STATUS = Object.freeze({
  sha: 'abcdef1234567890', red: true, conclusion: 'failure', jobs: ['Frontend Tests'],
  at: '2026-12-19T10:00:00.000Z', runUrl: 'https://example.test/run/1',
});

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('k5887: статус CI в store', () => {
  it('JSON статуса - только объект: массив и строка отклоняются', () => {
    assert.throws(() => parseCiStatusJson('[]'), /JSON-объект/);
    assert.throws(() => parseCiStatusJson('"green"'), /JSON-объект/);
    assert.deepEqual(parseCiStatusJson(JSON.stringify(STATUS)), STATUS);
  });

  it('импорт файла: ветка аргумента важнее поля файла, повтор по ветке не копит историю', () => {
    const store = openStore({ file: ':memory:' });
    try {
      const file = statusFile({ ...STATUS, branch: 'dev' });
      const first = importCiStatus({ store, file });
      assert.equal(first.branch, 'dev');
      assert.equal(first.red, true);
      assert.deepEqual(first.jobs, ['Frontend Tests']);
      assert.equal(first.runUrl, STATUS.runUrl);

      const second = importCiStatus({ store, file });
      assert.deepEqual(second, first);

      const other = importCiStatus({ store, file, branch: 'main' });
      assert.equal(other.branch, 'main');
      assert.equal(store.ciStatus.get('dev').branch, 'dev');
    } finally {
      store.close();
    }
  });

  it('файл без ветки попадает в ветку цикла: один ключ у всех worktree', () => {
    const store = openStore({ file: ':memory:' });
    try {
      const status = importCiStatus({ store, file: statusFile(STATUS), branch: 'dev' });
      assert.equal(status.branch, 'dev');
      assert.equal(store.ciStatus.get('dev').sha, STATUS.sha);
    } finally {
      store.close();
    }
  });

  it('импорт без открытого store - понятная ошибка, а не молчание', () => {
    assert.throws(() => importCiStatus({ file: statusFile(STATUS) }), /нужен открытый store/);
  });
});
