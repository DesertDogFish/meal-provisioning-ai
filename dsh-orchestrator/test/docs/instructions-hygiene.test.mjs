// k5979: инструкции бандла — только на инструменты плагина и пути пакета.
// Док-тест дублирует гигиену check.mjs: продуктовой раскладки (scripts/*.mjs проекта,
// skills/, tasks/, tmp/, process-config.json, AGENTS.md, имя продукта) в доках быть не должно,
// а сам check.mjs обязан ловить такие ссылки.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, it } from 'node:test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.resolve(HERE, '../..');
const INSTRUCTIONS_ROOT = path.join(PACKAGE_DIR, 'instructions');
const SKILL_ROOT = path.join(INSTRUCTIONS_ROOT, 'dsh-orchestrator');

// Те же правила, что в scripts/check.mjs (один владелец — сам check.mjs; тест ловит регресс
// и не даёт ослабить правило, не заметив этого).
const PRODUCT_RULES = [
  [/meal-provisioning/i, 'имя продукта'],
  [/\bAGENTS\.md\b/, 'проектный AGENTS.md'],
  [/process-config\.json/, 'проектный файл конфигурации процесса'],
  [/(?<![\w-])skills\//, 'продуктовый каталог skills/'],
  [/(?<![\w-])tasks\//, 'продуктовый каталог tasks/'],
  [/(?<![\w-])scripts\/(?!check\.mjs)/, 'продуктовые scripts/*.mjs'],
  [/(?<![\w-])tmp\/(?!parked\/|handover-<card>\.md)/, 'продуктовый каталог tmp/'],
];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.md')) out.push(full);
  }
  return out;
}

// k5978: гигиена распространяется на все процессные скилы бандла (instructions/<имя>/SKILL.md).
const docs = walk(INSTRUCTIONS_ROOT);
const rel = (file) => path.relative(INSTRUCTIONS_ROOT, file).replaceAll('\\', '/');

const tempDirs = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function copyBundle() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-orchestrator-docs-'));
  tempDirs.push(dir);
  const root = path.join(dir, 'dsh-orchestrator');
  fs.mkdirSync(path.join(root, 'instructions'), { recursive: true });
  fs.copyFileSync(path.join(PACKAGE_DIR, 'package.json'), path.join(root, 'package.json'));
  fs.copyFileSync(path.join(PACKAGE_DIR, 'cordis.patch.yml'), path.join(root, 'cordis.patch.yml'));
  fs.cpSync(INSTRUCTIONS_ROOT, path.join(root, 'instructions'), { recursive: true });
  return path.join(root, 'instructions/dsh-orchestrator');
}

function runCheck(skillRoot) {
  return spawnSync(process.execPath, [path.join(skillRoot, 'scripts/check.mjs')], {
    cwd: skillRoot, encoding: 'utf8',
  });
}

describe('k5979: инструкции бандла без продуктовой раскладки', () => {
  it('сканируются все доки режима (SKILL, README, INSTALL, ARCHITECTURE, CHANGELOG, docs, references)', () => {
    const names = new Set(docs.map(rel));
    for (const required of [
      'SKILL.md', 'README.md', 'INSTALL.md', 'ARCHITECTURE.md', 'CHANGELOG.md',
      'docs/tools.md', 'references/gates.md', 'references/iteration.md',
      'references/practices.md', 'references/ptc.md', 'references/session-start.md',
    ]) assert.ok(names.has('dsh-orchestrator/' + required), 'нет дока ' + required);
    // k5978: 11 процессных скилов бандла лежат в instructions/<имя>/SKILL.md
    for (const skill of ['dsh-orchestrator', 'principles', 'kanban-workflow', 'coding-rules', 'fix-bug',
      'test-task', 'create-task', 'close-task', 'subagent-brief', 'retro', 'research-tools']) {
      assert.ok(names.has(skill + '/SKILL.md'), 'нет процессного скила бандла ' + skill);
    }
    assert.ok(docs.length >= 22, 'доков: ' + docs.length);
  });

  it('ни один док не ссылается на scripts/*.mjs проекта, skills/, tasks/, tmp/ и имя продукта', () => {
    const hits = [];
    for (const file of docs) {
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((line, index) => {
        for (const [re, why] of PRODUCT_RULES) {
          if (re.test(line)) hits.push(rel(file) + ':' + (index + 1) + ': ' + why + ': ' + line.trim().slice(0, 120));
        }
      });
    }
    assert.deepEqual(hits, []);
  });

  it('в доках нет legacy-запусков через node scripts/ и process-config.json', () => {
    const text = docs.map((file) => fs.readFileSync(file, 'utf8')).join('\n');
    assert.equal(/node\s+scripts\//.test(text), false, 'legacy CLI через node scripts/ в инструкциях');
    assert.equal(/process-config\.json/.test(text), false, 'process-config.json в инструкциях');
    assert.equal(/meal-provisioning/i.test(text), false, 'имя продукта в инструкциях');
  });

  it('check.mjs на текущем каноне зелёный', () => {
    const result = runCheck(SKILL_ROOT);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /проверки пройдены/);
  });

  it('check.mjs красный, если в док вернули продуктовый scripts/*.mjs', () => {
    const root = copyBundle();
    const gates = path.join(root, 'references/gates.md');
    fs.appendFileSync(gates, '\n- `node scripts/guard.mjs --strict` — старый запуск.\n', 'utf8');
    const result = runCheck(root);
    assert.equal(result.status, 1, 'check.mjs должен упасть на продуктовом scripts/*.mjs');
    assert.match(result.stderr, /продуктовые scripts\/*\.mjs|scripts\//);
  });

  it('k5978: check.mjs красный, если процессный скил бандла ссылается на продуктовый skills/', () => {
    const root = copyBundle();
    const rules = path.join(root, '..', 'coding-rules', 'SKILL.md');
    fs.appendFileSync(rules, '\n- см. skills/domain-rules.md\n', 'utf8');
    const result = runCheck(root);
    assert.equal(result.status, 1, 'check.mjs должен упасть на продуктовом skills/ в скиле бандла');
    assert.match(result.stderr, /продуктовый каталог skills/);
  });

  it('check.mjs красный на хардкоде имени продукта', () => {
    const root = copyBundle();
    const readme = path.join(root, 'README.md');
    fs.appendFileSync(readme, '\nПлагин-оркестратор проекта meal-provisioning.\n', 'utf8');
    const result = runCheck(root);
    assert.equal(result.status, 1, 'check.mjs должен упасть на имени продукта');
    assert.match(result.stderr, /имя продукта/);
  });

  it('k6014: check.mjs красный, если процессный скил выдаёт продуктовое допущение за норму', () => {
    const root = copyBundle();
    const principles = path.join(root, '..', 'principles', 'SKILL.md');
    fs.appendFileSync(principles, '\nПроверка идёт только на бэкенде и в походах.\n', 'utf8');
    const result = runCheck(root);
    assert.equal(result.status, 1, 'check.mjs должен упасть на продуктовом допущении');
    assert.match(result.stderr, /продуктовое допущение как норма/);
  });

  it('k6014: явно помеченный пример не становится нормой и не валит check.mjs', () => {
    const root = copyBundle();
    const principles = path.join(root, '..', 'principles', 'SKILL.md');
    fs.appendFileSync(principles, '\nПример: бэкенд и походы здесь только иллюстрация.\n', 'utf8');
    const result = runCheck(root);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });

  it('k6014: check.mjs красный на устаревшей механике в процессном скиле', () => {
    const root = copyBundle();
    const kanban = path.join(root, '..', 'kanban-workflow', 'SKILL.md');
    fs.appendFileSync(kanban, '\nРевью идёт в том же worktree, где кодил автор.\n', 'utf8');
    const result = runCheck(root);
    assert.equal(result.status, 1, 'check.mjs должен упасть на устаревшей механике');
    assert.match(result.stderr, /устаревшая механика/);
  });
});
