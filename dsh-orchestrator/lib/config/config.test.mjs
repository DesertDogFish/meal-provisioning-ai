// k5810: проектный конфиг бандла - дефолты пакета, проектный файл поверх legacy, импорт без потерь.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, it } from 'node:test';

import { DEFAULT_CONFIG } from './defaults.mjs';
import {
  LEGACY_CONFIG_FILE, PROJECT_CONFIG_FILE, initProjectConfig, loadProjectConfig, validateConfig,
} from './index.mjs';

const REPO = path.resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const dirs = [];

function temp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orchestrator-config-'));
  dirs.push(dir);
  return dir;
}
function write(root, file, value) {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), JSON.stringify(value, null, 2), 'utf8');
}
const read = (root, file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));

afterEach(() => {
  while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true });
});

describe('lib/config: дефолты, проект и legacy', () => {
  it('без файлов режим работает на дефолтах пакета', () => {
    const loaded = loadProjectConfig({ root: temp() });
    assert.deepEqual(loaded.config, DEFAULT_CONFIG);
    assert.deepEqual(loaded.declared, {});
    assert.deepEqual(loaded.problems, []);
  });
  it('legacy-конфиг читается как объявленный, дефолты дополняют пустые ключи', () => {
    const root = temp();
    write(root, LEGACY_CONFIG_FILE, { pool: { branch: 'dev' }, workers: { reviewWipLimit: 3 } });
    const loaded = loadProjectConfig({ root });
    assert.equal(loaded.config.pool.branch, 'dev');
    assert.equal(loaded.config.workers.reviewWipLimit, 3);
    assert.equal(loaded.config.workers.processWipLimit, DEFAULT_CONFIG.workers.processWipLimit);
  });

  it('при конфликте проектный файл сильнее legacy, остальное берётся из legacy', () => {
    const root = temp();
    write(root, LEGACY_CONFIG_FILE, { pool: { branch: 'dev', reviewMinLines: 20 }, gates: { unpushedMainMinutes: 45 } });
    write(root, PROJECT_CONFIG_FILE, { pool: { branch: 'main' } });
    const loaded = loadProjectConfig({ root });
    assert.equal(loaded.config.pool.branch, 'main');
    assert.equal(loaded.config.pool.reviewMinLines, 20);
    assert.equal(loaded.config.gates.unpushedMainMinutes, 45);
  });
  it('битый JSON не роняет чтение: дефолты и проблема в problems', () => {
    const root = temp();
    fs.writeFileSync(path.join(root, PROJECT_CONFIG_FILE), '{oops', 'utf8');
    const loaded = loadProjectConfig({ root });
    assert.deepEqual(loaded.config, DEFAULT_CONFIG);
    assert.match(loaded.problems[0].path, /\.dsh-orchestrator\.json/);
    assert.match(loaded.problems[0].message, /битый JSON/);
  });
  it('схема ловит неверные типы и значения известных ключей', () => {
    const problems = validateConfig({
      pool: { models: [{ model: 'm/x', count: 0 }], reviewMinPriority: 'urgent' },
      workers: { reviewWipLimit: -1 },
    });
    assert.deepEqual(problems.map((p) => p.path), ['pool.models', 'pool.reviewMinPriority', 'workers.reviewWipLimit']);
  });
});

describe('lib/config: одноразовый импорт', () => {
  it('реальный process-config.json импортируется без потерь', () => {
    const root = temp();
    const source = read(REPO, LEGACY_CONFIG_FILE);
    const result = initProjectConfig({ root, from: path.join(REPO, LEGACY_CONFIG_FILE) });
    assert.equal(result.ok, true);
    assert.ok(result.keys > 0);
    assert.deepEqual(read(root, PROJECT_CONFIG_FILE), source);
  });

  it('повторный init отказывает без --force, dry-run ничего не пишет', () => {
    const root = temp();
    write(root, LEGACY_CONFIG_FILE, { pool: { branch: 'dev' } });
    assert.equal(initProjectConfig({ root, dryRun: true }).ok, true);
    assert.equal(fs.existsSync(path.join(root, PROJECT_CONFIG_FILE)), false);
    assert.equal(initProjectConfig({ root }).ok, true);
    const again = initProjectConfig({ root });
    assert.equal(again.ok, false);
    assert.match(again.message, /--force/);
    assert.equal(initProjectConfig({ root, force: true }).ok, true);
  });

  it('без источника импорт отказывает, старый конфиг не трогается', () => {
    assert.match(initProjectConfig({ root: temp() }).message, /нет источника/);
    const root = temp();
    write(root, LEGACY_CONFIG_FILE, { pool: { branch: 'dev' } });
    const before = fs.readFileSync(path.join(root, LEGACY_CONFIG_FILE), 'utf8');
    assert.equal(initProjectConfig({ root }).ok, true);
    assert.equal(fs.readFileSync(path.join(root, LEGACY_CONFIG_FILE), 'utf8'), before);
  });
});
