// k5990: дефолты флоу - тип карточки выбирает пресет, миграция store без потери значений.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import {
  DEFAULT_FLOW_PRESETS, DEFAULT_FLOW_TYPES, FLOW_PRESETS_SETTING, FLOW_TYPES_SETTING,
  isFlowSettingFilled, presetNameFor, seedFlowSettings, withFlowDefaults,
} from './flow-defaults.mjs';
import { PRESET_NAMES, preset } from './presets.mjs';
import { validateFlow } from './validate.mjs';
import { flowForCard } from '../flow-runner.mjs';
import { SEMANTIC_COLUMN_IDS } from '../store/db.mjs';
import { openStore } from '../store/index.mjs';

const typeEntry = (name) => DEFAULT_FLOW_TYPES.find((type) => type.name === name);

describe('DEFAULT_FLOW_TYPES: тип карточки -> пресет', () => {
  it('имена уникальны, пресеты известны, флаги булевы', () => {
    assert.equal(new Set(DEFAULT_FLOW_TYPES.map((type) => type.name)).size, DEFAULT_FLOW_TYPES.length);
    for (const type of DEFAULT_FLOW_TYPES) {
      assert.ok(PRESET_NAMES.includes(type.preset), type.name + ': пресет ' + type.preset + ' из реестра');
      assert.equal(typeof type.testing, 'boolean');
      assert.equal(typeof type.needsImages, 'boolean');
      assert.match(type.color, /^#[0-9A-F]{6}$/i);
    }
  });

  it('feat идёт полным циклом с testing, баг - quick, процесс - standard, мелочь - lite', () => {
    assert.deepEqual(
      [typeEntry('feat').preset, typeEntry('feat').testing],
      ['full', true],
    );
    assert.equal(typeEntry('bug').preset, 'quick');
    for (const name of ['process', 'tech', 'test']) assert.equal(typeEntry(name).preset, 'standard', name);
    for (const name of ['docs', 'ci', 'chore']) assert.equal(typeEntry(name).preset, 'lite', name);
  });

  it('дефолт действует без flow.types[]: feat - full с этапом testing', () => {
    const flow = flowForCard({ type: 'feat' }, {});
    assert.equal(flow.id, 'full');
    assert.ok(flow.stages.testing, 'у full есть testing');
    assert.equal(flowForCard({ type: 'bug' }, {}).id, 'quick');
    assert.equal(flowForCard({ type: 'docs' }, {}).id, 'lite');
    assert.equal(flowForCard({ type: 'unknown' }, {}).id, 'standard');
    assert.equal(flowForCard(null, {}).id, 'standard');
  });

  it('режим выбирается по типу: текст title/note/label не участвует', () => {
    assert.equal(presetNameFor({ type: 'bug', title: 'мелочь', label: 'lite' }, {}), 'quick');
    assert.equal(presetNameFor({ type: 'docs', title: 'баг: не работает', note: 'src/a.ts' }, {}), 'lite');
    assert.equal(presetNameFor({ type: 'process', title: 'баг' }, {}), 'standard');
    assert.equal(presetNameFor({ type: 'feat', title: 'миграция денег' }, {}), 'full');
    assert.equal(presetNameFor(null, {}), 'standard');
  });

  it('записанный список владельца сильнее дефолта целиком', () => {
    const custom = [{ name: 'feat', color: '#000000', preset: 'lite', testing: false, needsImages: false }];
    assert.equal(flowForCard({ type: 'feat' }, { 'flow.types': custom }).id, 'lite');
    // bug в списке нет - это не повод подмешивать дефолт: стандартный пресет.
    assert.equal(flowForCard({ type: 'bug' }, { 'flow.types': custom }).id, 'standard');
  });
});

describe('DEFAULT_FLOW_PRESETS: реестр пресетов движка', () => {
  it('каждый пресет - валидный флоу с этапами в колонках доски', () => {
    assert.deepEqual(DEFAULT_FLOW_PRESETS.map((entry) => entry.name), [...PRESET_NAMES]);
    for (const entry of DEFAULT_FLOW_PRESETS) {
      const stages = Object.fromEntries(entry.stages.map((stage) => [stage.id, stage]));
      const flow = { id: entry.name, start: preset(entry.name).start, stages };
      assert.deepEqual(validateFlow(flow, SEMANTIC_COLUMN_IDS), { ok: true, errors: [] }, entry.name);
    }
  });
});

describe('withFlowDefaults: чистое заполнение', () => {
  it('незаданные и пустые ключи получают дефолт, вход не меняется', () => {
    const input = { 'flow.types': [] };
    const result = withFlowDefaults(input);
    assert.equal(result[FLOW_TYPES_SETTING], DEFAULT_FLOW_TYPES);
    assert.equal(result[FLOW_PRESETS_SETTING], DEFAULT_FLOW_PRESETS);
    assert.deepEqual(input, { 'flow.types': [] });
  });

  it('непустой список владельца остаётся как есть', () => {
    const custom = [{ name: 'epic', color: '', preset: 'standard', testing: false, needsImages: true }];
    assert.deepEqual(withFlowDefaults({ [FLOW_TYPES_SETTING]: custom })[FLOW_TYPES_SETTING], custom);
  });

  it('заполненным считается только непустой массив', () => {
    assert.equal(isFlowSettingFilled([1]), true);
    for (const value of [null, undefined, [], 'flow', {}]) assert.equal(isFlowSettingFilled(value), false, String(value));
  });
});

describe('seedFlowSettings: миграция store', () => {
  it('пишет недостающие ключи, повтор ничего не пишет и не пишет события', () => {
    const store = openStore({ file: ':memory:' });
    try {
      const before = store.events.list({ limit: 100 }).length;
      const first = seedFlowSettings(store);
      assert.deepEqual(first.seeded.sort(), [FLOW_PRESETS_SETTING, FLOW_TYPES_SETTING].sort());
      assert.deepEqual(first.kept, []);
      assert.deepEqual(store.settings.get(FLOW_TYPES_SETTING), DEFAULT_FLOW_TYPES);
      assert.deepEqual(store.settings.get(FLOW_PRESETS_SETTING), DEFAULT_FLOW_PRESETS);

      const second = seedFlowSettings(store);
      assert.deepEqual(second.seeded, []);
      assert.deepEqual(second.kept.sort(), [FLOW_PRESETS_SETTING, FLOW_TYPES_SETTING].sort());
      // Инициализация дефолтов - не действие владельца: журнал не растёт.
      assert.equal(store.events.list({ limit: 100 }).length, before);
    } finally {
      store.close();
    }
  });

  it('значения владельца не перетираются', () => {
    const store = openStore({ file: ':memory:' });
    try {
      const custom = [{ name: 'epic', color: '#111111', preset: 'standard', testing: false, needsImages: false }];
      store.settings.set(FLOW_TYPES_SETTING, custom);
      const result = seedFlowSettings(store);
      assert.deepEqual(result.seeded, [FLOW_PRESETS_SETTING]);
      assert.deepEqual(result.kept, [FLOW_TYPES_SETTING]);
      assert.deepEqual(store.settings.get(FLOW_TYPES_SETTING), custom);
      assert.deepEqual(store.settings.get(FLOW_PRESETS_SETTING), DEFAULT_FLOW_PRESETS);
    } finally {
      store.close();
    }
  });

  it('незнакомое непустое значение старой БД сохраняется как есть', () => {
    const rows = new Map([[FLOW_TYPES_SETTING, { legacy: true }], [FLOW_PRESETS_SETTING, 'legacy']]);
    const legacy = {
      settings: {
        get: (key, fallback = null) => (rows.has(key) ? rows.get(key) : fallback),
        set: (key, value) => rows.set(key, value),
      },
    };
    const result = seedFlowSettings(legacy);
    assert.deepEqual(result.seeded, []);
    assert.deepEqual(result.kept, [FLOW_PRESETS_SETTING, FLOW_TYPES_SETTING]);
    assert.deepEqual(rows.get(FLOW_TYPES_SETTING), { legacy: true });
    assert.equal(rows.get(FLOW_PRESETS_SETTING), 'legacy');
  });

  it('миграция переживает переоткрытие файла и не теряет значения', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-defaults-'));
    const file = path.join(dir, 'orchestrator.db');
    try {
      const first = openStore({ file });
      seedFlowSettings(first);
      first.settings.set('board.mode', 'release');
      first.close();

      const second = openStore({ file });
      try {
        assert.deepEqual(second.settings.get(FLOW_TYPES_SETTING), DEFAULT_FLOW_TYPES);
        assert.equal(second.settings.get('board.mode'), 'release');
        assert.deepEqual(seedFlowSettings(second), { seeded: [], kept: [FLOW_PRESETS_SETTING, FLOW_TYPES_SETTING] });
      } finally {
        second.close();
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('кривой вход - TypeError до записи', () => {
    assert.throws(() => seedFlowSettings(null), /seedFlowSettings\.store/);
    assert.throws(() => seedFlowSettings({ settings: {} }), /seedFlowSettings\.store/);
  });
});
