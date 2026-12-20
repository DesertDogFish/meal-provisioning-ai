// k5191: миграция устаревших ключей settings по карте переименований.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { nowIso, openDatabase } from '../../../dsh-orchestrator/lib/store/db.mjs';
import { createSettingsRepository, migrateSettings, SETTINGS_RENAME_MAP } from '../../../dsh-orchestrator/lib/store/settings.mjs';

let dir;
let db;
let settings;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-rename-'));
  db = openDatabase({ file: path.join(dir, 'orchestrator.db') });
  settings = createSettingsRepository(db);
});

afterEach(() => {
  db?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

/**
 * Устаревший ключ уже не проходит реестр, поэтому settings.set его не примет:
 * кладём строку прямо в таблицу - как её оставила старая версия кода.
 */
function seedLegacy(key, value) {
  db.prepare('INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)')
    .run(key, JSON.stringify(value), nowIso());
}

describe('migrateSettings', () => {
  it('переименовывает устаревший ключ с валидацией по реестру', () => {
    seedLegacy('retention.eventsDays', 180);

    const result = migrateSettings(db, { renameMap: { 'retention.eventsDays': 'storage.eventsDays' } });

    expect(result).toEqual({ renamed: [{ from: 'retention.eventsDays', to: 'storage.eventsDays' }], skipped: [] });
    expect(settings.has('retention.eventsDays')).toBe(false);
    expect(settings.get('storage.eventsDays')).toBe(180);
  });

  it('новый ключ уже есть: старый удаляется с причиной duplicate, значение нового не меняется', () => {
    seedLegacy('pool.reviewWipLimit', 5);
    settings.set('review.wipLimit', 2);

    const result = migrateSettings(db, { renameMap: { 'pool.reviewWipLimit': 'review.wipLimit' } });

    expect(result.renamed).toEqual([]);
    expect(result.skipped).toEqual([{ from: 'pool.reviewWipLimit', reason: 'duplicate' }]);
    expect(settings.has('pool.reviewWipLimit')).toBe(false);
    expect(settings.get('review.wipLimit')).toBe(2);
  });

  it('невалидное значение: старый ключ остаётся, причина invalid', () => {
    seedLegacy('metrics.calibrationWindow', 'вчера');

    const result = migrateSettings(db, { renameMap: { 'metrics.calibrationWindow': 'experiments.calibrationWindow' } });

    expect(result.renamed).toEqual([]);
    expect(result.skipped).toEqual([{ from: 'metrics.calibrationWindow', reason: 'invalid' }]);
    expect(settings.has('metrics.calibrationWindow')).toBe(true);
    expect(settings.has('experiments.calibrationWindow')).toBe(false);
  });

  it('идемпотентно: повтор даёт 0 изменений', () => {
    seedLegacy('retention.measurementDays', 365);
    const renameMap = { 'retention.measurementDays': 'storage.measurementDays' };

    expect(migrateSettings(db, { renameMap }).renamed).toHaveLength(1);
    expect(migrateSettings(db, { renameMap })).toEqual({ renamed: [], skipped: [] });
    expect(settings.get('storage.measurementDays')).toBe(365);
  });

  it('неизвестный ключ не трогается: карта его не знает', () => {
    seedLegacy('legacy.mystery', { a: 1 });

    const result = migrateSettings(db, { renameMap: SETTINGS_RENAME_MAP });

    expect(result).toEqual({ renamed: [], skipped: [] });
    expect(settings.get('legacy.mystery')).toEqual({ a: 1 });
  });

  it('карта известных переименований переносит все пары разом', () => {
    seedLegacy('retention.eventsDays', 30);
    seedLegacy('retention.measurementDays', 90);
    seedLegacy('metrics.calibrationWindow', 14);
    seedLegacy('pool.reviewWipLimit', 3);

    const result = migrateSettings(db);

    expect(result.renamed).toHaveLength(4);
    expect(result.skipped).toEqual([]);
    expect(settings.get('storage.eventsDays')).toBe(30);
    expect(settings.get('storage.measurementDays')).toBe(90);
    expect(settings.get('experiments.calibrationWindow')).toBe(14);
    expect(settings.get('review.wipLimit')).toBe(3);
  });

  it('одна транзакция: сбой записи откатывает все переименования', () => {
    seedLegacy('a.legacy', 'kanban');
    seedLegacy('b.legacy', 30);
    db.exec("CREATE TRIGGER no_storage_events BEFORE INSERT ON settings WHEN NEW.key = 'storage.eventsDays' "
      + "BEGIN SELECT RAISE(ABORT, 'тест: сбой записи'); END");

    expect(() => migrateSettings(db, {
      renameMap: { 'a.legacy': 'board.mode', 'b.legacy': 'storage.eventsDays' },
    })).toThrow(/сбой записи/);

    expect(settings.has('a.legacy')).toBe(true);
    expect(settings.has('board.mode')).toBe(false);
    expect(settings.has('b.legacy')).toBe(true);
    expect(settings.has('storage.eventsDays')).toBe(false);
  });

  it('dryRun строит план и ничего не пишет', () => {
    seedLegacy('retention.eventsDays', 180);

    const result = migrateSettings(db, {
      renameMap: { 'retention.eventsDays': 'storage.eventsDays' },
      dryRun: true,
    });

    expect(result.renamed).toEqual([{ from: 'retention.eventsDays', to: 'storage.eventsDays' }]);
    expect(settings.has('retention.eventsDays')).toBe(true);
    expect(settings.has('storage.eventsDays')).toBe(false);
  });
});
