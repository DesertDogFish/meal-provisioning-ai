// k5954: аудит настроек - у каждого ключа реестра есть вердикт и потребитель (или причина устаревания).
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';

import { SETTING_KEYS, settingSchema, settingsHealth } from './settings.mjs';
import {
  DEPRECATED_SETTINGS, SETTING_AUDIT, SETTING_AUDIT_VERDICTS, deprecatedSettingReason,
  isDeprecatedSetting, settingAudit,
} from './settings-audit.mjs';

describe('аудит реестра настроек', () => {
  it('аудит покрывает ровно все точные ключи реестра §6.6', () => {
    assert.deepEqual(Object.keys(SETTING_AUDIT).sort(), [...SETTING_KEYS].sort());
    for (const key of SETTING_KEYS) assert.notEqual(settingSchema(key), null, key);
  });

  it('у каждого ключа допустимый вердикт: действующий - с потребителем, устаревший - с причиной', () => {
    for (const key of SETTING_KEYS) {
      const entry = SETTING_AUDIT[key];
      assert.ok(SETTING_AUDIT_VERDICTS.includes(entry.verdict), key + ': вердикт ' + entry.verdict);
      if (entry.verdict === 'deprecated') {
        assert.ok(typeof entry.note === 'string' && entry.note.trim().length > 10, key + ': нет причины устаревания');
        assert.equal(deprecatedSettingReason(key), entry.note, key);
        assert.equal(isDeprecatedSetting(key), true, key);
      } else {
        assert.ok(typeof entry.consumer === 'string' && entry.consumer.trim().length > 0, key + ': нет потребителя');
        assert.equal(deprecatedSettingReason(key), null, key);
        assert.equal(isDeprecatedSetting(key), false, key);
      }
    }
    assert.equal(Object.keys(DEPRECATED_SETTINGS).length, SETTING_KEYS.filter((key) => SETTING_AUDIT[key].verdict === 'deprecated').length);
  });

  it('ключи с пространством имён покрыты аудитом, неизвестный ключ - null', () => {
    assert.equal(settingAudit('role.soul.coder').verdict, 'used');
    assert.equal(settingAudit('role.insertions.orchestrator').verdict, 'used');
    assert.equal(settingAudit('secret.api.key').verdict, 'used');
    assert.equal(settingAudit('board.nope'), null);
    assert.equal(settingAudit(''), null);
  });

  it('health-check помечает устаревший ключ и отдаёт причину', () => {
    const db = new DatabaseSync(':memory:');
    try {
      db.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL)');
      const put = db.prepare('INSERT INTO settings (key, value_json) VALUES (?, ?)');
      put.run('board.stop', 'true');
      put.run('board.theme', '"dark"');
      put.run('board.nope', '1');
      const health = settingsHealth(db);
      assert.deepEqual(health.known, ['board.stop']);
      assert.deepEqual(health.deprecated, ['board.theme']);
      assert.equal(health.deprecatedReasons['board.theme'], DEPRECATED_SETTINGS['board.theme']);
      assert.deepEqual(health.unknown.map((item) => item.key), ['board.nope']);
      assert.deepEqual(health.invalid, []);
    } finally {
      db.close();
    }
  });

  it('k5994: flow.presets действует - не устарел и у него есть потребители', () => {
    const entry = SETTING_AUDIT['flow.presets'];
    assert.equal(entry.verdict, 'used');
    for (const consumer of ['flow-defaults', 'flow-runner', 'registry', 'settings.jsx']) {
      assert.match(entry.consumer, new RegExp(consumer.replace('.', '\\.')), 'consumer: ' + consumer);
    }
    assert.equal(Object.hasOwn(DEPRECATED_SETTINGS, 'flow.presets'), false);
    assert.equal(deprecatedSettingReason('flow.presets'), null);
    assert.equal(isDeprecatedSetting('flow.presets'), false);
  });

  it('k5994: health-check не помечает flow.presets устаревшим, а проверяет значение по схеме', () => {
    const db = new DatabaseSync(':memory:');
    try {
      db.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL)');
      db.prepare('INSERT INTO settings (key, value_json) VALUES (?, ?)')
        .run('flow.presets', JSON.stringify([{ name: 'standard', stages: [] }]));
      const health = settingsHealth(db);
      assert.deepEqual(health.known, ['flow.presets']);
      assert.deepEqual(health.deprecated, []);
      assert.deepEqual(health.deprecatedReasons, {});
      assert.deepEqual(health.invalid, []);
    } finally {
      db.close();
    }
  });
});
