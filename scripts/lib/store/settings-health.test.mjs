// k5184: health-check реестра настроек - классификация ключей БД без падений и без правок.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openDatabase } from '../../../dsh-orchestrator/lib/store/db.mjs';
import { createSettingsRepository, settingsHealth } from '../../../dsh-orchestrator/lib/store/settings.mjs';

let dir;
let db;
let settings;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-health-'));
  db = openDatabase({ file: path.join(dir, 'orchestrator.db') });
  settings = createSettingsRepository(db);
});

afterEach(() => {
  db?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** Сырая запись: set валидирует, а health должен переживать именно испорченные строки БД. */
function insertRaw(key, valueJson) {
  db.prepare('INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)')
    .run(key, valueJson, '2026-12-18T00:00:00.000Z');
}

describe('settingsHealth', () => {
  it('пустая БД: все категории пусты', () => {
    expect(settingsHealth(db)).toEqual({ known: [], unknown: [], deprecated: [], invalid: [] });
  });

  it('чистая БД: валидные ключи реестра попадают в known, БД не меняется', () => {
    settings.set('board.mode', 'release');
    settings.set('review.wipLimit', 3);
    const before = settings.all();

    const health = settingsHealth(db);

    expect(health).toEqual({ known: ['board.mode', 'review.wipLimit'], unknown: [], deprecated: [], invalid: [] });
    expect(settings.all()).toEqual(before);
  });

  it('неизвестный ключ не роняет проверку и попадает в unknown с превью значения', () => {
    settings.set('board.mode', 'kanban');
    insertRaw('legacy.flag', 'true');
    insertRaw('legacy.token', JSON.stringify('plain-secret'));

    const health = settingsHealth(db);

    expect(health.known).toEqual(['board.mode']);
    expect(health.unknown).toEqual([
      { key: 'legacy.flag', valuePreview: 'true' },
      { key: 'legacy.token', valuePreview: '<secret>' },
    ]);
    expect(health.invalid).toEqual([]);
  });

  it('невалидное значение реестрового ключа попадает в invalid с текстом ошибки', () => {
    insertRaw('review.wipLimit', '0');
    insertRaw('board.mode', JSON.stringify('wrong'));
    insertRaw('board.theme', '{not json');

    const health = settingsHealth(db);

    expect(health.known).toEqual([]);
    expect(health.invalid.map((item) => item.key)).toEqual(['board.mode', 'board.theme', 'review.wipLimit']);
    expect(health.invalid[0].error).toMatch(/settings\.board\.mode/);
    expect(health.invalid[1].error).toMatch(/не JSON/);
    expect(health.invalid[2].error).toMatch(/settings\.review\.wipLimit/);
  });

  it('ключ, помеченный устаревшим, попадает в deprecated, а не в known', () => {
    settings.set('agentCannotChangeSettings', true);

    const health = settingsHealth(db);

    expect(health.deprecated).toEqual(['agentCannotChangeSettings']);
    expect(health.known).toEqual([]);
    expect(health.invalid).toEqual([]);
  });
});
