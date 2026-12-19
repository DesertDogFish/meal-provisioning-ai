// k5927: скилл оценки — процессный, живёт только в бандле (@local/dsh-orchestrator).
// Продуктовая копия skills/estimation.md удалена; ссылки ведут в бандл, дублей нет.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const BUNDLE_REF = 'dsh-orchestrator/instructions/dsh-orchestrator/references/estimation.md';
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const walk = (dir) => {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
};
const rel = (p) => path.relative(REPO, p).replaceAll('\\', '/');

describe('k5927: скилл оценки только в бандле, не в продукте', () => {
  it('продуктовый skills/estimation.md удалён, файл в бандле на месте', () => {
    assert.equal(fs.existsSync(path.join(REPO, 'skills/estimation.md')), false);
    assert.equal(fs.existsSync(path.join(REPO, BUNDLE_REF)), true);
  });

  it('AGENTS.md и skills/orchestrator.md направляют в бандл и не ссылаются на skills/estimation.md', () => {
    for (const file of ['AGENTS.md', 'skills/orchestrator.md']) {
      const text = read(file);
      assert.ok(text.includes(BUNDLE_REF), file + ': нет ссылки на ' + BUNDLE_REF);
      assert.equal(text.includes('skills/estimation.md'), false, file + ': осталась ссылка skills/estimation.md');
    }
  });

  it('docs/grill-research.md упоминает бандл и не содержит старый путь', () => {
    const text = read('docs/grill-research.md');
    assert.ok(text.includes(BUNDLE_REF));
    assert.equal(text.includes('skills/estimation.md'), false);
  });

  it('в skills/, docs/, scripts/, AGENTS.md, README.md нет ссылок skills/estimation.md', () => {
    const files = [
      path.join(REPO, 'AGENTS.md'),
      path.join(REPO, 'README.md'),
      ...walk(path.join(REPO, 'skills')),
      ...walk(path.join(REPO, 'docs')),
      ...walk(path.join(REPO, 'scripts')),
    ].filter((f) => /\.(md|mjs|js)$/.test(f));
    const stale = files.filter((f) => fs.readFileSync(f, 'utf8').includes('skills/estimation.md')).map(rel);
    assert.deepEqual(stale, []);
    assert.ok(files.length >= 50, 'просканировано файлов: ' + files.length);
  });
});
