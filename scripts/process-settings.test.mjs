// Тесты реестра настроек процесса (scripts/lib/process-settings.mjs).
// k4576: заметка пула не хранится руками, а генерируется из pool.models.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

import { describe, expect, it } from 'vitest';

import { parsePool } from '../dsh-orchestrator/lib/guard/lib/coder-pool.mjs';
import { buildSettingsRows, poolNote, settingByKey } from '../dsh-orchestrator/lib/guard/lib/process-settings.mjs';
import { unpushedMainMinutesOf } from '../dsh-orchestrator/lib/push-gate.mjs';
import { reviewSettingsOf } from '../dsh-orchestrator/lib/guard/lib/review-first.mjs';
import { processSettings } from '../dsh-orchestrator/lib/guard/lib/process-budget.mjs';

const realConfig = () => JSON.parse(fs.readFileSync('scripts/process-config.json', 'utf8'));
const realBudget = () => JSON.parse(fs.readFileSync('scripts/process-budget.json', 'utf8'));

const poolInfo = (models) =>
  parsePool(JSON.stringify({ models, approvedBy: 'owner', date: '2026-12-15', worktreePolicy: 'all-coders' }));

describe('poolNote: заметка пула из pool.models', () => {
  it('состав, количества и картинки берутся из моделей', () => {
    const info = poolInfo([
      { model: 'sub/subq-savant-1.4', count: 1, supportsImages: false },
      { model: 'opencode-go/deepseek-v4.1-flash', count: 2, supportsImages: true },
    ]);
    expect(poolNote(info.pool)).toBe(
      'пул: 1 × sub/subq-savant-1.4 (без картинок) + 2 × opencode-go/deepseek-v4.1-flash (картинки) = 3 кодера и 3 ревьюера',
    );
  });

  it('смена count меняет заметку без ручной правки', () => {
    const one = poolNote(poolInfo([{ model: 'm/a', count: 1 }]).pool);
    const two = poolNote(poolInfo([{ model: 'm/a', count: 2 }]).pool);
    expect(one).toBe('пул: 1 × m/a (без картинок) = 1 кодер и 1 ревьюер');
    expect(two).toBe('пул: 2 × m/a (без картинок) = 2 кодера и 2 ревьюера');
    expect(two).not.toBe(one);
  });

  it('смена модели меняет заметку', () => {
    const a = poolNote(poolInfo([{ model: 'm/a', count: 1 }]).pool);
    const b = poolNote(poolInfo([{ model: 'm/b', count: 1 }]).pool);
    expect(a).not.toBe(b);
    expect(b).toContain('m/b');
  });

  it('старый формат models по слотам тоже даёт заметку', () => {
    const info = parsePool(JSON.stringify({
      size: 2,
      members: ['coder-1', 'coder-2'],
      models: { 'coder-1': 'sub/x', 'coder-2': 'sub/x' },
      approvedBy: 'owner',
      date: '2026-12-15',
      worktreePolicy: 'all-coders',
    }));
    expect(poolNote(info.pool)).toBe('пул: 2 × sub/x (без картинок) = 2 кодера и 2 ревьюера');
  });

  it('пустые models - честный текст, а не выдуманный состав', () => {
    expect(poolNote(parsePool('{}').pool)).toMatch(/пул не объявлен/);
  });
});

describe('реестр настроек: pool.note', () => {
  it('строка pool.note генерируется, а не читается из конфига', () => {
    const info = poolInfo([{ model: 'm/a', count: 2, supportsImages: true }]);
    const row = settingByKey(buildSettingsRows({ poolInfo: info }), 'pool.note');
    expect(row.value).toBe(poolNote(info.pool));
    expect(row.source).toMatch(/генерируется/);
  });

  it('конфиг пула не хранит заметку руками (только факты)', () => {
    expect(realConfig().pool).not.toHaveProperty('note');
  });
});

// k4699: pool.size - сумма maxWorkers, потолок задаёт владелец, а не константа платформы.
// k5737: ожидание считается из scripts/process-config.json, а не хардкодится - смена состава пула тест не ломает.
describe('реестр настроек: pool.size без потолка платформы', () => {
  const realPoolInfo = () => parsePool(JSON.stringify(realConfig().pool));
  const expectedPoolSize = () => realPoolInfo().pool.size;
  const realRows = () => buildSettingsRows({ poolInfo: realPoolInfo() });

  it('CLI --key pool.size печатает новое описание и значение из конфига', () => {
    const out = execFileSync(process.execPath, ['scripts/process-settings.mjs', '--key', 'pool.size'], { encoding: 'utf8' });
    expect(out).toContain(`pool.size = ${expectedPoolSize()}`);
    expect(out).toContain('сумма maxWorkers по моделям (предел задаёт владелец настройкой, потолка платформы нет)');
    expect(out).not.toContain('MAX_POOL');
  });

  it('pool.maxSize убран: сумму уже показывает pool.maxWorkers', () => {
    const rows = realRows();
    expect(settingByKey(rows, 'pool.maxSize')).toBeNull();
    expect(settingByKey(rows, 'pool.maxWorkers').value).toBe(expectedPoolSize());
  });
});

// k5749: значения настроек берутся из файлов конфига штатными парсерами, а не литералами в тесте:
// смена числа владельцем тест не краснит, а возврат хардкода в реестр - краснит.
describe('реестр настроек: числа из конфига, а не литералы', () => {
  const realRows = () => {
    const cfg = realConfig();
    return buildSettingsRows({
      budget: realBudget(),
      budgetPresent: true,
      workerSettings: cfg.workers ?? null,
      workerSettingsPresent: cfg.workers != null,
      gateSettings: cfg.gates ?? null,
    });
  };

  it.each(['doneLimit', 'staleMin', 'blockedMin', 'journalKeepIterations'])(
    '%s = значение из scripts/process-budget.json',
    (key) => {
      expect(settingByKey(realRows(), key).value).toBe(processSettings(realBudget())[key]);
    },
  );

  it('reviewWipLimit = значение из scripts/process-config.json → workers', () => {
    expect(settingByKey(realRows(), 'reviewWipLimit').value).toBe(reviewSettingsOf(realConfig().workers).limit);
  });

  it('gates.unpushedMainMinutes = значение из scripts/process-config.json → gates', () => {
    expect(settingByKey(realRows(), 'gates.unpushedMainMinutes').value).toBe(unpushedMainMinutesOf(realConfig().gates));
  });
});
