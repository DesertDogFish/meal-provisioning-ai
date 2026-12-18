// Реестр settings: ключи, которые уже читают сервисы, обязаны приниматься set (§6.6, O.6).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { settingSchema, validateSetting } from './settings.mjs';

describe('реестр settings: ключи читателей', () => {
  it('board.stop - bool: spawn.mjs читает его с дефолтом false', () => {
    assert.deepEqual(settingSchema('board.stop'), { kind: 'boolean' });
    assert.equal(validateSetting('board.stop', true), true);
    assert.equal(validateSetting('board.stop', false), false);
    assert.throws(() => validateSetting('board.stop', 1), TypeError);
    assert.throws(() => validateSetting('board.stop', 'true'), TypeError);
  });

  it('release.gitProvider - enum auto|github|manual: factory.mjs читает его с дефолтом auto', () => {
    assert.deepEqual(settingSchema('release.gitProvider'), { kind: 'enum', values: ['auto', 'github', 'manual'] });
    for (const mode of ['auto', 'github', 'manual']) assert.equal(validateSetting('release.gitProvider', mode), mode);
    assert.throws(() => validateSetting('release.gitProvider', 'gitlab'), TypeError);
    assert.throws(() => validateSetting('release.gitProvider', null), TypeError);
  });
});
