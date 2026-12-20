import { describe, expect, it } from 'vitest';

import { DEFAULT_POOL, maxWorkersOf, parsePool, poolImageModels, poolLine, poolLoad, poolModelLoad, poolModelMix, poolShortfall, poolSizeOf, poolSlotForAgent, shortfallJustification } from '../dsh-orchestrator/lib/guard/lib/coder-pool.mjs';

const NOW = new Date('2026-12-12T12:00:00Z');
const valid = JSON.stringify({ size: 2, members: ['coder-a', 'coder-b'], reviewer: 1, approvedBy: 'владелец', date: '2026-12-12', worktreePolicy: 'all-coders', midSessionChange: { allowed: true, requiresApproval: 'owner' } });

describe('coder-pool: пул кодеров как файл сессии', () => {
  it('файла нет: дефолт 2, «не объявлен», без проблем', () => {
    for (const text of [null, '', '   ']) {
      const r = parsePool(text);
      expect(r.declared).toBe(false);
      expect(r.pool.size).toBe(DEFAULT_POOL.size);
      expect(r.problems).toEqual([]);
    }
  });

  it('кривой JSON: дефолт 2 и причина, а не падение', () => {
    const r = parsePool('{oops');
    expect(r.declared).toBe(false);
    expect(r.pool.size).toBe(2);
    expect(r.problems[0]).toMatch(/не разобран/);
  });

  it('валидный файл: состав и автор прочитаны', () => {
    const r = parsePool(valid);
    expect(r.declared).toBe(true);
    expect(r.pool).toMatchObject({ size: 2, members: ['coder-a', 'coder-b'], approvedBy: 'владелец', date: '2026-12-12' });
    expect(r.problems).toEqual([]);
  });

  it('models: объявленные модели слотов читаются; отсутствующая модель — проблема', () => {
    const withModels = parsePool(JSON.stringify({
      size: 3, members: ['coder-1', 'coder-2', 'coder-3'],
      models: { 'coder-1': 'sub/subq-savant-1.4', 'coder-2': 'sub/subq-savant-1.4', 'coder-3': 'opencode-go/deepseek-v4.1-flash' },
      reviewer: 1, approvedBy: 'owner', date: '2026-12-14', worktreePolicy: 'all-coders',
    }));
    expect(withModels.pool.models['coder-3']).toBe('opencode-go/deepseek-v4.1-flash');
    expect(withModels.problems).toEqual([]);
    const missing = parsePool(JSON.stringify({ ...JSON.parse(valid), models: { 'coder-a': 'm/x' } }));
    expect(missing.problems.join(' ')).toMatch(/coder-b.*не объявлена модель/);
  });

  it('модели с количествами: 1×1 = 1 кодер + 1 ревьюер, ×2 = 2+2, две модели ×1 = 2+2', () => {
    const cfg = (models) => JSON.stringify({ models, approvedBy: 'owner', date: '2026-12-15', worktreePolicy: 'all-coders' });
    const one = parsePool(cfg([{ model: 'm/a', count: 1 }]));
    expect(one.problems).toEqual([]);
    expect(one.pool).toMatchObject({ size: 1, reviewer: 1, members: ['coder-1'], models: { 'coder-1': 'm/a' } });
    const two = parsePool(cfg([{ model: 'm/a', count: 2 }]));
    expect(two.pool).toMatchObject({ size: 2, reviewer: 2, members: ['coder-1', 'coder-2'], models: { 'coder-1': 'm/a', 'coder-2': 'm/a' } });
    expect(two.pool.modelUnits).toEqual([{ model: 'm/a', count: 2, maxWorkers: 2, supportsImages: false }]);
    const mixed = parsePool(cfg([{ model: 'm/a', count: 1, supportsImages: true }, { model: 'm/b', count: 1 }]));
    expect(mixed.pool).toMatchObject({ size: 2, reviewer: 2, members: ['coder-1', 'coder-2'], models: { 'coder-1': 'm/a', 'coder-2': 'm/b' } });
    expect(poolImageModels(mixed.pool)).toEqual(['m/a']);
    expect(poolLine(mixed)).toContain('ветка: main');
  });

  it('дополнение владельца: supportsImages, reviewRequiredForUi (по умолчанию вкл), uiCardsOnlyForImageModels, reviewMinPriority', () => {
    const base = { models: [{ model: 'm/a', count: 1, supportsImages: true }], approvedBy: 'owner', date: '2026-12-15', worktreePolicy: 'all-coders' };
    const def = parsePool(JSON.stringify(base)).pool;
    expect(def.reviewRequiredForUi).toBe(true);
    expect(def.uiCardsOnlyForImageModels).toBe(true);
    expect(def.reviewMinPriority).toBe('high');
    const off = parsePool(JSON.stringify({ ...base, reviewRequiredForUi: false, uiCardsOnlyForImageModels: false, reviewMinPriority: 'medium' })).pool;
    expect(off).toMatchObject({ reviewRequiredForUi: false, uiCardsOnlyForImageModels: false, reviewMinPriority: 'medium' });
    const bad = parsePool(JSON.stringify({ ...base, reviewMinPriority: 'urgent' }));
    expect(bad.problems.join(' ')).toMatch(/reviewMinPriority/);
    expect(bad.pool.reviewMinPriority).toBe('high');
  });

  it('poolSlotForAgent: суффикс запуска не ломает слот', () => {
    expect(poolSlotForAgent('coder-3b', ['coder-1', 'coder-2', 'coder-3'])).toBe('coder-3');
    expect(poolSlotForAgent('coder-1p', ['coder-1', 'coder-2'])).toBe('coder-1');
    expect(poolSlotForAgent('review-1', ['coder-1'])).toBeNull();
  });

  it('k4614 #15: числовой суффикс TTL-пересоздания не выбивает агента из пула', () => {
    expect(poolSlotForAgent('coder-2d-2', ['coder-1', 'coder-2', 'coder-3'])).toBe('coder-2');
    expect(poolSlotForAgent('coder-2d-2', ['coder-2d'])).toBe('coder-2d');
    expect(poolSlotForAgent('coder-1-2', ['coder-1'])).toBe('coder-1');
  });

  it('k3670: смесь моделей пула и занятость по факту модели, а не по имени агента', () => {
    const pool = parsePool(JSON.stringify({
      size: 3, members: ['coder-1', 'coder-2', 'coder-3'],
      models: { 'coder-1': 'sub/subq-savant-1.4', 'coder-2': 'sub/subq-savant-1.4', 'coder-3': 'opencode-go/deepseek-v4.1-flash' },
      reviewer: 1, approvedBy: 'owner', date: '2026-12-15', worktreePolicy: 'all-coders',
    })).pool;
    expect(poolModelMix(pool)).toMatchObject([
      { model: 'sub/subq-savant-1.4', declared: 2, slots: ['coder-1', 'coder-2'] },
      { model: 'opencode-go/deepseek-v4.1-flash', declared: 1, slots: ['coder-3'] },
    ]);
    const load = poolModelLoad({
      pool,
      active: [
        { agent: 'coder-2aa', model: 'sub/subq-savant-1.4' },
        { agent: 'coder-2bb', model: 'sub/subq-savant-1.4' },
      ],
    });
    expect(load.line).toBe('смесь моделей: sub/subq-savant-1.4 2/2, opencode-go/deepseek-v4.1-flash 0/1');
    expect(load.freeModels).toEqual(['opencode-go/deepseek-v4.1-flash']);
    expect(load.freeLine).toBe('свободен слот на opencode-go/deepseek-v4.1-flash');
    const over = poolModelLoad({
      pool,
      active: [
        { agent: 'coder-1', model: 'sub/subq-savant-1.4' },
        { agent: 'coder-2', model: 'sub/subq-savant-1.4' },
        { agent: 'coder-3', model: 'sub/subq-savant-1.4' },
      ],
    });
    expect(over.rows[0]).toMatchObject({ busy: 3, declared: 2, free: 0 });
    const foreign = poolModelLoad({ pool, active: [{ agent: 'coder-1', model: 'other/model' }] });
    expect(foreign.undeclared).toEqual([{ agent: 'coder-1', model: 'other/model' }]);
    const reviewer = poolModelLoad({ pool, active: [{ agent: 'review-1', role: 'reviewer', model: 'sub/subq-savant-1.4' }] });
    expect(reviewer.total).toBe(0);
    expect(poolModelMix({ ...DEFAULT_POOL })).toEqual([]);
  });

  it('k4670: maxWorkers по моделям - дефолт count, 0 = только ревью, WIP = сумма', () => {
    const cfg = (models) => JSON.stringify({ models, approvedBy: 'owner', date: '2026-12-17', worktreePolicy: 'all-coders' });
    const def = parsePool(cfg([{ model: 'm/a', count: 2 }, { model: 'm/b', count: 1 }]));
    expect(def.problems).toEqual([]);
    expect(def.pool.modelUnits.map((u) => maxWorkersOf(u))).toEqual([2, 1]);
    // WIP кодеров (pool.size) - сумма maxWorkers, а не сумма count
    expect(def.pool.size).toBe(3);
    const limited = parsePool(cfg([{ model: 'm/a', count: 2, maxWorkers: 1 }, { model: 'm/b', count: 1, maxWorkers: 0 }]));
    expect(limited.problems).toEqual([]);
    expect(limited.pool.size).toBe(1);
    // names-слоты остаются: members по count, но свободных не больше WIP
    expect(limited.pool.members).toHaveLength(3);
    expect(poolLoad({ pool: limited.pool, active: [] }).free).toHaveLength(1);
    // count остаётся штуками модели: ревьюеров maxWorkers не режет
    expect(limited.pool.reviewer).toBe(3);
    // модель с maxWorkers 0 не даёт места кодеру: занятость по модели упирается в 0
    const load = poolModelLoad({ pool: limited.pool, active: [{ agent: 'coder-x', model: 'm/b' }] });
    expect(load.rows.find((row) => row.model === 'm/b')).toMatchObject({ declared: 0, busy: 1, free: 0 });
    expect(load.freeModels).toEqual(['m/a']);
    // невалидный maxWorkers - замечание, значение падает на count
    const bad = parsePool(cfg([{ model: 'm/a', count: 1, maxWorkers: -1 }]));
    expect(bad.problems.join(' ')).toMatch(/maxWorkers/);
    expect(maxWorkersOf(bad.pool.modelUnits[0])).toBe(1);
  });

  it('k4691: предел задают числа - 7 кодеров из трёх моделей суммируются', () => {
    const info = parsePool(JSON.stringify({
      models: [
        { model: 'm/a', count: 3, maxWorkers: 3 },
        { model: 'm/b', count: 1, maxWorkers: 1 },
        { model: 'm/c', count: 3, maxWorkers: 3 },
      ],
      approvedBy: 'owner', date: '2026-12-17', worktreePolicy: 'all-coders',
    }));
    expect(info.problems).toEqual([]);
    expect(info.pool.size).toBe(7);
    expect(info.pool.members).toHaveLength(7);
    expect(info.pool.reviewer).toBe(7);
  });

  it('k4691: maxWorkers 0 - модель только ревьюит и в WIP кодеров не входит', () => {
    const info = parsePool(JSON.stringify({
      models: [{ model: 'm/a', count: 2, maxWorkers: 2 }, { model: 'm/b', count: 2, maxWorkers: 0 }],
      approvedBy: 'owner', date: '2026-12-17', worktreePolicy: 'all-coders',
    }));
    expect(info.pool.size).toBe(2); // 2 + 0, а не 4
    expect(poolModelLoad({ pool: info.pool, active: [] }).rows.find((r) => r.model === 'm/b')).toMatchObject({ declared: 0, free: 0 });
    expect(poolShortfall({ pool: info.pool, activeCoders: 2 }).short).toBe(false);
  });

  it('k4691: пустой состав или сумма 0 - дефолт 1', () => {
    expect(poolSizeOf([])).toBe(1);
    expect(poolSizeOf([{ model: 'm/a', count: 1, maxWorkers: 0 }])).toBe(1);
    const empty = parsePool(JSON.stringify({ models: [], approvedBy: 'owner', date: '2026-12-17', worktreePolicy: 'all-coders' }));
    expect(empty.pool.size).toBe(1);
    expect(empty.problems.join(' ')).toMatch(/ни одной штуки/);
  });

  it('k4691: большая сумма - предупреждение про ресурсы, а не отказ', () => {
    const models = [
      { model: 'm/a', count: 5, maxWorkers: 5 },
      { model: 'm/b', count: 4, maxWorkers: 4 },
      { model: 'm/c', count: 4, maxWorkers: 4 },
    ];
    const cfg = JSON.stringify({ models, approvedBy: 'owner', date: '2026-12-17', worktreePolicy: 'all-coders' });
    const warned = parsePool(cfg, { maxWorkersWarn: 12 });
    expect(warned.problems).toEqual([]);
    expect(warned.pool.size).toBe(13);
    expect(warned.warnings.join(' ')).toMatch(/ресурсы машины/);
    expect(poolLine(warned)).toContain('⚠');
    // порог - настройка, а не константа: 20 убирает предупреждение
    expect(parsePool(cfg, { maxWorkersWarn: 20 }).warnings).toEqual([]);
  });

  it('k4670: нехватка кодеров считается до WIP, а не до слотов', () => {
    const info = parsePool(JSON.stringify({ models: [{ model: 'm/a', count: 2, maxWorkers: 1 }], approvedBy: 'owner', date: '2026-12-17', worktreePolicy: 'all-coders' }));
    expect(poolShortfall({ pool: info.pool, activeCoders: 1 })).toMatchObject({ short: false, size: 1 });
    expect(poolShortfall({ pool: info.pool, activeCoders: 0 })).toMatchObject({ short: true, free: 1 });
  });

  it('k4670: модель с maxWorkers 0 не получает UI-кодеров, даже если умеет картинки', () => {
    const info = parsePool(JSON.stringify({
      models: [{ model: 'm/img', count: 1, maxWorkers: 0, supportsImages: true }, { model: 'm/plain', count: 1 }],
      approvedBy: 'owner', date: '2026-12-17', worktreePolicy: 'all-coders',
    }));
    expect(poolImageModels(info.pool)).toEqual([]);
  });

  it('k4691: размер больше не зажимается потолком (MAX_POOL отменён)', () => {
    const big = parsePool(JSON.stringify({ ...JSON.parse(valid), size: 9 }));
    expect(big.pool.size).toBe(9);
    expect(big.problems).toEqual([]);
    const zero = parsePool(JSON.stringify({ ...JSON.parse(valid), size: 0 }));
    expect(zero.pool.size).toBe(2);
    expect(zero.problems.join(' ')).toMatch(/>= 1/);
  });

  it('нет members/approvedBy/date/worktreePolicy: четыре замечания', () => {
    const r = parsePool(JSON.stringify({ size: 2 }));
    expect(r.problems).toHaveLength(4);
    expect(r.problems.join(' ')).toMatch(/members/);
    expect(r.problems.join(' ')).toMatch(/approvedBy/);
    expect(r.problems.join(' ')).toMatch(/date/);
    expect(r.problems.join(' ')).toMatch(/worktreePolicy/);
  });

  it('нехватка кодеров: без обоснования - замечание, с будущим обоснованием - снято', () => {
    const base = { pool: { ...DEFAULT_POOL, size: 2 }, activeCoders: 1, now: NOW };
    expect(poolShortfall(base)).toMatchObject({ short: true, justified: false });
    const justified = poolShortfall({ ...base, retroText: '## Итерация 9 · k1\nпростой обоснован до 2027-01-01T00:00:00Z: нет подходящей карточки (заблокирована: ждём ответа владельца)\n' });
    expect(justified).toMatchObject({ short: true, justified: true });
    expect(justified.reason).toContain('нет подходящей карточки');
    const expired = poolShortfall({ ...base, retroText: '## Итерация 9 · k1\nпростой обоснован до 2026-01-01T00:00:00Z: нет подходящей карточки (заблокирована: старое)\n' });
    expect(expired.justified).toBe(false);
    expect(expired.problem).toMatch(/срок/);
    expect(poolShortfall({ ...base, activeCoders: 2 })).toMatchObject({ short: false });
  });

  it('k2529: общий текст «устал/дорого» не снимает простой, а «нет подходящей» с причиной - снимает', () => {
    const base = { pool: { ...DEFAULT_POOL, size: 2 }, activeCoders: 1, now: NOW };
    const general = poolShortfall({ ...base, retroText: '## Итерация 9 · k1\nпростой обоснован до 2027-01-01T00:00:00Z: устал, дорого\n' });
    expect(general.justified).toBe(false);
    expect(general.problem).toMatch(/нет подходящей/);
    for (const reason of [
      'нет подходящей карточки (нет файла: k1 без tasks/*.md)',
      'нет подходящей карточки (заблокирована: k2 ждёт ответа владельца)',
      'нет подходящей карточки (пересечение файлов: k3 трогает src/a.ts, он занят карточкой k4 в Review)',
    ]) {
      const r = poolShortfall({ ...base, retroText: '## Итерация 9 · k1\nпростой обоснован до 2027-01-01T00:00:00Z: ' + reason + '\n' });
      expect(r.justified, reason).toBe(true);
      expect(r.category, reason).toBeTruthy();
    }
  });

  it('k2529: «нет подходящей» без категории или без причины - не обоснование', () => {
    const base = { pool: { ...DEFAULT_POOL, size: 2 }, activeCoders: 1, now: NOW };
    const noCategory = poolShortfall({ ...base, retroText: '## Итерация 9 · k1\nпростой обоснован до 2027-01-01T00:00:00Z: нет подходящей карточки\n' });
    expect(noCategory.justified).toBe(false);
    expect(noCategory.problem).toMatch(/не указана причина/);
    const noDetail = poolShortfall({ ...base, retroText: '## Итерация 9 · k1\nпростой обоснован до 2027-01-01T00:00:00Z: нет подходящей карточки (заблокирована)\n' });
    expect(noDetail.justified).toBe(false);
    expect(noDetail.problem).toMatch(/нет причины/);
  });

  it('k2529: загрузка пула - «занято X из Y» и свободные слоты', () => {
    const pool = { ...DEFAULT_POOL, size: 2, members: ['coder-1', 'coder-2'] };
    expect(poolLoad({ pool, active: ['coder-1'] })).toMatchObject({ busy: 1, size: 2, free: ['coder-2'], line: 'пул: занято 1 из 2' });
    expect(poolLoad({ pool, active: ['coder-1', 'coder-2'] })).toMatchObject({ busy: 2, free: [], freeLine: 'свободных слотов нет' });
    expect(poolLoad({ pool: { ...DEFAULT_POOL, size: 2, members: [] }, active: [] }).freeLine).toMatch(/слот 1, слот 2/);
  });

  it('пул по слотам: суффикс агента не занимает второй слот, агент вне пула — отдельной строкой', () => {
    const pool = { ...DEFAULT_POOL, size: 2, members: ['coder-1', 'coder-2'] };
    const sameSlot = poolLoad({ pool, active: ['coder-1', 'coder-1x'] });
    expect(sameSlot).toMatchObject({ busy: 1, free: ['coder-2'], outside: [] });
    expect(sameSlot.busy + sameSlot.free.length).toBe(pool.size);
    const outside = poolLoad({ pool, active: ['coder-1', 'lead'] });
    expect(outside).toMatchObject({ busy: 1, free: ['coder-2'], outside: ['lead'], outsideLine: 'вне пула: lead' });
    expect(outside.busy + outside.free.length).toBe(pool.size);
  });

  it('обоснование читается только из последней итерации', () => {
    const retro = '## Итерация 8 · k1\nпростой обоснован до 2027-01-01T00:00:00Z: старое\n## Итерация 9 · k2\nвсё хорошо\n';
    expect(shortfallJustification(retro, NOW).justified).toBe(false);
  });

  it('строка отчёта: объявленный пул с составом и смесью моделей, дефолт - с предупреждением', () => {
    expect(poolLine({ pool: { ...DEFAULT_POOL, members: ['a', 'b'] }, declared: true })).toContain('(a, b)');
    expect(poolLine({})).toMatch(/не объявлен/);
    const modeled = parsePool(JSON.stringify({
      size: 3, members: ['coder-1', 'coder-2', 'coder-3'],
      models: { 'coder-1': 'm/savant', 'coder-2': 'm/savant', 'coder-3': 'm/deepseek' },
      reviewer: 1, approvedBy: 'owner', date: '2026-12-15', worktreePolicy: 'all-coders',
    }));
    expect(poolLine(modeled)).toContain('смесь: m/savant ×2, m/deepseek ×1');
  });

  it('смена состава посреди сессии: только с отметкой согласования владельца', () => {
    const approved = parsePool(valid);
    expect(approved.problems).toEqual([]);
    expect(approved.pool.midSessionChange).toMatchObject({ allowed: true, requiresApproval: 'owner' });
    expect(poolLine(approved)).toContain('смена состава: owner');
    const noMark = parsePool(JSON.stringify({ size: 2, members: ['a'], worktreePolicy: 'all-coders', midSessionChange: { allowed: true, requiresApproval: 'owner' } }));
    expect(noMark.problems.join(' ')).toMatch(/midSessionChange.*без отметки согласования/);
    const wrongApprover = parsePool(JSON.stringify({ ...JSON.parse(valid), midSessionChange: { allowed: true, requiresApproval: 'orchestrator' } }));
    expect(wrongApprover.problems.join(' ')).toMatch(/только owner/);
  });
});
