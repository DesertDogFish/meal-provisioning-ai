// Тесты scripts/verify-all.mjs: единый прогон ворот перед миграцией.
// Команды - фейковые (run инжектируется), поэтому тест не гоняет ни npm, ни guard:
// проверяются разбор чисел, таблица PASS/FAIL/SKIP, exit-коды, --keep-going, --skip и --json.
import { describe, expect, it } from 'vitest';

import { CHECK_IDS, parseArgs, parseGuardSummary, parseVitestSummary, verifyAll } from './verify-all.mjs';

const VITEST_OK = ' Test Files  84 passed (84)\n      Tests  1093 passed (1093)\n   Duration  120.5s';
const VITEST_MIXED = ' Test Files  2 failed | 82 passed (84)\n      Tests  3 failed | 1090 passed (1093)';

/** Прогон verifyAll с фейковыми командами и фейковыми часами (каждая проверка - 0.5 с). */
function runWith({ argv = [], results = {}, platform = 'linux', gitBash = () => null } = {}) {
  const calls = [];
  const out = [];
  const err = [];
  let clock = 1000;
  const code = verifyAll({
    argv,
    run: (check) => {
      calls.push(check.id);
      return results[check.id] ?? { status: 0, output: VITEST_OK };
    },
    now: () => (clock += 500),
    out: (line = '') => out.push(line),
    err: (line = '') => err.push(line),
    prepareGitBash: gitBash,
    platform,
  });
  return { code, calls, out, err, text: out.join('\n'), errText: err.join('\n') };
}

describe('verify-all: аргументы', () => {
  it('по умолчанию все проверки, без keep-going и json', () => {
    expect(parseArgs([])).toEqual({ keepGoing: false, json: false, skip: [], help: false });
  });

  it('--skip <id>, --skip=<id>, повтор и список через запятую', () => {
    expect(parseArgs(['--skip', 'front']).skip).toEqual(['front']);
    expect(parseArgs(['--skip=guard,typecheck']).skip).toEqual(['guard', 'typecheck']);
    expect(parseArgs(['--skip', 'front', '--skip', 'front', '--json']).skip).toEqual(['front']);
  });

  it('неизвестная проверка или аргумент - ошибка с подсказкой', () => {
    expect(() => parseArgs(['--skip', 'nope'])).toThrow(/неизвестная проверка/);
    expect(() => parseArgs(['--skip'])).toThrow(/нужно имя/);
    expect(() => parseArgs(['--nope'])).toThrow(/неизвестный аргумент/);
  });
});

describe('verify-all: разбор чисел из вывода', () => {
  it('vitest: все прошли и смешанный итог', () => {
    expect(parseVitestSummary(VITEST_OK)).toEqual({
      files: { passed: 84, failed: 0, skipped: 0 },
      tests: { passed: 1093, failed: 0, skipped: 0 },
    });
    expect(parseVitestSummary(VITEST_MIXED)).toEqual({
      files: { passed: 82, failed: 2, skipped: 0 },
      tests: { passed: 1090, failed: 3, skipped: 0 },
    });
  });

  it('vitest: ANSI-раскраска не мешает, без итоговой строки - null', () => {
    const colored = '\u001b[32m Test Files \u001b[39m 2 passed (2)\n\u001b[32m      Tests \u001b[39m 10 passed (10)';
    expect(parseVitestSummary(colored)).toEqual({
      files: { passed: 2, failed: 0, skipped: 0 },
      tests: { passed: 10, failed: 0, skipped: 0 },
    });
    expect(parseVitestSummary('boom')).toBeNull();
  });

  it('guard: чисто, проблемы и чужой долг, чужой формат - null', () => {
    expect(parseGuardSummary('Всё в порядке — проблем не найдено.')).toEqual({ problems: 0, foreign: 0 });
    expect(parseGuardSummary('Проблемы: 3 штуки [board 3].\nЧужой долг (не блокирует в --worktree): 2')).toEqual({ problems: 3, foreign: 2 });
    expect(parseGuardSummary('что-то другое')).toEqual({ problems: null, foreign: 0 });
  });
});

describe('verify-all: прогон на фейковых командах', () => {
  it('все PASS -> 0: запущены все проверки, в таблице числа и время', () => {
    const r = runWith();
    expect(r.code).toBe(0);
    expect(r.calls).toEqual(CHECK_IDS);
    expect(r.text).toMatch(/PASS 4 · FAIL 0 · SKIP 0/);
    expect(r.text).toMatch(/файлов 84 \(ok 84\), тестов 1093 \(ok 1093\)/);
    expect(r.text).toMatch(/0\.5 с/);
  });

  it('один FAIL -> 1; без --keep-going следующие проверки не запускаются и помечены', () => {
    const r = runWith({ results: { front: { status: 1, output: VITEST_MIXED } } });
    expect(r.code).toBe(1);
    expect(r.calls).toEqual(['scripts', 'front']);
    expect(r.text).toMatch(/не запускалось: остановка после FAIL/);
    expect(r.text).toMatch(/PASS 1 · FAIL 1 · SKIP 2/);
    expect(r.errText).toMatch(/Tests\s+3 failed/);
  });

  it('воркер vitest умер после зелёных тестов - FAIL с пометкой, а не «всё прошло»', () => {
    const r = runWith({ results: { scripts: { status: 1, output: VITEST_OK + '\nUnhandled Error\nError: Worker forks emitted error.' } } });
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/файлов 84 \(ok 84\), тестов 1093 \(ok 1093\), unhandled error воркера/);
  });

  it('--keep-going прогоняет остальные и всё равно возвращает 1', () => {
    const r = runWith({ argv: ['--keep-going'], results: { front: { status: 1, output: VITEST_MIXED } } });
    expect(r.code).toBe(1);
    expect(r.calls).toEqual(CHECK_IDS);
    expect(r.text).not.toMatch(/не запускалось/);
    expect(r.text).toMatch(/PASS 3 · FAIL 1 · SKIP 0/);
  });

  it('неизвестная проверка в --skip: exit 2 и ни одна команда не запускается', () => {
    const r = runWith({ argv: ['--skip', 'nope'] });
    expect(r.code).toBe(2);
    expect(r.calls).toEqual([]);
    expect(r.errText).toMatch(/неизвестная проверка/);
  });

  it('проверка вернула exit 2 (команда не найдена): это FAIL, общий exit 1, а не 2', () => {
    const r = runWith({ results: { scripts: { status: 2, output: 'command not found' } } });
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/exit 2/);
    expect(r.text).toMatch(/PASS 0 · FAIL 1 · SKIP 3/);
  });

  it('таймаут одной проверки (status null) с --keep-going: остальные идут', () => {
    const r = runWith({ argv: ['--keep-going'], results: { front: { status: null, output: 'таймаут' } } });
    expect(r.code).toBe(1);
    expect(r.calls).toEqual(CHECK_IDS);
    expect(r.text).toMatch(/exit \?/);
    expect(r.text).toMatch(/PASS 3 · FAIL 1 · SKIP 0/);
  });

  it('--skip front: проверка не запускается, но пропуск явно в отчёте', () => {
    const r = runWith({ argv: ['--skip', 'front'] });
    expect(r.code).toBe(0);
    expect(r.calls).toEqual(['scripts', 'typecheck', 'guard']);
    expect(r.text).toMatch(/пропущено флагом --skip/);
    expect(r.text).toMatch(/SKIP 1/);
  });

  it('--json: stdout - только JSON с проверками, числами и итогами', () => {
    const r = runWith({ argv: ['--json'], results: { guard: { status: 1, output: 'Проблемы: 2 штуки [x 2].' } } });
    expect(r.code).toBe(1);
    expect(r.out).toHaveLength(1);
    const report = JSON.parse(r.out[0]);
    expect(report.ok).toBe(false);
    expect(report.checks.map((c) => c.id)).toEqual(CHECK_IDS);
    expect(report.checks.find((c) => c.id === 'guard')).toMatchObject({
      status: 'FAIL', exitCode: 1, numbers: { guard: { problems: 2, foreign: 0 } },
    });
    expect(report.totals).toMatchObject({ pass: 3, fail: 1, skip: 0 });
  });

  it('Windows без Git-bash: предупреждение в отчёте и note в JSON', () => {
    const human = runWith({ platform: 'win32' });
    expect(human.text).toMatch(/Git-bash не найден/);
    const json = runWith({ argv: ['--json'], platform: 'win32' });
    expect(JSON.parse(json.out[0]).notes.join('\n')).toMatch(/Git-bash не найден/);
  });
});
