// Реестр settings: ключи, которые уже читают сервисы, обязаны приниматься set (§6.6, O.6).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { PROCESS_SETTING_KEYS, settingSchema, validateSetting } from './settings.mjs';

describe('реестр settings: ключи читателей', () => {
  it('board.stop - bool: spawn.mjs читает его с дефолтом false', () => {
    assert.deepEqual(settingSchema('board.stop'), { kind: 'boolean' });
    assert.equal(validateSetting('board.stop', true), true);
    assert.equal(validateSetting('board.stop', false), false);
    assert.throws(() => validateSetting('board.stop', 1), TypeError);
    assert.throws(() => validateSetting('board.stop', 'true'), TypeError);
  });

  it('k5924: experiments.calibrationWindow - 0 значит «вся история», 180 - предел окна', () => {
    assert.equal(validateSetting('experiments.calibrationWindow', 0), 0);
    assert.equal(validateSetting('experiments.calibrationWindow', 180), 180);
    assert.throws(() => validateSetting('experiments.calibrationWindow', 181), RangeError);
    assert.throws(() => validateSetting('experiments.calibrationWindow', -1), RangeError);
    assert.throws(() => validateSetting('experiments.calibrationWindow', 1.5), TypeError);
  });

  it('release.gitProvider - enum auto|github|manual: factory.mjs читает его с дефолтом auto', () => {
    assert.deepEqual(settingSchema('release.gitProvider'), { kind: 'enum', values: ['auto', 'github', 'manual'] });
    for (const mode of ['auto', 'github', 'manual']) assert.equal(validateSetting('release.gitProvider', mode), mode);
    assert.throws(() => validateSetting('release.gitProvider', 'gitlab'), TypeError);
    assert.throws(() => validateSetting('release.gitProvider', null), TypeError);
  });
});

describe('реестр settings: настройки процесса (k5877)', () => {
  it('каждый ключ процесса есть в реестре', () => {
    for (const key of PROCESS_SETTING_KEYS) assert.notEqual(settingSchema(key), null, key);
  });

  it('типы секций процесса: строки, числа, булевы и nullable-даты', () => {
    assert.equal(validateSetting('pool.deliverySince', '2026-12-16'), '2026-12-16');
    assert.equal(validateSetting('pool.deliverySince', null), null);
    assert.throws(() => validateSetting('pool.deliverySince', 5), TypeError);
    assert.equal(validateSetting('pool.worktreePolicy', 'all-coders'), 'all-coders');
    assert.equal(validateSetting('pool.reviewRequiredForUi', true), true);
    assert.equal(validateSetting('pool.reviewMinPriority', 'high'), 'high');
    assert.throws(() => validateSetting('pool.reviewMinPriority', 'urgent'), TypeError);
    assert.equal(validateSetting('workers.reviewWipLimit', 3), 3);
    assert.throws(() => validateSetting('workers.reviewWipLimit', 1.5), TypeError);
    assert.equal(validateSetting('gates.unpushedMainMinutes', 30), 30);
    assert.equal(validateSetting('liteWork.enabled', true), true);
    assert.equal(validateSetting('liteWork.maxFiles', 6), 6);
    assert.equal(validateSetting('ownerApprovals.since', null), null);
    assert.equal(validateSetting('ownerApprovals.since', '2026-12-19T00:00:00Z'), '2026-12-19T00:00:00Z');
    assert.throws(() => validateSetting('ownerApprovals.since', 1), TypeError);
    assert.equal(validateSetting('ownerApprovals.maxAgeHours', 24), 24);
  });
});

describe('реестр settings: flow.presets (k5994)', () => {
  it('flow.presets - непустой список {name, stages}: зеркало пресетов для панели', () => {
    const value = [{ name: 'standard', stages: [{ id: 'plan', column: 'Todo' }] }];
    assert.deepEqual(validateSetting('flow.presets', value), value);
    assert.throws(() => validateSetting('flow.presets', []), RangeError);
    assert.throws(() => validateSetting('flow.presets', 'standard'), TypeError);
    assert.throws(() => validateSetting('flow.presets', [{ name: 'standard' }]), TypeError);
    assert.throws(() => validateSetting('flow.presets', [{ stages: [] }]), TypeError);
    assert.throws(() => validateSetting('flow.presets', [{ name: '', stages: [] }]), TypeError);
  });
});
