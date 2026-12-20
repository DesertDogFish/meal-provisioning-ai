// k5993: свежесть docs/spec-drift.md в guard - сгенерированный отчёт не должен молча стареть.
// Мини-проект вне репозитория: настоящий spec-drift из пакета читает его файлы,
// поэтому проверяется связка правила guard с вердиктом CLI, а не заглушка.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';

import { runGuard } from '../../lib/guard/run.mjs';
import { bundleEntry } from '../../testlib/fixtures.mjs';

const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

/** Мини-проект с раскладкой, которую читает spec-drift по умолчанию. */
function project() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-spec-drift-'));
  dirs.push(dir);
  const write = (rel, text) => {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text, 'utf8');
  };
  write('tasks/orchestrator-plugin-epic.md', [
    '# Спека',
    '',
    '## O.1 DDL: источник `dsh-orchestrator/lib/store/schema.sql`',
    '',
    'Текущая версия схемы: `PRAGMA user_version = 1`.',
    '',
  ].join('\n'));
  write('dsh-orchestrator/lib/store/schema.sql', 'CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY);\n');
  write('dsh-orchestrator/lib/store/event-registry.mjs', 'export const O2_EVENT_REGISTRY = {};\nexport const NON_O2_EVENT_KINDS = {};\n');
  write('dsh-orchestrator/lib/store/settings.mjs', 'const SETTING_SCHEMAS = new Map([]);\nexport function settingSchema(key) { return SETTING_SCHEMAS.get(key) ?? null; }\n');
  write('dsh-orchestrator/lib/store/db.mjs', 'export const SCHEMA_VERSION = 1;\n');
  write('scripts/lib/backup.mjs', 'export const DEFAULT_STORAGE_LIMITS = Object.freeze({});\n');
  execFileSync('git', ['init', '-q'], { cwd: dir });
  execFileSync('git', ['config', 'user.email', 't@t'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 't'], { cwd: dir });
  execFileSync('git', ['add', '-A'], { cwd: dir });
  execFileSync('git', ['commit', '-q', '-m', 'base'], { cwd: dir });
  return dir;
}

/** Штатная генерация отчёта тем же CLI, что зовёт guard. */
function writeReport(dir) {
  execFileSync(process.execPath, [bundleEntry('spec-drift.mjs'), '--write'], { cwd: dir, encoding: 'utf8' });
}

const guard = (dir) => runGuard({ root: dir, write: () => {} });
const specProblems = (result) => result.problems.filter((problem) => problem.rule === 'спека');

describe('guard: свежесть отчёта spec-drift (k5993)', () => {
  it('свежий отчёт - правило молчит, ok-строка называет числа', () => {
    const dir = project();
    writeReport(dir);
    const result = guard(dir);
    assert.deepEqual(specProblems(result), []);
    assert.equal(result.ok.some((line) => line.startsWith('спека: spec-drift отчёт свежий')), true);
  });

  it('устаревший отчёт - правило «спека» красное с причиной и командой починки', () => {
    const dir = project();
    writeReport(dir);
    // Спека ушла вперёд после генерации: отчёт остался старым.
    fs.appendFileSync(path.join(dir, 'tasks', 'orchestrator-plugin-epic.md'), '\nПравка спеки после генерации.\n', 'utf8');
    const problems = specProblems(guard(dir));
    assert.equal(problems.length, 1);
    assert.match(problems[0].text, /docs\/spec-drift\.md устарел: .*sha спеки/);
    assert.match(problems[0].fix, /node scripts\/spec-drift\.mjs --write/);
    assert.equal(problems[0].section, 'hygiene');
  });

  it('отчёта нет - правило называет отсутствие, а не молчит', () => {
    const dir = project();
    fs.rmSync(path.join(dir, 'docs', 'spec-drift.md'), { force: true });
    const problems = specProblems(guard(dir));
    assert.equal(problems.length, 1);
    assert.match(problems[0].text, /отчёта нет/);
  });
});
