// k3946: шаги slice.mjs на временном git-репозитории - без реальной доски и походов.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { copyScriptsFixture } from './lib/test-fixtures.mjs';
import { readBoardSourceSafe } from '../dsh-orchestrator/lib/guard/lib/board-source.mjs';
import { seedBoardStore } from './tests/seed-board-store.mjs';

const SLICE = path.resolve('dsh-orchestrator/lib/cli/slice.mjs');
let dir = null;

function git(args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
}
function run(args) {
  try {
    return { code: 0, out: execFileSync(process.execPath, [SLICE, ...args], { cwd: dir, encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status ?? 1, out: `${e.stdout || ''}${e.stderr || ''}` };
  }
}
function writeCard({ files = 'scripts/a.mjs', note } = {}) {
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({
    schemaVersion: 6, completedColumnId: 'c4',
    columns: [{ id: 'c1', title: 'Todo' }, { id: 'c2', title: 'In Progress' }, { id: 'c3', title: 'Review' }, { id: 'c4', title: 'Done' }],
    labels: [], cards: [{ id: 'k1', columnId: 'c2', title: 'тест среза', note: note ?? 'Задача: tasks/k1.md', comments: [], images: [] }],
  }), 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'k1.md'), `Status: IN_PROGRESS\nфайлы: ${files}\n`, 'utf8');
  // k5809: рантайм читает доску из store - фикстура импортируется, как в brief/spawn-guard тестах.
  seedBoardStore({ boardFile: path.join(dir, '.dsh-kanban.json'), storeFile: path.join(dir, '.dsh', 'orchestrator.db') });
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'chore: card']);
}
const commitCount = () => Number(git(['rev-list', '--count', 'HEAD']));

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slice-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'scripts', 'a.mjs'), 'export const a = 1;\n', 'utf8');
  git(['init', '-q']);
  git(['symbolic-ref', 'HEAD', 'refs/heads/main']);
  git(['config', 'user.email', 't@t']);
  git(['config', 'user.name', 't']);
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'chore: base']);
});

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe('slice commit', () => {
  it('в ветку пула не коммитит (main/master - ветка цикла)', () => {
    writeCard();
    const before = commitCount();
    const r = run(['commit', '--card', 'k1', '--agent', 'coder-1']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/не коммитим/);
    expect(commitCount()).toBe(before);
  });

  it('коммитит только файлы из списка карточки и идемпотентен', () => {
    writeCard({ files: 'scripts/a.mjs' });
    git(['checkout', '-q', '-b', 'coder-1']);
    const before = commitCount();
    fs.appendFileSync(path.join(dir, 'scripts', 'a.mjs'), '// правка\n');
    fs.writeFileSync(path.join(dir, 'scripts', 'b.mjs'), 'export const b = 2;\n', 'utf8');
    const first = run(['commit', '--card', 'k1', '--agent', 'coder-1', '--summary', 'срез']);
    expect(first.code).toBe(0);
    expect(first.out).toMatch(/commit/);
    expect(commitCount()).toBe(before + 1);
    const shown = git(['show', '--name-only', '--format=', 'HEAD']).split(/\r?\n/).filter(Boolean);
    expect(shown).toEqual(['scripts/a.mjs']);
    expect(git(['log', '-1', '--pretty=%s'])).toBe('feat(k1): срез');
    fs.rmSync(path.join(dir, 'scripts', 'b.mjs'));
    const second = run(['commit', '--card', 'k1', '--agent', 'coder-1']);
    expect(second.code).toBe(0);
    expect(second.out).toMatch(/уже закоммичено/);
    expect(commitCount()).toBe(before + 1);
  });

  it('заголовок без Conventional Commits отклоняется до коммита', () => {
    writeCard({ files: 'scripts' });
    git(['checkout', '-q', '-b', 'coder-1']);
    const before = commitCount();
    fs.appendFileSync(path.join(dir, 'scripts', 'a.mjs'), '// правка\n');
    const r = run(['commit', '--card', 'k1', '--agent', 'coder-1', '--message', 'просто правка']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/Conventional Commits/);
    expect(commitCount()).toBe(before);
  });

  it('P-22: перед коммитом сам подтягивает ветку пула (fast-forward)', () => {
    writeCard({ files: 'scripts/a.mjs' });
    fs.writeFileSync(path.join(dir, 'scripts', 'process-config.json'), JSON.stringify({ pool: { branch: 'dev' } }), 'utf8');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'chore: config']);
    git(['checkout', '-q', '-b', 'dev']);
    fs.writeFileSync(path.join(dir, 'tasks', 'journal.md'), 'fresh\n', 'utf8');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'chore: journal']);
    git(['checkout', '-q', '-b', 'coder-1', 'HEAD~1']);
    fs.appendFileSync(path.join(dir, 'scripts', 'a.mjs'), '// правка\n');
    const r = run(['commit', '--card', 'k1', '--agent', 'coder-1', '--summary', 'срез']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/P-22: подтянул dev/);
    expect(() => git(['merge-base', '--is-ancestor', 'dev', 'HEAD'])).not.toThrow();
  });

  it('P-22: при расхождении с веткой пула - отказ, правки целы', () => {
    writeCard({ files: 'scripts/a.mjs' });
    fs.writeFileSync(path.join(dir, 'scripts', 'process-config.json'), JSON.stringify({ pool: { branch: 'dev' } }), 'utf8');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'chore: config']);
    git(['checkout', '-q', '-b', 'dev']);
    fs.writeFileSync(path.join(dir, 'tasks', 'journal.md'), 'fresh\n', 'utf8');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'chore: journal']);
    git(['checkout', '-q', '-b', 'coder-1', 'HEAD~1']);
    fs.appendFileSync(path.join(dir, 'scripts', 'a.mjs'), '// свой коммит\n');
    git(['commit', '-q', '-am', 'feat: свой коммит']);
    fs.appendFileSync(path.join(dir, 'scripts', 'a.mjs'), '// ещё правка\n');
    const r = run(['commit', '--card', 'k1', '--agent', 'coder-1']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/fast-forward не прошёл/);
    expect(fs.readFileSync(path.join(dir, 'scripts', 'a.mjs'), 'utf8')).toContain('// ещё правка');
  });
});

describe('slice handoff (k4645 #17)', () => {
  it('переводит карточку в Review по коммиту среза и идемпотентен', () => {
    writeCard();
    copyScriptsFixture(dir, ['kanban.mjs']);
    git(['commit', '--allow-empty', '-q', '-m', 'feat(k1): срез']);
    const first = run(['handoff', '--card', 'k1', '--agent', 'coder-1']);
    expect(first.code).toBe(0);
    expect(first.out).toMatch(/→ Review/);
    expect(first.out).toMatch(/замер не закрыт/);
    const cardColumn = () => readBoardSourceSafe({ storeFile: path.join(dir, '.dsh', 'orchestrator.db') }).board.cards.find((c) => c.id === 'k1')?.columnId;
    expect(cardColumn()).toBe('c3');
    const second = run(['handoff', '--card', 'k1']);
    expect(second.code).toBe(0);
    expect(second.out).toMatch(/уже в Review/);
  });

  it('без коммита среза - отказ, карточка не двигается', () => {
    writeCard();
    const r = run(['handoff', '--card', 'k1']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/нет коммита среза/);
    const cardColumn = () => readBoardSourceSafe({ storeFile: path.join(dir, '.dsh', 'orchestrator.db') }).board.cards.find((c) => c.id === 'k1')?.columnId;
    expect(cardColumn()).toBe('c2');
  });
});

describe('slice finish', () => {
  it('закрывает замер из журнала один раз, повтор - no-op', () => {
    writeCard();
    copyScriptsFixture(dir, ['agent-timer.mjs', 'process-budget.mjs', 'mode-guard.mjs', 'blocked-reasons.mjs']);
    const start = {
      kind: 'start', ts: new Date(Date.now() - 60000).toISOString(), card: 'k1', agent: 'a1', role: 'coder',
      model: 'provider/model', brief: 'tmp/b.md', estimate_min: 10, complexity: 2,
    };
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), JSON.stringify(start) + '\n', 'utf8');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'chore: journal']);
    const first = run(['finish', '--card', 'k1', '--agent', 'a1']);
    expect(first.code).toBe(0);
    const countFinishes = () => fs.readFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), 'utf8')
      .split(/\r?\n/).filter((l) => l.includes('"finish"')).length;
    expect(countFinishes()).toBe(1);
    const second = run(['finish', '--card', 'k1', '--agent', 'a1']);
    expect(second.code).toBe(0);
    expect(second.out).toMatch(/замер уже закрыт/);
    expect(countFinishes()).toBe(1);
  });
});

describe('slice commit lite (k5809)', () => {
  const writeLiteConfig = (liteWork = { enabled: true, maxFiles: 6, maxLines: 40 }) =>
    fs.writeFileSync(path.join(dir, 'scripts', 'process-config.json'), JSON.stringify({ pool: { branch: 'main' }, liteWork }), 'utf8');
  const BRIEF = [
    'сгенерировано brief.mjs',
    '# Бриф: coder-1 · lite',
    '',
    '## Задание',
    'починить падающий парсер дат в отчёте',
    '',
    '## Файлы среза',
    'Файлы среза: 1 · строк: 2',
    '- scripts/a.mjs',
    '',
    '## Правила кодинга',
    '- К1. Одна ответственность за срез; мёртвый код не оставляем.',
    '',
    'Не коммить в main: коммит в ветку coder-1 через slice.mjs commit.',
  ].join('\n');
  const writeBrief = (text = BRIEF) => {
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tmp', 'brief.md'), text, 'utf8');
  };

  it('коммитит только файлы брифа, id карточки - в заголовке', () => {
    writeCard({ files: 'scripts' });
    writeLiteConfig();
    writeBrief();
    git(['checkout', '-q', '-b', 'coder-1']);
    fs.appendFileSync(path.join(dir, 'scripts', 'a.mjs'), '// правка\n');
    fs.writeFileSync(path.join(dir, 'scripts', 'b.mjs'), 'export const b = 2;\n', 'utf8');
    const r = run(['commit', '--lite', '--card', 'k1', '--agent', 'coder-1', '--brief', 'tmp/brief.md']);
    expect(r.code).toBe(0);
    expect(git(['show', '--name-only', '--format=', 'HEAD']).split(/\r?\n/).filter(Boolean)).toEqual(['scripts/a.mjs']);
    expect(git(['log', '-1', '--pretty=%s'])).toBe('feat(k1): тест среза');
  });

  it('фактический объём сверх maxLines - отказ до коммита', () => {
    writeCard({ files: 'scripts' });
    writeLiteConfig({ enabled: true, maxFiles: 6, maxLines: 2 });
    writeBrief();
    git(['checkout', '-q', '-b', 'coder-1']);
    fs.appendFileSync(path.join(dir, 'scripts', 'a.mjs'), '// один\n// два\n// три\n');
    const before = commitCount();
    const r = run(['commit', '--lite', '--card', 'k1', '--agent', 'coder-1', '--brief', 'tmp/brief.md']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/maxLines/);
    expect(commitCount()).toBe(before);
  });

  it('файлов больше maxFiles - отказ', () => {
    writeCard({ files: 'scripts' });
    writeLiteConfig({ enabled: true, maxFiles: 1, maxLines: 40 });
    // Паттерн каталога в брифе: фактически в срез попадают два файла при потолке 1.
    writeBrief(BRIEF.replace('- scripts/a.mjs', '- scripts/'));
    git(['checkout', '-q', '-b', 'coder-1']);
    fs.appendFileSync(path.join(dir, 'scripts', 'a.mjs'), '// правка\n');
    fs.writeFileSync(path.join(dir, 'scripts', 'b.mjs'), 'export const b = 2;\n', 'utf8');
    const r = run(['commit', '--lite', '--card', 'k1', '--agent', 'coder-1', '--brief', 'tmp/brief.md']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/maxFiles/);
  });

  it('status по store не печатает ложное done', () => {
    writeCard();
    const r = run(['status', '--card', 'k1']);
    expect(r.code).toBe(0);
    expect(r.out).not.toMatch(/✓ done/);
  });
});
