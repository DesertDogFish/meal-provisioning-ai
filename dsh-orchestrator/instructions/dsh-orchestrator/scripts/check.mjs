#!/usr/bin/env node
// Проверка и установка режима оркестратора.
//
//   node dsh-orchestrator/instructions/dsh-orchestrator/scripts/check.mjs
//   node dsh-orchestrator/instructions/dsh-orchestrator/scripts/check.mjs --install <каталог скилов DSH>/dsh-orchestrator --dry-run
//   node dsh-orchestrator/instructions/dsh-orchestrator/scripts/check.mjs --install <каталог скилов DSH>/dsh-orchestrator [--force]
//
// Проверяет: frontmatter SKILL.md, наличие файлов из таблицы «Что читать дальше»,
// базовые 12 + новые практики (13–25) со статусами, структуру preset/cordis.patch.yml
// (не полноценный YAML-парсер), гигиену инструкций (без продуктовой раскладки project scripts/skills/tasks).
// --install копирует только SKILL.md, references/ и scripts/ (preset ставится отдельно).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (n, d = '') => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d;
};
const flag = (n) => argv.includes('--' + n);
const install = arg('install');
const dryRun = flag('dry-run');
const force = flag('force');
const problems = [];
const notes = [];
const ok = (msg) => notes.push('ok   ' + msg);
const bad = (msg) => problems.push(msg);

// ------------------------------------------------------------------ SKILL.md
const skillFile = path.join(ROOT, 'SKILL.md');
if (!fs.existsSync(skillFile)) bad('нет SKILL.md');
const skill = fs.existsSync(skillFile) ? fs.readFileSync(skillFile, 'utf8') : '';
const fm = skill.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
if (!fm) bad('SKILL.md не начинается с YAML frontmatter (---)');
const meta = {};
if (fm) {
  for (const line of fm[1].split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (m) meta[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, '');
  }
  if (!meta.name) bad('frontmatter: нет name');
  else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(meta.name)) bad('frontmatter: name не kebab-case: ' + meta.name);
  else ok('frontmatter name=' + meta.name);
  if (!meta.description) bad('frontmatter: нет description');
  else if (meta.description.length < 20) bad('frontmatter: description слишком короткий');
  else ok('frontmatter description (' + meta.description.length + ' символов)');
  const unknown = Object.keys(meta).filter((k) => !['name', 'description', 'whenToUse', 'metadata', 'disable-model-invocation', 'user-invocable'].includes(k));
  if (unknown.length) bad('frontmatter: неизвестные ключи ' + unknown.join(', '));
}

// процессные скилы бандла - соседние каталоги instructions/<имя>/SKILL.md (k5978):
// тот же каталог instructions/ сканирует skill-filesystem, поэтому frontmatter обязателен.
const instructionsRoot = path.dirname(ROOT);
const siblingSkills = fs.existsSync(instructionsRoot)
  ? fs.readdirSync(instructionsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'dsh-orchestrator')
    .map((entry) => ({ dir: entry.name, file: path.join(instructionsRoot, entry.name, 'SKILL.md') }))
    .filter((skill) => fs.existsSync(skill.file))
  : [];
for (const sibling of siblingSkills) {
  const text = fs.readFileSync(sibling.file, 'utf8');
  const block = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!block) { bad('процессный скил ' + sibling.dir + ': SKILL.md без YAML frontmatter'); continue; }
  const fields = {};
  for (const line of block[1].split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (match) fields[match[1]] = match[2].trim().replace(/^['"]|['"]$/g, '');
  }
  if (fields.name !== sibling.dir) bad('процессный скил ' + sibling.dir + ': name во frontmatter = ' + (fields.name || 'нет') + ', ожидается имя каталога');
  if (!fields.description || fields.description.length < 20) bad('процессный скил ' + sibling.dir + ': description пустой или короче 20 символов');
  const unknown = Object.keys(fields).filter((k) => !['name', 'description', 'whenToUse', 'metadata', 'disable-model-invocation', 'user-invocable'].includes(k));
  if (unknown.length) bad('процессный скил ' + sibling.dir + ': неизвестные ключи ' + unknown.join(', '));
}
if (siblingSkills.length) ok('процессные скилы бандла: ' + siblingSkills.length + ' SKILL.md с frontmatter');

// ссылки на файлы этого бандла из таблицы «Что читать дальше» и раздела установки
const linked = [...skill.matchAll(/`((?:references\/[^`]+|INSTALL\.md))`/g)].map((m) => m[1]);
const missing = [...new Set(linked)].filter((p) => !fs.existsSync(path.join(ROOT, p)));
if (missing.length) bad('SKILL.md ссылается на отсутствующие файлы: ' + missing.join(', '));
else ok('ссылки SKILL.md существуют (' + new Set(linked).size + ')');

// ------------------------------------------------------------------ практики
const practicesFile = path.join(ROOT, 'references', 'practices.md');
if (!fs.existsSync(practicesFile)) bad('нет references/practices.md');
else {
  const text = fs.readFileSync(practicesFile, 'utf8');
  const rows = [...text.matchAll(/^\|\s*(\d+)\s*\|[^\n]*?\|\s*(перенесено частично|перенесено|не переносится)\s*\|\s*$/gm)];
  const seen = new Set(rows.map((m) => Number(m[1])));
  for (let i = 1; i <= 25; i++) if (!seen.has(i)) bad('practices.md: нет строки практики ' + i + ' со статусом');
  if (seen.size > 25) bad('practices.md: лишние строки практик (ожидается ровно 25)');
  if (!/## Новые практики/.test(text)) bad('practices.md: нет раздела «Новые практики»');
  const partial = rows.filter((m) => m[2] !== 'перенесено').map((m) => Number(m[1]));
  if (partial.length) {
    if (!/## Не переносится \(с причиной\)|## Не переносится/.test(text)) bad('practices.md: есть частичные/неперенесённые практики, но нет раздела причин');
    else ok('практики 1-25 со статусами; причин для ' + partial.join(', '));
  } else ok('все 25 практик перенесены (12 базовых + 13 новых)');
  if (!/журнал практик/i.test(text)) bad('practices.md: не упомянут журнал практик проекта');
  if (!/теор/i.test(text)) bad('practices.md: не упомянуты теории');
}
if (!/## Новые практики/.test(skill)) bad('SKILL.md: нет раздела «Новые практики»');
if (!/## PTC-режим/.test(skill)) bad('SKILL.md: нет раздела «PTC-режим»');
for (const [file, markers] of [
  ['references/gates.md', ['guard_check', 'local-queue', 'ci-reserve', 'worktree', 'closing-iteration', 'setting_show']],
  ['references/iteration.md', ['flow_event', 'spawn_request', 'finalize_slice', 'review_verdict', 'iteration_close', 'worktree_sync']],
  ['references/session-start.md', ['orchestrator_status', 'guard_check', 'pool_show', 'setting_show', 'tick_report']],
  ['references/ptc.md', ['run_code', 'Promise.all', 'ops_edit_file', 'timeoutMs', 'ops_discover_tools']],
  ['references/estimation.md', ['C1', 'C5', 'P50', 'P80', 'MedAPE', 'bias', 'LOO', 'бэктест']],
]) {
  const p = path.join(ROOT, file);
  if (!fs.existsSync(p)) { bad('нет ' + file); continue; }
  const t = fs.readFileSync(p, 'utf8');
  const miss = markers.filter((m) => !t.includes(m));
  if (miss.length) bad(file + ': не упомянуты ' + miss.join(', '));
  else ok(file + ': актуальные маркеры на месте');
}

// ------------------------------------------------------------------ гигиена инструкций
// Инструкции бандла не ссылаются на продуктовую раскладку (project scripts/*.mjs, skills/,
// tasks/, tmp/) и не хардкодят имя проекта: только инструменты плагина, пути бандла и его store.
// Разрешены собственные пути бандла (scripts/check.mjs) и его рантайм-контракт
// (tmp/parked/, tmp/handover-<card>.md, .dsh/orchestrator.db, .dsh/attachments, .dsh/backups).
const docFiles = [];
const walkDocs = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkDocs(full);
    else if (entry.name.endsWith('.md')) docFiles.push(full);
  }
};
for (const entry of ['SKILL.md', 'README.md', 'INSTALL.md', 'ARCHITECTURE.md', 'CHANGELOG.md']) {
  const p = path.join(ROOT, entry);
  if (fs.existsSync(p)) docFiles.push(p);
}
for (const dir of ['docs', 'references']) {
  const p = path.join(ROOT, dir);
  if (fs.existsSync(p)) walkDocs(p);
}
// k5978: гигиена распространяется и на процессные скилы бандла (instructions/<имя>/SKILL.md).
for (const skill of siblingSkills) docFiles.push(skill.file);
const productPathRules = [
  [/meal-provisioning/i, 'имя продукта в инструкции'],
  [/\bAGENTS\.md\b/, 'проектный AGENTS.md'],
  [/process-config\.json/, 'проектный файл конфигурации процесса'],
  [/(?<![\w-])skills\//, 'продуктовый каталог skills/'],
  [/(?<![\w-])tasks\//, 'продуктовый каталог tasks/'],
  [/(?<![\w-])scripts\/(?!check\.mjs)/, 'продуктовые scripts/*.mjs'],
  [/(?<![\w-])tmp\/(?!parked\/|handover-<card>\.md)/, 'продуктовый каталог tmp/'],
];
let hygieneHits = 0;
for (const file of docFiles) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const [re, why] of productPathRules) {
      if (re.test(line)) {
        hygieneHits += 1;
        bad(path.relative(ROOT, file).replaceAll('\\', '/') + ':' + (index + 1) + ': ' + why);
      }
    }
  });
}
if (!hygieneHits) ok('инструкции без продуктовой раскладки (' + docFiles.length + ' доков)');

// k6014: процессные скилы бандла не выдают продуктовые допущения за общую норму.
// Явно помеченный «пример» в строке разрешён: продуктовая иллюстрация не становится правилом.
const processDomainRules = [
  [/\bAGENT TEST\b/i, 'название продуктового полигона'],
  [/поход(?:а|ы|ов|ам|ами|ах|е|у|ом)?\b/i, 'походы как норма'],
  [/полигон/i, 'полигон как норма'],
  [/\bbackend\b/i, 'backend как норма стека'],
  [/\bfrontend\b/i, 'frontend как норма стека'],
  [/бэкенд/i, 'бэкенд как норма стека'],
  [/фронтенд/i, 'фронтенд как норма стека'],
  [/\bфронт(?:а|у|е|ом)?\b/i, 'фронт как норма стека'],
  [/\bpackage\.json\b/i, 'манифест конкретного стека как норма'],
  [/\bpom\.xml\b/i, 'манифест конкретного стека как норма'],
];
// k6014: устаревшие механики, которые противоречат фактическим инструментам и пресетам.
const staleMechanicRules = [
  [/План\s*→\s*апрув\s*→\s*реализация\s*→\s*отчёт\s*→\s*тесты/i, 'старый цикл с plan/approve вместо пресетов coding/review/testing'],
  [/Ревью идёт в том же worktree/i, 'ревью в worktree автора вместо read-only снимка коммита'],
  [/tests-<тема>/i, 'несуществующий формат id карточки тестов'],
];
let processLeakHits = 0;
let staleMechanicHits = 0;
for (const skill of siblingSkills) {
  const lines = fs.readFileSync(skill.file, 'utf8').split(/\r?\n/);
  lines.forEach((line, index) => {
    const place = skill.dir + ':' + (index + 1);
    if (!/пример/i.test(line)) {
      for (const [re, why] of processDomainRules) {
        if (re.test(line)) {
          processLeakHits += 1;
          bad('процессный скил ' + place + ': продуктовое допущение как норма — ' + why);
        }
      }
    }
    for (const [re, why] of staleMechanicRules) {
      if (re.test(line)) {
        staleMechanicHits += 1;
        bad('процессный скил ' + place + ': устаревшая механика — ' + why);
      }
    }
  });
}
if (!processLeakHits) ok('процессные скилы без продуктовых допущений как нормы (' + siblingSkills.length + ')');
if (!staleMechanicHits) ok('процессные скилы без устаревших механик (' + siblingSkills.length + ')');

// ------------------------------------------------------------------ preset
// В бандле package.json и cordis.patch.yml лежат в корне пакета, а SKILL.md — в instructions/.
const bundleFile = (name) => [path.join(ROOT, name), path.resolve(ROOT, '..', '..', name)].find((p) => fs.existsSync(p)) ?? path.join(ROOT, name);
const presetFile = bundleFile('cordis.patch.yml');
if (!fs.existsSync(presetFile)) bad('нет cordis.patch.yml');
else {
  const y = fs.readFileSync(presetFile, 'utf8');
  if (!/^- insert:/m.test(y)) bad('preset: нет верхнего - insert:');
  if (!/name: '@deepseek-ai\/dsh-agent-preset'/m.test(y)) bad('preset: нет строки @deepseek-ai/dsh-agent-preset');
  if (!/^\s+id: orchestrator$/m.test(y)) bad('preset: нет config.id: orchestrator');
  if (!/^\s+plugins:$/m.test(y)) bad('preset: нет config.plugins');
  else if (!/^\s+plugins:\n(?:\s+- id:[^\n]*\n)+/m.test(y)) bad('preset: plugins пуст');
  if (/\t/.test(y)) bad('preset: табы в YAML');
  if (problems.length === 0) ok('preset: структура (insert, agent-preset, id, plugins)');
}
const presetPkg = bundleFile('package.json');
if (!fs.existsSync(presetPkg)) bad('нет package.json');
else {
  const pkg = JSON.parse(fs.readFileSync(presetPkg, 'utf8'));
  if (!pkg.dsh?.bundle?.patch) bad('package.json: нет dsh.bundle.patch');
  else ok('package.json: dsh.bundle.patch=' + pkg.dsh.bundle.patch);
}

// ------------------------------------------------------------------ итог
console.log(notes.join('\n'));
if (problems.length) {
  console.error('\nПРОБЛЕМЫ (' + problems.length + '):');
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log('\nрежим оркестратора: проверки пройдены');

// ------------------------------------------------------------------ установка
if (install) {
  const target = path.resolve(process.cwd(), install);
  const files = ['SKILL.md', 'references', 'scripts'];
  const plan = [];
  for (const entry of files) {
    const from = path.join(ROOT, entry);
    if (!fs.existsSync(from)) continue;
    const walk = (p) => {
      const stat = fs.statSync(p);
      if (stat.isDirectory()) for (const child of fs.readdirSync(p)) walk(path.join(p, child));
      else plan.push({ from: p, rel: path.relative(ROOT, p), size: stat.size });
    };
    walk(from);
  }
  plan.push({ from: path.join(ROOT, 'INSTALL.md'), rel: 'INSTALL.md', size: fs.statSync(path.join(ROOT, 'INSTALL.md')).size });
  const exists = fs.existsSync(target);
  if (exists && !force) {
    console.error('\nустановка: ' + target + ' уже существует (нужен --force для перезаписи)');
    process.exit(2);
  }
  if (!/skills[\\/][^\\/]+$/.test(target)) console.error('предупреждение: каталог не похож на <root>/skills/<name> (DSH ищет только на глубине 1)');
  console.log('\nустановка в ' + target + (dryRun ? ' (dry-run, ничего не пишется)' : ''));
  for (const f of plan) console.log((dryRun ? '  would copy ' : '  copy ') + f.rel + ' (' + f.size + ' b)');
  if (!dryRun) {
    for (const f of plan) {
      const to = path.join(target, f.rel);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(f.from, to);
    }
    console.log('готово: ' + plan.length + ' файлов');
  }
}
