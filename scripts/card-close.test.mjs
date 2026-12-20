// k4582: тесты трёх ускорителей закрытия (close-card / zero-slice / accept-slice).
// Работаем на ВРЕМЕННОЙ доске во временном проекте: scripts/ копируются из репозитория,
// guard/review-record/iteration-close в отдельных кейсах подменяются заглушками с кодом
// из env - так проверяется оркестрация и откат, а не чужие правила.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openScriptsFixture } from './lib/test-fixtures.mjs';

import { seedCiStatus } from '../dsh-orchestrator/testlib/seed-ci-status.mjs';

const ROOT = process.cwd();
const YM = (() => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
})();
const FILES = ['card-close.mjs', 'zero-slice.mjs', 'guard.mjs', 'iteration-close.mjs', 'close-card.mjs', 'review-record.mjs', 'accept-slice.mjs', 'metric.mjs', 'dashboard.mjs', 'install-hooks.mjs', 'feedback-verify.mjs', 'process-config.json'];
// k5922: фикстура не зависит от ветки пула в корневом process-config: рантайм без store-настройки
// pool.branch живёт на дефолте main, поэтому seedCiStatus в тесте должен видеть ту же ветку.
const fixture = openScriptsFixture({ id: import.meta.url, files: FILES, build: (d) => {
  const cfgFile = path.join(d, 'scripts', 'process-config.json');
  if (!fs.existsSync(cfgFile)) return;
  const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
  if (cfg.pool) cfg.pool.branch = 'main';
  fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 2), 'utf8');
} });
let dir = null;

beforeEach(() => { dir = null; });
afterEach(() => {
  // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
  dir = null;
});

const read = (rel) => {
  try { return fs.readFileSync(path.join(dir, rel), 'utf8'); } catch { return ''; }
};
const write = (rel, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text, 'utf8');
};
const board = () => JSON.parse(read('.dsh-kanban.json'));
const cardOf = (id = 'k2') => board().cards.find((c) => c.id === id);
const git = (args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
const commits = () => git(['log', '--oneline']).trim().split(/\r?\n/).filter(Boolean);

function initRepo(message = 'base') {
  git(['init', '-q']);
  git(['config', 'user.email', 't@t']);
  git(['config', 'user.name', 't']);
  git(['config', 'core.autocrlf', 'false']);
  git(['add', '-A']);
  git(['commit', '-q', '-m', message]);
  return git(['rev-parse', 'HEAD']).trim();
}

/**
 * Временный проект: доска с одной карточкой, файл задачи, журналы, git.
 * Опции: column, task, retro, metrics, raw, reviews (null - не писать), ci (null - не писать).
 */
function project({
  column = 'c3',
  note = 'Задача: tasks/t.md',
  task = '# Задача: тест\nStatus: IN_PROGRESS\n\n## Результаты\nсделано: тест\n',
  retro = '## Итерация 7 · k2\nx\n',
  metrics = '| дата | карточка | t_code |\n|---|---|---|\n| 2026-12-11 | k2 | 5 |\n',
  raw = '',
  reviews,
  ci,
  docsCommit = '',
} = {}) {
  dir = fixture.reset('card-close').dir;
  fs.mkdirSync(path.join(dir, 'tasks', 'done'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({
    schemaVersion: 6,
    completedColumnId: 'c4',
    columns: [{ id: 'c1', title: 'Todo' }, { id: 'c2', title: 'In Progress' }, { id: 'c3', title: 'Review' }, { id: 'c4', title: 'Done' }],
    labels: [],
    cards: [{ id: 'k2', columnId: column, title: 'закрытие', note, priority: 'high', complexity: 2, estimateMinutes: 10, comments: [], images: [] }],
  }), 'utf8');
  write('tasks/t.md', task);
  write('tasks/retro-log.md', retro);
  write('tasks/metrics-log.md', metrics);
  write('tasks/improvement-cycle.md', '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n| H1 | 12.12 | база | p | проверяется |\n- Наблюдение по H1 (итерация 3): x\n');
  if (raw) write('tasks/metrics-raw.jsonl', raw);
  initRepo();
  if (docsCommit) {
    write('tasks/notes.md', 'docs\n');
    execFileSync('git', ['add', 'tasks/notes.md'], { cwd: dir, encoding: 'utf8' });
    execFileSync('git', ['commit', '-q', '-m', docsCommit], { cwd: dir, encoding: 'utf8' });
  }
  const sha = git(['rev-parse', 'HEAD']).trim();
  if (reviews !== null) write('tasks/reviews.jsonl', (reviews ?? [{ at: new Date().toISOString(), card: 'k2', reviewer: 'rev', verdict: 'approve', commit: sha }]).map((r) => JSON.stringify(r)).join('\n') + '\n');
  if (ci !== null) seedCiStatus({ dir, status: ci ?? { sha, conclusion: 'success' } });
  return sha;
}

function run(script, args, { env = {} } = {}) {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/' + script, ...args], {
      cwd: dir, encoding: 'utf8', timeout: 120000, env: { ...process.env, ...env },
    });
  } catch (e) {
    code = e.status ?? 1;
    out = String(e.stdout ?? '') + String(e.stderr ?? '');
  }
  return { code, out };
}

const stub = (rel, body) => write(rel, body);

const GUARD_STUB = `const code = Number(process.env.STUB_GUARD_EXIT || 0);
if (code) console.error('Проблемы: 1 штука [доска 1].\\nПравило: доска');
process.exit(code);
`;

const ITERATION_STUB = `import fs from 'node:fs';
fs.appendFileSync('tasks/metrics-log.md', '| 2026-12-17 | k2 | нет данных: stub | 0 | 0 | 0 | 0 из 0 | 0 | — | — | [этапы: не применимо] |\\n');
fs.appendFileSync('tasks/retro-log.md', '## Итерация 6 · k2\\nСнято: 2026-12-17\\n\\nstub\\n');
fs.appendFileSync('tmp/iteration-args.txt', process.argv.slice(2).join('\\n') + '\\n');
process.exit(Number(process.env.STUB_ITER_EXIT || 0));
`;

const REVIEW_STUB = `import fs from 'node:fs';
const args = process.argv.slice(2);
const get = (k) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : ''; };
fs.appendFileSync('tasks/reviews.jsonl', JSON.stringify({ at: new Date().toISOString(), card: get('card'), reviewer: get('reviewer'), verdict: 'approve', commit: get('commit') }) + '\\n');
process.exit(Number(process.env.STUB_REVIEW_EXIT || 0));
`;

describe('k4582: zero-slice', () => {
  it('без доказательств отчёт не пишется: файл, журналы и доска не тронуты', () => {
    project();
    const before = { task: read('tasks/t.md'), metrics: read('tasks/metrics-log.md'), retro: read('tasks/retro-log.md') };
    const r = run('zero-slice.mjs', ['--card', 'k2', '--results', 'ничего не сделано']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/нет доказательств/);
    expect(read('tasks/t.md')).toBe(before.task);
    expect(read('tasks/metrics-log.md')).toBe(before.metrics);
    expect(read('tasks/retro-log.md')).toBe(before.retro);
    expect(cardOf().columnId).toBe('c3');
    expect(fs.existsSync(path.join(dir, 'tasks', 'done', YM, 't.md'))).toBe(false);
  });

  it('одна команда: результаты, na-итерация, Done, перенос файла', () => {
    project({
      raw: [
        JSON.stringify({ kind: 'start', ts: '2026-12-13T10:00:00Z', agent: 'a', card: 'k2', role: 'coder', model: 'm/x', brief: 'brief.md' }),
        JSON.stringify({ kind: 'stage', ts: '2026-12-13T10:05:00Z', agent: 'a', name: 'implement', sec: 60, mode: 'code' }),
        '',
      ].join('\n'),
      retro: '## Итерация 5 · k1\nx\n',
      metrics: '| дата | карточка | t_code |\n|---|---|---|\n| 2026-12-11 | k1 | 5 |\n',
      task: '# Задача: тест\nStatus: IN_PROGRESS\n',
      reviews: null,
      ci: null,
      docsCommit: 'k2: документация',
    });
    stub('scripts/guard.mjs', GUARD_STUB);
    const r = run('zero-slice.mjs', ['--card', 'k2', '--results', 'обновил документацию', '--big-retro', 'разбор']);
    expect(r.code, r.out).toBe(0);
    expect(read('tasks/done/' + YM + '/t.md')).toMatch(/## Результаты/);
    expect(read('tasks/done/' + YM + '/t.md')).toMatch(/Status: DONE/);
    expect(cardOf().columnId).toBe('c4');
    expect(cardOf().note).toContain('tasks/done/' + YM + '/t.md');
    expect(read('tasks/metrics-log.md')).toMatch(/нет данных/);
    expect(read('tasks/metrics-log.md')).toMatch(/\| 0 \|/);
    expect(read('tasks/retro-log.md')).toMatch(/## Итерация 6 · k2/);
  });

  it('повтор идемпотентен: второй вызов ничего не пишет', () => {
    project({
      raw: [
        JSON.stringify({ kind: 'start', ts: '2026-12-13T10:00:00Z', agent: 'a', card: 'k2', role: 'coder', model: 'm/x', brief: 'brief.md' }),
        JSON.stringify({ kind: 'stage', ts: '2026-12-13T10:05:00Z', agent: 'a', name: 'implement', sec: 60, mode: 'code' }),
        '',
      ].join('\n'),
      retro: '## Итерация 5 · k1\nx\n',
      metrics: '| дата | карточка | t_code |\n|---|---|---|\n| 2026-12-11 | k1 | 5 |\n',
      task: '# Задача: тест\nStatus: IN_PROGRESS\n',
      reviews: null,
      ci: null,
      docsCommit: 'k2: документация',
    });
    stub('scripts/guard.mjs', GUARD_STUB);
    expect(run('zero-slice.mjs', ['--card', 'k2', '--results', 'обновил документацию']).code).toBe(0);
    const metricsAfter = read('tasks/metrics-log.md');
    const r2 = run('zero-slice.mjs', ['--card', 'k2', '--results', 'обновил документацию']);
    expect(r2.code).toBe(0);
    expect(r2.out).toMatch(/уже закрыто/);
    expect(read('tasks/metrics-log.md')).toBe(metricsAfter);
  });

  it('красный guard - откат: файл, журналы и доска как были', () => {
    project({ reviews: null, ci: null });
    stub('scripts/iteration-close.mjs', ITERATION_STUB);
    stub('scripts/guard.mjs', GUARD_STUB);
    const before = { task: read('tasks/t.md'), metrics: read('tasks/metrics-log.md'), retro: read('tasks/retro-log.md') };
    const r = run('zero-slice.mjs', ['--card', 'k2', '--results', 'x', '--evidence', 'коммитов 1'], { env: { STUB_GUARD_EXIT: '1' } });
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/ОТКАТ/);
    expect(read('tasks/t.md')).toBe(before.task);
    expect(read('tasks/metrics-log.md')).toBe(before.metrics);
    expect(read('tasks/retro-log.md')).toBe(before.retro);
    expect(cardOf().columnId).toBe('c3');
    expect(fs.existsSync(path.join(dir, 'tasks', 'done', YM, 't.md'))).toBe(false);
  });
});

describe('k4582: close-card', () => {
  const prepared = (extra = {}) => project({
    retro: '## Итерация 7 · k2\nx\n',
    metrics: '| дата | карточка | t_code |\n|---|---|---|\n| 2026-12-11 | k2 | 5 |\n',
    ...extra,
  });

  it('одна команда закрывает подготовленную карточку и коммитит доску с файлом', () => {
    prepared();
    stub('scripts/guard.mjs', GUARD_STUB);
    const before = commits().length;
    const r = run('close-card.mjs', ['--card', 'k2', '--iter', '7']);
    expect(r.code, r.out).toBe(0);
    expect(cardOf().columnId).toBe('c4');
    expect(cardOf().note).toContain('tasks/done/' + YM + '/t.md');
    expect(read('tasks/done/' + YM + '/t.md')).toMatch(/Status: DONE/);
    expect(commits().length).toBe(before + 1);
    expect(git(['show', '--name-only', '--format=', 'HEAD'])).toMatch(/\.dsh-kanban\.json/);
    expect(git(['show', '--name-only', '--format=', 'HEAD'])).toMatch(new RegExp('tasks/done/' + YM + '/t.md'));
  });

  it('повтор идемпотентен: второго коммита нет', () => {
    prepared();
    stub('scripts/guard.mjs', GUARD_STUB);
    expect(run('close-card.mjs', ['--card', 'k2', '--iter', '7']).code).toBe(0);
    const count = commits().length;
    const r2 = run('close-card.mjs', ['--card', 'k2', '--iter', '7']);
    expect(r2.code).toBe(0);
    expect(r2.out).toMatch(/уже закрыто/);
    expect(commits().length).toBe(count);
  });

  it('красный guard - откат и ни одного коммита', () => {
    prepared();
    stub('scripts/guard.mjs', GUARD_STUB);
    const before = commits().length;
    const r = run('close-card.mjs', ['--card', 'k2', '--iter', '7'], { env: { STUB_GUARD_EXIT: '1' } });
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/ОТКАТ/);
    expect(cardOf().columnId).toBe('c3');
    expect(fs.existsSync(path.join(dir, 'tasks', 't.md'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'tasks', 'done', YM, 't.md'))).toBe(false);
    expect(commits().length).toBe(before);
  });

  it('нет approve-ревью - отказ до изменений', () => {
    prepared({ reviews: [] });
    stub('scripts/guard.mjs', GUARD_STUB);
    const r = run('close-card.mjs', ['--card', 'k2', '--iter', '7']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/нет approve-ревью/);
    expect(cardOf().columnId).toBe('c3');
    expect(fs.existsSync(path.join(dir, 'tasks', 't.md'))).toBe(true);
  });

  it('красный CI - отказ до изменений', () => {
    prepared({ ci: { sha: 'deadbeef', conclusion: 'failure', red: true } });
    stub('scripts/guard.mjs', GUARD_STUB);
    const r = run('close-card.mjs', ['--card', 'k2', '--iter', '7']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/CI/);
    expect(cardOf().columnId).toBe('c3');
  });

  it('без --iter закрывает итерацию флагами iteration-close', () => {
    project({
      retro: '## Итерация 5 · k1\nx\n',
      metrics: '| дата | карточка | t_code |\n|---|---|---|\n| 2026-12-11 | k1 | 5 |\n',
    });
    stub('scripts/iteration-close.mjs', ITERATION_STUB);
    stub('scripts/guard.mjs', GUARD_STUB);
    const r = run('close-card.mjs', ['--card', 'k2', '--retro', 'закрыли']);
    expect(r.code, r.out).toBe(0);
    expect(read('tmp/iteration-args.txt')).toMatch(/--card\nk2/);
    expect(read('tmp/iteration-args.txt')).toMatch(/--retro\nзакрыли/);
    expect(cardOf().columnId).toBe('c4');
  });
});

describe('k4582: accept-slice', () => {
  const EMPTY_METRICS = '| дата | карточка | t_code |\n|---|---|---|\n';
  const args = (extra = []) => ['--card', 'k2', '--reviewer', 'rev', '--commit', git(['rev-parse', 'HEAD']).trim(), '--review-dir', 'tmp/review-k2', '--tests', 'tmp/tests.json', '--retro', 'принято', ...extra];

  it('approve и итерация пишутся вместе: оба журнала согласованы', () => {
    project({ reviews: null, ci: null, metrics: EMPTY_METRICS });
    stub('scripts/review-record.mjs', REVIEW_STUB);
    stub('scripts/iteration-close.mjs', ITERATION_STUB);
    const r = run('accept-slice.mjs', args());
    expect(r.code, r.out).toBe(0);
    expect(read('tasks/reviews.jsonl').trim().split('\n')).toHaveLength(1);
    expect(read('tasks/metrics-log.md')).toMatch(/k2/);
    expect(read('tasks/retro-log.md')).toMatch(/## Итерация 6 · k2/);
  });

  it('повтор идемпотентен: одна запись ревью и одна строка метрики', () => {
    project({ reviews: null, ci: null, metrics: EMPTY_METRICS });
    stub('scripts/review-record.mjs', REVIEW_STUB);
    stub('scripts/iteration-close.mjs', ITERATION_STUB);
    expect(run('accept-slice.mjs', args()).code).toBe(0);
    const r2 = run('accept-slice.mjs', args());
    expect(r2.code).toBe(0);
    expect(r2.out).toMatch(/уже принято/);
    expect(read('tasks/reviews.jsonl').trim().split('\n')).toHaveLength(1);
    expect(read('tasks/metrics-log.md').match(/\| k2 \|/g)).toHaveLength(1);
  });

  it('сбой iteration-close - ни одной частичной записи (ревью тоже откатано)', () => {
    project({ reviews: null, ci: null, metrics: EMPTY_METRICS });
    stub('scripts/review-record.mjs', REVIEW_STUB);
    stub('scripts/iteration-close.mjs', ITERATION_STUB);
    const before = { reviews: read('tasks/reviews.jsonl'), metrics: read('tasks/metrics-log.md'), retro: read('tasks/retro-log.md') };
    const r = run('accept-slice.mjs', args(), { env: { STUB_ITER_EXIT: '3' } });
    expect(r.code).toBe(3);
    expect(r.out).toMatch(/ОТКАТ/);
    expect(read('tasks/reviews.jsonl')).toBe(before.reviews);
    expect(read('tasks/metrics-log.md')).toBe(before.metrics);
    expect(read('tasks/retro-log.md')).toBe(before.retro);
  });

  it('обязательные флаги: без снимка ревью ничего не пишется', () => {
    project({ reviews: null, ci: null, metrics: EMPTY_METRICS });
    stub('scripts/review-record.mjs', REVIEW_STUB);
    stub('scripts/iteration-close.mjs', ITERATION_STUB);
    const r = run('accept-slice.mjs', ['--card', 'k2', '--reviewer', 'rev', '--commit', 'abc', '--tests', 'x', '--retro', 'р']);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/review-dir/);
    expect(read('tasks/reviews.jsonl')).toBe('');
    expect(read('tasks/metrics-log.md')).not.toMatch(/\| k2 \|/);
  });
});
