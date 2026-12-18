// k5672: пакет @local/dsh-orchestrator самодостаточен - ядро в lib/, а не в scripts/.
// Тест пакует пакет, ставит САМ tar-архив в temp-каталог (без checkout) и импортирует ядро
// оттуда: относительный импорт в scripts/ упал бы - в temp его нет. Заодно проверяется
// состав npm pack: ядро есть, scripts/ нет.
import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const PACKAGE_DIR = path.join(ROOT, 'dsh-orchestrator');

let dir;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-orchestrator-pack-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

/** npm через оболочку: на Windows npm - это npm.cmd, execFile его не запускает. */
function npm(args, cwd) {
  const quote = (arg) => (/[\s"]/.test(arg) ? '"' + arg.replace(/"/g, '') + '"' : arg);
  // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- npm.cmd на Windows требует shell (без него ENOENT); args - литералы теста и путь из mkdtemp, не ввод пользователя
  return execSync(['npm', ...args.map(quote)].join(' '), {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  });
}

describe('k5672: npm-пакет dsh-orchestrator содержит ядро и не зависит от scripts/', () => {
  it('npm pack: ядро внутри, scripts/ снаружи', () => {
    const out = npm(['pack', '--json', '--pack-destination', dir], PACKAGE_DIR);
    const [info] = JSON.parse(out.slice(out.indexOf('['), out.lastIndexOf(']') + 1));
    const files = info.files.map((file) => file.path);

    expect(files).toContain('index.js');
    expect(files).toContain('client.js');
    expect(files).toContain('lib/store/index.mjs');
    expect(files).toContain('lib/store/schema.sql');
    expect(files).toContain('lib/tools/cards.mjs');
    expect(files).toContain('lib/services/spawn.mjs');
    expect(files.filter((file) => file.startsWith('scripts/'))).toEqual([]);
  }, 120000);

  it('temp-install: импорт ядра работает без checkout', () => {
    const out = npm(['pack', '--json', '--pack-destination', dir], PACKAGE_DIR);
    const [info] = JSON.parse(out.slice(out.indexOf('['), out.lastIndexOf(']') + 1));
    const tarball = path.join(dir, info.filename);

    const consumer = path.join(dir, 'consumer');
    fs.mkdirSync(consumer, { recursive: true });
    fs.writeFileSync(path.join(consumer, 'package.json'),
      JSON.stringify({ name: 'consumer', private: true, type: 'module' }, null, 2));
    npm(['install', '--no-audit', '--no-fund', '--ignore-scripts', tarball], consumer);

    const entries = [
      '@local/dsh-orchestrator/lib/store',
      '@local/dsh-orchestrator/lib/tools/cards',
      '@local/dsh-orchestrator/lib/services/spawn',
      '@local/dsh-orchestrator/lib/session-files',
      '@local/dsh-orchestrator/lib/experiments/effective-settings',
      '@local/dsh-orchestrator/lib/git-provider/provider',
    ];
    fs.writeFileSync(path.join(consumer, 'check.mjs'), `
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.cwd();
const entries = ${JSON.stringify(entries)};
const loaded = [];
for (const spec of entries) {
  const url = import.meta.resolve(spec);
  if (!url.startsWith('file://')) throw new Error(spec + ' -> ' + url);
  const file = fileURLToPath(url);
  if (!file.startsWith(root + path.sep)) throw new Error(spec + ' вне temp-каталога: ' + file);
  const mod = await import(spec);
  const names = Object.keys(mod);
  if (!names.length) throw new Error(spec + ': пустой модуль');
  loaded.push({ spec, file: path.relative(root, file).replace(/\\\\/g, '/'), exports: names.length });
}
const { openStore } = await import('@local/dsh-orchestrator/lib/store');
const store = openStore({ file: path.join(root, 'orchestrator.db') });
try {
  store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
  store.cards.create({ id: 'k1', columnId: 'todo', title: 'temp-install' });
  if (store.cards.get('k1')?.id !== 'k1') throw new Error('store не вернул созданную карточку');
} finally {
  store.close();
}
console.log(JSON.stringify({ ok: true, loaded }));
`);

    const result = execFileSync(process.execPath, ['check.mjs'], {
      cwd: consumer, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    });
    const parsed = JSON.parse(result.trim().split(/\r?\n/).pop());
    expect(parsed.ok).toBe(true);
    expect(parsed.loaded).toHaveLength(entries.length);
    for (const item of parsed.loaded) {
      expect(item.file.startsWith('node_modules/@local/dsh-orchestrator/lib/')).toBe(true);
      expect(item.exports).toBeGreaterThan(0);
    }
  }, 120000);
});
