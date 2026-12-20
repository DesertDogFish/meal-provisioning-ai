// k5987: tasks/ — процессная история, а не продукт. Карточки и журналы живут в store
// оркестратора, прежний снимок доступен в истории git; локальные рендеры не отслеживаются.
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const LOCAL_TASK_FILES = [
  'tasks/metrics-log.md',
  'tasks/archive/2026-12/retro-log-rotated-1-183.md',
  'tasks/done/2026-12/board-single-writer.md',
];

const git = (...args) => spawnSync('git', ['-C', ROOT, ...args], { encoding: 'utf8' });
const isIgnored = (file) => git('check-ignore', '--no-index', '-q', '--', file);

describe('k5987: tasks/ не отслеживается в продукте', () => {
  it('в индексе git нет ни одного файла tasks/', () => {
    const result = git('ls-files', '--', 'tasks');
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.trim()).toBe('');
  });

  it.each(LOCAL_TASK_FILES)('локальный рендер %s игнорируется git', (file) => {
    const result = isIgnored(file);
    expect(result.status, result.stderr).toBe(0);
  });

  it('правило не игнорирует продуктовый файл', () => {
    const result = isIgnored('src/main.tsx');
    expect(result.status, result.stderr).toBe(1);
  });
});
