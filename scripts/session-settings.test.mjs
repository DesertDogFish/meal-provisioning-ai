// k5877: настройки процесса - в store; scripts/process-config.json рантайм не читает.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { openStore } from '../dsh-orchestrator/lib/store/index.mjs';
import { PROCESS_CONFIG_FILE, poolConfig, workerSettingsConfig } from '../dsh-orchestrator/lib/session-settings.mjs';

let dir = null;
let prev = null;

function inTemp() {
  prev = process.cwd();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'psettings-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
  process.chdir(dir);
  return dir;
}

function seed(settings) {
  const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
  try {
    for (const [key, value] of Object.entries(settings)) store.settings.set(key, value);
  } finally {
    store.close();
  }
}

afterEach(() => {
  if (prev) process.chdir(prev);
  if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
  prev = null;
});

describe('session-settings: store вместо process-config.json', () => {
  it('store - главный источник пула и воркеров', () => {
    inTemp();
    seed({
      'pool.models': [{ model: 'm/a', count: 3 }],
      'workers.processWipLimit': 2,
      'workers.reviewWipLimit': 3,
      'workers.reviewFirst': true,
    });
    const pool = poolConfig();
    expect(pool.source).toBe('store → pool');
    expect(JSON.parse(pool.text).models[0].count).toBe(3);
    const workers = workerSettingsConfig();
    expect(workers.source).toBe('store → workers');
    expect(JSON.parse(workers.text).processWipLimit).toBe(2);
  });

  it('файл process-config игнорируется, legacy tmp остаётся фолбэком', () => {
    inTemp();
    fs.writeFileSync(PROCESS_CONFIG_FILE, JSON.stringify({ pool: { branch: 'file' } }), 'utf8');
    expect(poolConfig().text).toBeNull();

    fs.writeFileSync('tmp/coder-pool.json', JSON.stringify({ size: 2, members: ['a', 'b'] }), 'utf8');
    expect(poolConfig().source).toMatch(/legacy tmp/);
    expect(JSON.parse(poolConfig().text).size).toBe(2);
  });

  it('ни store, ни tmp - пустой текст и подсказка про store', () => {
    inTemp();
    expect(poolConfig().text).toBeNull();
    expect(poolConfig().source).toBe('store → pool (не задан)');
    expect(workerSettingsConfig().text).toBeNull();
  });
});
