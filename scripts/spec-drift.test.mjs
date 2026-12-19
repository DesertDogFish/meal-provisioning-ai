// Тесты scripts/spec-drift.mjs на фикстурах: совпадение, расхождение (колонка/тип/вид),
// отсутствующий вид. Реальные файлы репозитория не читаются - только строки фикстур.
import { describe, expect, it } from 'vitest';

import {
  classifySpecType,
  compareDdl,
  compareEvents,
  compareSettings,
  expandSettingKeys,
  extractO1,
  extractO2,
  extractO6,
  parseSchemaSql,
  renderMarkdownReport,
  summarize,
} from './spec-drift.mjs';

const SPEC = [
  '# Спека',
  '',
  '## O.1 Финальный DDL v3',
  '',
  '```sql',
  '-- orchestrator.db, PRAGMA user_version = 3.',
  'CREATE TABLE IF NOT EXISTS items (',
  '  id TEXT PRIMARY KEY,',
  "  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','done')),",
  '  qty INTEGER',
  ');',
  'CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);',
  '```',
  '',
  '## O.2 Payload-контракты событий (все kind)',
  '',
  '| kind | Обязательные payload-поля (тип) | card_id | Пишет |',
  '|---|---|---|---|',
  '| alpha | agent, opt?: string[] | да | агент |',
  '| beta / gamma | reason: непустая строка | null | тик |',
  '',
  '## O.6 Реестр валидации settings (фрагмент)',
  '',
  '| Ключ | Тип/диапазон | Дефолт |',
  '|---|---|---|',
  '| a.limit | int 1..10 | 5 |',
  '| a.flag | bool | true |',
  '| flow.presets[] | структура флоу | lite |',
].join('\n');

const CODE_DDL = [
  'CREATE TABLE IF NOT EXISTS items (',
  '  id TEXT PRIMARY KEY,',
  "  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','done')),",
  '  qty INTEGER',
  ');',
  'CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);',
].join('\n');

const ALPHA = { cardRequired: true, fields: { agent: { type: 'text', required: true }, opt: { type: 'stringArray', required: false } } };
const BETA = { cardRequired: false, fields: { reason: { type: 'text', required: true } } };
const GAMMA = { cardRequired: false, fields: { reason: { type: 'text', required: true } } };
const REGISTRY = { alpha: ALPHA, beta: BETA, gamma: GAMMA };

const byElement = (rows) => Object.fromEntries(rows.map((row) => [row.element, row]));

describe('spec-drift: O.1 DDL', () => {
  it('спека и schema.sql совпадают: user_version, таблица, колонки, индекс', () => {
    const spec = extractO1(SPEC);
    expect(spec.userVersion).toBe(3);
    const rows = compareDdl({ specDdl: spec.ddl, codeDdl: CODE_DDL, specUserVersion: spec.userVersion, codeSchemaVersion: 3 });
    expect(rows.filter((row) => row.status !== 'совпадает')).toEqual([]);
    expect(rows.map((row) => row.element)).toContain('items.status');
    expect(rows.map((row) => row.element)).toContain('индекс idx_items_status');
  });

  it('расхождение колонки и типа: qty пропала, note лишняя, id стал INTEGER', () => {
    const code = CODE_DDL.replace('  qty INTEGER', '  id INTEGER, note TEXT');
    const rows = byElement(compareDdl({ specDdl: extractO1(SPEC).ddl, codeDdl: code }));
    expect(rows['items.qty']).toMatchObject({ status: 'нет в коде', spec: 'INTEGER' });
    expect(rows['items.note']).toMatchObject({ status: 'нет в спеке', code: 'TEXT' });
    expect(rows['items.id']).toMatchObject({ status: 'расхождение', spec: 'TEXT', code: 'INTEGER' });
    // порядок объявления не важен: колонка сравнивается по имени, а не по позиции
    expect(rows['items.status']).toMatchObject({ status: 'совпадает' });
  });

  it('расхождение NOT NULL и CHECK IN на колонке', () => {
    const code = CODE_DDL
      .replace("status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','done'))", "status TEXT CHECK (status IN ('new','done','failed'))");
    const rows = byElement(compareDdl({ specDdl: extractO1(SPEC).ddl, codeDdl: code }));
    expect(rows['items.status'].status).toBe('расхождение');
  });

  it('режим ссылки: O.1 без sql-блока ссылается на schema.sql, сверяются путь и версия (k5886)', () => {
    const refSpec = [
      '# Спека',
      '',
      '## O.1 DDL: источник — `dsh-orchestrator/lib/store/schema.sql`',
      '',
      'Текущая версия схемы: `PRAGMA user_version = 3` (`SCHEMA_VERSION = 3`).',
      '',
      '## O.2 Payload-контракты событий (все kind)',
      '',
    ].join('\n');
    const spec = extractO1(refSpec);
    expect(spec).toMatchObject({
      found: true,
      userVersion: 3,
      ddl: '',
      reference: 'dsh-orchestrator/lib/store/schema.sql',
    });
    const rows = compareDdl({
      specDdl: spec.ddl,
      codeDdl: CODE_DDL,
      specUserVersion: spec.userVersion,
      codeSchemaVersion: 3,
      specReference: spec.reference,
      codeSchemaPath: 'dsh-orchestrator\\lib\\store\\schema.sql',
    });
    expect(rows.map((row) => row.element)).toEqual(['источник DDL', 'PRAGMA user_version']);
    expect(rows.filter((row) => row.status !== 'совпадает')).toEqual([]);
    const wrong = compareDdl({
      specDdl: spec.ddl,
      codeDdl: CODE_DDL,
      specUserVersion: 10,
      codeSchemaVersion: 9,
      specReference: 'other/schema.sql',
      codeSchemaPath: 'dsh-orchestrator/lib/store/schema.sql',
    });
    expect(byElement(wrong)['источник DDL']).toMatchObject({ status: 'расхождение' });
    expect(byElement(wrong)['PRAGMA user_version']).toMatchObject({ status: 'расхождение' });
  });

  it('разбор DDL: таблица, колонки и уникальность индекса', () => {
    const parsed = parseSchemaSql("CREATE TABLE t (a TEXT NOT NULL DEFAULT 'x', b INTEGER CHECK (b IN (1,2))); CREATE UNIQUE INDEX ux ON t(a);");
    expect([...parsed.tables.keys()]).toEqual(['t']);
    expect(parsed.tables.get('t').get('a')).toMatchObject({ type: 'TEXT', notNull: true, defaultValue: "'x'" });
    expect(parsed.tables.get('t').get('b').enumValues).toEqual(['1', '2']);
    expect(parsed.indexes.get('ux')).toEqual({ unique: true, table: 't' });
  });
});

describe('spec-drift: O.2 события', () => {
  it('совпадение: виды и обязательные поля реестра равны таблице O.2', () => {
    const registry = { alpha: ALPHA, beta: BETA, gamma: GAMMA };
    const rows = compareEvents({ specEvents: extractO2(SPEC), registry });
    expect(rows.filter((row) => row.status !== 'совпадает')).toEqual([]);
  });

  it('расхождение вида: обязательное поле стало опциональным', () => {
    const registry = { ...REGISTRY, alpha: { ...ALPHA, fields: { ...ALPHA.fields, agent: { type: 'text', required: false } } } };
    const rows = byElement(compareEvents({ specEvents: extractO2(SPEC), registry }));
    expect(rows.alpha).toMatchObject({ status: 'расхождение' });
    expect(rows.alpha.why).toContain('agent');
  });

  it('отсутствующий вид: есть в O.2, нет в реестре', () => {
    const registry = { alpha: ALPHA, gamma: GAMMA };
    const rows = byElement(compareEvents({ specEvents: extractO2(SPEC), registry }));
    expect(rows.beta).toMatchObject({ status: 'нет в коде' });
  });

  it('лишние виды: без причины - «нет в спеке», с причиной - «вне O.2»', () => {
    const registry = { ...REGISTRY, delta: { cardRequired: false, fields: {} }, epsilon: { cardRequired: false, fields: {} } };
    const rows = byElement(compareEvents({
      specEvents: extractO2(SPEC),
      registry,
      nonO2: { epsilon: { reason: 'заведён карточкой k1' } },
    }));
    expect(rows.delta).toMatchObject({ status: 'нет в спеке' });
    expect(rows.epsilon).toMatchObject({ status: 'вне O.2', code: expect.stringContaining('k1') });
  });

  it('составные виды «beta / gamma» разбираются по одному', () => {
    const events = extractO2(SPEC);
    expect([...events.keys()]).toEqual(['alpha', 'beta', 'gamma']);
    expect(events.get('beta').cardId).toBe('null');
  });
});

describe('spec-drift: §6.6 / O.6 настройки', () => {
  const schemaFor = (key) => ({
    'a.limit': { kind: 'integer', min: 1, max: 10 },
    'a.flag': { kind: 'boolean' },
    'flow.presets': { kind: 'array' },
  }[key] ?? null);

  it('совпадение диапазона, bool и массива с суффиксом []', () => {
    const spec = extractO6(SPEC);
    expect(expandSettingKeys('storage.eventsDays / measurementDays')).toEqual(['storage.eventsDays', 'storage.measurementDays']);
    expect(spec.has('flow.presets')).toBe(true);
    const rows = compareSettings({ specSettings: spec, schemaFor });
    expect(rows.map((row) => row.status)).toEqual(['совпадает', 'совпадает', 'совпадает']);
  });

  it('расхождение диапазона и отсутствующий ключ', () => {
    const spec = extractO6(SPEC);
    const rows = byElement(compareSettings({
      specSettings: spec,
      schemaFor: (key) => (key === 'a.flag' ? null : { 'a.limit': { kind: 'integer', min: 0, max: 100 } }[key] ?? null),
    }));
    expect(rows['a.limit']).toMatchObject({ status: 'расхождение', spec: 'int 1..10', code: 'int 0..100', fix: 'спека' });
    expect(rows['a.flag']).toMatchObject({ status: 'нет в коде' });
  });

  it('enum и число: тип сравнивается по значению, а не по слову', () => {
    expect(classifySpecType('exclusive|pair')).toEqual({ kind: 'enum', values: ['exclusive', 'pair'] });
    expect(classifySpecType('число 0..1')).toMatchObject({ kind: 'number', min: 0, max: 1 });
    expect(classifySpecType('int ≥0 (0=выкл)')).toMatchObject({ kind: 'integer', min: 0 });
  });
});

describe('spec-drift: отчёт', () => {
  it('markdown: дата, sha спеки и ровно четыре колонки таблицы', () => {
    const rows = compareDdl({ specDdl: extractO1(SPEC).ddl, codeDdl: CODE_DDL });
    const report = { rows, summary: summarize(rows) };
    const text = renderMarkdownReport(report, { date: '2026-12-18', specPath: 'tasks/spec.md', specSha: 'abc123', codePaths: ['schema.sql'] });
    expect(text).toContain('- Дата: 2026-12-18');
    expect(text).toContain('sha256: abc123');
    expect(text).toContain('| элемент | спека | код | статус |');
    expect(text).toContain('## Рекомендации');
  });
});
