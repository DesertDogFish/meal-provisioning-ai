// k5175: перенос настроек store - экспорт с маскировкой секретов и импорт с планом.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { openDatabase } from '../../../dsh-orchestrator/lib/store/db.mjs';
import { createSettingsRepository, exportSettings, importSettings, SECRET_PLACEHOLDER } from '../../../dsh-orchestrator/lib/store/settings.mjs';

let dir;
let db;
let settings;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-transfer-'));
  db = openDatabase({ file: path.join(dir, 'orchestrator.db') });
  settings = createSettingsRepository(db);
});

afterEach(() => {
  db?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('exportSettings', () => {
  it('по умолчанию маскирует секреты и не выпускает их значения', () => {
    settings.set('board.mode', 'release');
    settings.set('git.token', 'ghp_super_secret_token');
    settings.set('secret.custom', 'custom-secret-value');

    const exported = exportSettings(db);

    expect(exported['board.mode']).toBe('release');
    expect(exported['git.token']).toBe(SECRET_PLACEHOLDER);
    expect(exported['secret.custom']).toBe(SECRET_PLACEHOLDER);
    const text = JSON.stringify(exported);
    expect(text).not.toContain('ghp_super_secret_token');
    expect(text).not.toContain('custom-secret-value');
  });

  it('без маскировки выгружает секреты открытым текстом', () => {
    settings.set('git.token', 'ghp_super_secret_token');

    const exported = exportSettings(db, { redacted: false });

    expect(exported['git.token']).toBe('ghp_super_secret_token');
  });

  it('не переносит маркер миграции - это производное состояние БД', () => {
    settings.set('board.mode', 'kanban');
    settings.set('migration.complete', true);

    const exported = exportSettings(db);

    expect(exported['board.mode']).toBe('kanban');
    expect(exported).not.toHaveProperty('migration.complete');
  });
});

describe('importSettings', () => {
  it('по умолчанию dry-run: печатает план «старое → новое», БД не меняется', () => {
    settings.set('board.mode', 'kanban');

    const result = importSettings(db, { 'board.mode': 'release', 'board.theme': 'dark' });

    expect(result.applied).toEqual([
      { key: 'board.mode', old: 'kanban', new: 'release' },
      { key: 'board.theme', old: null, new: 'dark' },
    ]);
    expect(result.skipped).toEqual([]);
    expect(result.unchanged).toEqual([]);
    expect(settings.get('board.mode')).toBe('kanban');
    expect(settings.has('board.theme')).toBe(false);
  });

  it('применяет план только с dryRun=false', () => {
    settings.set('board.mode', 'kanban');

    const result = importSettings(db, { 'board.mode': 'release', 'board.theme': 'dark' }, { dryRun: false });

    expect(result.applied.map((change) => change.key)).toEqual(['board.mode', 'board.theme']);
    expect(settings.get('board.mode')).toBe('release');
    expect(settings.get('board.theme')).toBe('dark');
  });

  it('повтор с теми же значениями попадает в unchanged', () => {
    settings.set('board.mode', 'kanban');

    const result = importSettings(db, { 'board.mode': 'kanban' }, { dryRun: false });

    expect(result.applied).toEqual([]);
    expect(result.unchanged).toEqual(['board.mode']);
  });

  it('неизвестный ключ - ошибка с именем и без частичных записей', () => {
    expect(() => importSettings(db, { 'board.mode': 'release', 'nope.key': 1 }, { dryRun: false }))
      .toThrow(/nope\.key/);
    expect(settings.has('board.mode')).toBe(false);
  });

  it('невалидное значение по реестру отклоняется до записи', () => {
    expect(() => importSettings(db, { 'board.mode': 'wrong' }, { dryRun: false }))
      .toThrow(/board\.mode/);
    expect(settings.has('board.mode')).toBe(false);
  });

  it('заглушка секрета не перезаписывает настоящий секрет', () => {
    settings.set('git.token', 'real-token');

    const result = importSettings(db, { 'git.token': SECRET_PLACEHOLDER }, { dryRun: false });

    expect(result.skipped).toEqual([{ key: 'git.token', reason: 'секрет не переносится заглушкой' }]);
    expect(settings.get('git.token')).toBe('real-token');
  });

  it('план не показывает значения секретов', () => {
    settings.set('git.token', 'old-secret');
    const hidden = JSON.stringify(importSettings(db, { 'git.token': 'new-secret' }));
    expect(hidden).not.toContain('old-secret');
    expect(hidden).not.toContain('new-secret');
    expect(hidden).toContain(SECRET_PLACEHOLDER);
  });
});
