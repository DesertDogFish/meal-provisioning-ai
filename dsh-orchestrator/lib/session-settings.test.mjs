// k5877: настройки процесса - в store; scripts/process-config.json рантайм не читает.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';

import { openStore } from './store/index.mjs';
import { PROCESS_CONFIG_FILE, poolBranch, poolConfig, workerSettingsConfig } from './session-settings.mjs';

let dir = null;

function inTemp() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'psettings-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
  return dir;
}

afterEach(() => {
  if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe('session-settings: store вместо process-config.json', () => {
  it('pool и workers приходят из store с подписью источника', () => {
    const root = inTemp();
    const store = openStore({ file: path.join(root, '.dsh', 'orchestrator.db') });
    try {
      store.settings.set('pool.models', [{ model: 'm/a', count: 2 }]);
      store.settings.set('pool.branch', 'dev');
      store.settings.set('workers.processWipLimit', 2);
      store.settings.set('workers.reviewWipLimit', 3);
      store.settings.set('workers.reviewFirst', true);
    } finally { store.close(); }
    const pool = poolConfig({ root });
    assert.equal(pool.source, 'store → pool');
    assert.equal(JSON.parse(pool.text).models[0].model, 'm/a');
    assert.equal(poolBranch({ pool: JSON.parse(pool.text) }), 'dev');
    const workers = workerSettingsConfig({ root });
    assert.equal(workers.source, 'store → workers');
    assert.equal(JSON.parse(workers.text).processWipLimit, 2);
  });

  it('файл process-config рантаймом не читается', () => {
    const root = inTemp();
    fs.writeFileSync(path.join(root, PROCESS_CONFIG_FILE), JSON.stringify({ pool: { branch: 'file' }, workers: { processWipLimit: 9 } }), 'utf8');
    assert.equal(poolConfig({ root }).text, null);
    assert.equal(workerSettingsConfig({ root }).text, null);
  });

  it('без store — пустой текст и подсказка про store', () => {
    const root = inTemp();
    assert.equal(poolConfig({ root }).text, null);
    assert.equal(poolConfig({ root }).source, 'store → pool (не задан)');
    assert.equal(workerSettingsConfig({ root }).text, null);
  });
});
