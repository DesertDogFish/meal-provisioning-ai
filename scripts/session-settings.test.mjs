// process-14.12: настройки процесса — в отслеживаемом scripts/process-config.json, tmp — только legacy-фолбэк.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { PROCESS_CONFIG_FILE, poolConfig, workerSettingsConfig } from './lib/session-settings.mjs';

let dir = null;
let prev = null;

function inTemp() {
  prev = process.cwd();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'psettings-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
  process.chdir(dir);
}

afterEach(() => {
  if (prev) process.chdir(prev);
  if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
  prev = null;
});

describe('session-settings: process-config.json вместо tmp', () => {
  it('отслеживаемый конфиг — главный источник пула и воркеров', () => {
    inTemp();
    fs.writeFileSync(PROCESS_CONFIG_FILE, JSON.stringify({
      pool: { size: 3, members: ['coder-1', 'coder-2', 'coder-3'], models: { 'coder-1': 'm/a' } },
      workers: { processWipLimit: 2, reviewWipLimit: 3, reviewFirst: true },
    }), 'utf8');
    const pool = poolConfig();
    expect(pool.source).toBe('scripts/process-config.json → pool');
    expect(JSON.parse(pool.text).size).toBe(3);
    const workers = workerSettingsConfig();
    expect(workers.source).toBe('scripts/process-config.json → workers');
    expect(JSON.parse(workers.text).processWipLimit).toBe(2);
  });

  it('конфиг сильнее legacy tmp; без конфига остаётся legacy-фолбэк на tmp', () => {
    inTemp();
    fs.writeFileSync('tmp/coder-pool.json', JSON.stringify({ size: 2, members: ['a', 'b'] }), 'utf8');
    fs.writeFileSync('tmp/worker-settings.json', JSON.stringify({ processWipLimit: 1 }), 'utf8');
    expect(poolConfig().source).toMatch(/legacy tmp/);
    expect(JSON.parse(poolConfig().text).size).toBe(2);

    fs.writeFileSync(PROCESS_CONFIG_FILE, JSON.stringify({ pool: { size: 3, members: ['coder-1'] } }), 'utf8');
    expect(poolConfig().source).toBe('scripts/process-config.json → pool');
    expect(JSON.parse(poolConfig().text).size).toBe(3);
    // workers не заданы в конфиге → legacy tmp остаётся
    expect(workerSettingsConfig().source).toMatch(/legacy tmp/);
  });

  it('ни конфига, ни tmp — пустой текст и понятный источник-подсказка', () => {
    inTemp();
    expect(poolConfig().text).toBeNull();
    expect(poolConfig().source).toMatch(/process-config\.json → pool/);
    expect(workerSettingsConfig().text).toBeNull();
  });
});
