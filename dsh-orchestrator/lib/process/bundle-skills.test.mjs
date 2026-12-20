// k5978: процессные скилы - в бандле, проектные - необязательная строка по реально найденным файлам.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, it } from 'node:test';

import {
  BUNDLE_SKILLS, INSTRUCTIONS_ROOT, bundleSkillFile, installedBundleSkills,
  listProductSkills, renderBundleSkillLines, renderProjectSkillsLine,
} from './bundle-skills.mjs';

const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tempDirs = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('k5978: процессные скилы бандла', () => {
  it('в реестре 11 процессных скилов, и у каждого есть instructions/<имя>/SKILL.md с frontmatter', () => {
    const names = Object.keys(BUNDLE_SKILLS);
    assert.equal(names.length, 11);
    assert.deepEqual(installedBundleSkills().sort(), [...names].sort());
    for (const name of names) {
      const file = bundleSkillFile(name);
      assert.ok(file.startsWith(INSTRUCTIONS_ROOT), name);
      const text = fs.readFileSync(file, 'utf8');
      assert.match(text, new RegExp('^---\\r?\\nname: ' + name + '\\r?\\n'), name + ': frontmatter name');
      assert.match(text, /description: .{20,}/, name + ': description');
      assert.ok(text.split('\n').length > 10, name + ': содержательный скил');
    }
    // канонический режим оркестратора - тот же каталог instructions/, что сканирует skill-filesystem
    assert.ok(fs.existsSync(path.join(INSTRUCTIONS_ROOT, 'dsh-orchestrator', 'SKILL.md')));
  });

  it('неизвестное имя скила - явная ошибка, а не тихий путь в никуда', () => {
    assert.throws(() => bundleSkillFile('unknown-skill'), /неизвестный процессный скил/);
    assert.throws(() => bundleSkillFile('constructor'), /неизвестный процессный скил/);
  });

  it('строки брифа: имя, назначение, без дублей и неизвестных имён', () => {
    const lines = renderBundleSkillLines(['coding-rules', 'fix-bug', 'coding-rules', 'нет-такого']);
    assert.equal(lines.length, 2);
    assert.match(lines[0], /^- `coding-rules` \(скил бандла\) — /);
    assert.match(lines[1], /^- `fix-bug` \(скил бандла\) — /);
    assert.deepEqual(renderBundleSkillLines([]), []);
  });
});

describe('k5978: проектные скилы необязательны', () => {
  it('чистый репозиторий без каталога проектных скилов - пусто, без висячих путей', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-skills-clean-'));
    tempDirs.push(root);
    assert.deepEqual(listProductSkills({ root, settings: { skillsDir: 'skills' } }), []);
    assert.equal(renderProjectSkillsLine({ root, settings: { skillsDir: 'skills' } }), '');
  });

  it('перечисляются только реально существующие .md и */SKILL.md, без README и мусора', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-skills-project-'));
    tempDirs.push(root);
    const dir = path.join(root, 'skills');
    fs.mkdirSync(path.join(dir, 'mock-port'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'empty-dir'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'domain-rules.md'), '# домен\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'README.md'), '# индекс\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'не скил\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'mock-port', 'SKILL.md'), '---\nname: mock-port\n---\n', 'utf8');
    const files = listProductSkills({ root, settings: { skillsDir: 'skills' } });
    assert.deepEqual(files, ['skills/domain-rules.md', 'skills/mock-port/SKILL.md']);
    const line = renderProjectSkillsLine({ root, settings: { skillsDir: 'skills' } });
    assert.match(line, /Проектные скилы \(домен проекта, опционально\)/);
    assert.ok(line.includes('`skills/domain-rules.md`'));
    assert.ok(!line.includes('README.md'));
    assert.ok(!line.includes('notes.txt'));
  });

  it('каталог задаётся настройкой product.skillsDir; пустая строка отключает подсказку', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-skills-custom-'));
    tempDirs.push(root);
    fs.mkdirSync(path.join(root, 'docs', 'project-skills'), { recursive: true });
    fs.writeFileSync(path.join(root, 'docs', 'project-skills', 'ui.md'), '# UI\n', 'utf8');
    assert.deepEqual(listProductSkills({ root, settings: { skillsDir: 'docs/project-skills' } }), ['docs/project-skills/ui.md']);
    assert.deepEqual(listProductSkills({ root, settings: { skillsDir: 'other' } }), []);
    assert.deepEqual(listProductSkills({ root, settings: { skillsDir: '' } }), []);
    assert.equal(renderProjectSkillsLine({ root, settings: { skillsDir: '' } }), '');
  });
});

describe('k5978: рантайм брифов и флоу не хардкодит продуктовые skills/', () => {
  it('в исходниках брифов/флоу/правил нет литерала skills/ продукта', () => {
    for (const rel of [
      'lib/services/brief.mjs',
      'lib/services/flow-launch.mjs',
      'lib/cli/flow.mjs',
      'lib/process/role-craft.mjs',
      'lib/process/slice-rules.mjs',
      'lib/process/bundle-skills.mjs',
    ]) {
      const text = fs.readFileSync(path.join(PACKAGE_DIR, rel), 'utf8');
      assert.equal(/skills\//.test(text), false, rel + ': остался литерал skills/');
    }
  });
});
