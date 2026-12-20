// k5922: регрессия переиспользуемого каталога фикстуры: повторный reset не переписывает
// неизменённые файлы и не растит запись пропорционально числу reset-ов.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';

import { expect } from './expect.mjs';
import { openFixtureSlot } from './fixture-dir.mjs';
import { copyScriptsFixture } from './fixtures.mjs';

const roots = [];
const newRoot = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fixture-dir-test-'));
  roots.push(root);
  return root;
};

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('fixture-dir: переиспользование каталога и diff-reset', () => {
  it('N reset-ов переписывают только изменённый файл, лишнее удаляется', () => {
    const root = newRoot();
    const slot = openFixtureSlot({ root, id: 'test-id-reset' });
    const build = (dir) => {
      fs.mkdirSync(path.join(dir, 'sub'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'a.txt'), 'alpha\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'b.txt'), 'beta\n', 'utf8');
      fs.writeFileSync(path.join(dir, 'sub', 'c.txt'), 'gamma\n', 'utf8');
    };
    const first = slot.reset('base', build);
    expect(first.built).toBe(true);
    expect(first.writtenFiles).toBe(3);

    const perReset = [];
    for (let i = 0; i < 5; i += 1) {
      // меняем один файл (тот же размер, другой контент), удаляем второй, добавляем лишний
      fs.writeFileSync(path.join(slot.dir, 'a.txt'), 'ALPHA\n', 'utf8');
      fs.rmSync(path.join(slot.dir, 'b.txt'));
      fs.writeFileSync(path.join(slot.dir, 'extra.txt'), 'extra\n', 'utf8');
      fs.mkdirSync(path.join(slot.dir, 'extra-dir'), { recursive: true });
      fs.writeFileSync(path.join(slot.dir, 'extra-dir', 'x.txt'), 'x\n', 'utf8');
      const stats = slot.reset('base', build);
      perReset.push(stats);
      expect(fs.readFileSync(path.join(slot.dir, 'a.txt'), 'utf8')).toBe('alpha\n');
      expect(fs.readFileSync(path.join(slot.dir, 'b.txt'), 'utf8')).toBe('beta\n');
      expect(fs.existsSync(path.join(slot.dir, 'extra.txt'))).toBe(false);
      expect(fs.existsSync(path.join(slot.dir, 'extra-dir'))).toBe(false);
      expect(fs.readFileSync(path.join(slot.dir, 'sub', 'c.txt'), 'utf8')).toBe('gamma\n');
    }
    for (const stats of perReset) {
      expect(stats.writtenFiles).toBe(2); // a.txt (изменён) + b.txt (удалён)
      expect(stats.writtenBytes).toBe('alpha\n'.length + 'beta\n'.length);
      expect(stats.unchangedFiles).toBe(1);
      expect(stats.removedEntries).toBeGreaterThanOrEqual(1);
    }
    slot.cleanup();
    expect(fs.existsSync(slot.dir)).toBe(false);
  });

  it('copyScriptsFixture копирует только рантайм-подмножество (без тестов/client-src)', () => {
    const root = newRoot();
    copyScriptsFixture(root, ['guard.mjs', 'guard-test-stub.mjs', 'guard-test-stub-legacy.txt', 'dep-budget.json', 'migrate-to-store.mjs']);
    const count = { files: 0, bytes: 0 };
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else { count.files += 1; count.bytes += fs.statSync(p).size; }
      }
    };
    walk(root);
    // Запрошенная обёртка - шим на модуль пакета; рантайм лежит только в dsh-orchestrator.
    expect(fs.existsSync(path.join(root, 'scripts', 'guard.mjs'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'scripts', 'lib'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'scripts', 'rules'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'dsh-orchestrator', 'lib', 'store', 'index.mjs'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'dsh-orchestrator', 'bin', 'cli.mjs'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'dsh-orchestrator', 'client.js'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'dsh-orchestrator', 'client-src'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'dsh-orchestrator', 'lib', 'store', 'index.test.mjs'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'scripts', 'data'))).toBe(false);
    // Продуктовых данных нет: объявленный стаб копируется, необъявленный файл - нет.
    expect(fs.existsSync(path.join(root, 'scripts', 'dep-budget.json'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'scripts', 'guard-test-stub-legacy.txt'))).toBe(false);
    // k5981: копия рантайма пакета без продукта - 264 файла lib+bin (~3.35 МБ) и три шима.
    expect(count.files).toBeLessThan(300);
    expect(count.bytes).toBeLessThan(4_000_000);
  });
});
