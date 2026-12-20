// Тесты scripts/brief.mjs: что агент получает в руки и чего бриф НЕ делает.
// k2302: генерация брифа не трогает стенд - --inject-only не вызывает бэкенд вовсе.
import { afterEach, beforeEach, describe, it } from 'node:test';
import { expect } from '../../testlib/expect.mjs';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { openStore } from '../../lib/store/index.mjs';
import { seedBoardStore } from '../../testlib/seed-board-store.mjs';
import { commitRepo, initRepo } from '../../testlib/repo-fixture.mjs';
import { copyScriptsFixture, projectFixture } from '../../testlib/fixtures.mjs';
import { processStepsInBrief } from '../../lib/process/coder-brief.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const fixture = projectFixture({ root: ROOT, id: import.meta.url });
const REGISTRY = '| # | дата | гипотеза | предсказание | статус |\n|---|---|---|---|---|\n';
const CARD = {
  id: 'k1',
  columnId: 'c1',
  title: 'задача k1',
  note: 'Задача: tasks/t.md\nКратко: починить парсер дат в отчёте',
  complexity: 2,
  estimateMinutes: 20,
  label: null,
  comments: [],
  images: [],
};

/** Фейковый backend.mjs: пишет вызовы в backend-calls.txt - бриф не должен его звать. */
const FAKE_BACKEND = `import fs from 'node:fs';
const cmd = process.argv[2] || 'status';
fs.appendFileSync('backend-calls.txt', cmd + '\\n');
console.log('порт 8080: не слушает | API: не отвечает (нет ответа)');
`;

let dir = null;

function makeProject() {
  dir = fixture.reset('brief', (d) => {
    fs.mkdirSync(path.join(d, 'tasks'), { recursive: true });
    copyScriptsFixture(d, ['brief.mjs', 'brief-env.mjs', 'blocked-reasons.mjs', 'hypotheses.mjs', 'process-budget.mjs']);
    initRepo(d, 'base');
  }).dir;
  fs.writeFileSync(path.join(dir, 'scripts', 'backend.mjs'), FAKE_BACKEND, 'utf8');
  fs.writeFileSync(path.join(dir, 'scripts', 'inject-template.md'), '[правило-один] текст правила\n[не-коммить] **Не коммить**\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 't.md'), 'Status: READY\n', 'utf8');
  fs.writeFileSync(
    path.join(dir, 'tasks', 'improvement-cycle.md'),
    REGISTRY +
      '| H1 | 12.12 | базовая | p | проверяется |\n' +
      '| H2 | 12.12 | вторая открытая | p | проверяется |\n' +
      '| H3 | 12.12 | закрытая | p | подтверждена |\n' +
      '- Наблюдение по H1 (итерация 9): x\n' +
      '- Наблюдение по H2 (итерация 10): y\n',
    'utf8',
  );
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), '## Итерация 10 · k1\nx\n', 'utf8');
  fs.writeFileSync(path.join(dir, '.dsh-kanban.json'), JSON.stringify({ cards: [CARD], completedColumnId: 'c4' }), 'utf8');
  // Рантайм читает доску из store: фикстура импортируется до первого запуска брифа.
  seedBoardStore({ boardFile: path.join(dir, '.dsh-kanban.json'), storeFile: path.join(dir, '.dsh', 'orchestrator.db') });
  commitRepo(dir, 'base');
}

/** Прогон брифа в фикстуре: код, вывод, миллисекунды, вызовы фейкового backend.mjs. */
function runBrief(args = [], env = {}, agent = 'probe') {
  const t0 = Date.now();
  const res = spawnSync('node', ['scripts/brief.mjs', '--card', 'k1', '--agent', agent, '--out', 'brief.md', ...args], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 30000,
    env: { ...process.env, ...env },
  });
  const code = res.status ?? (res.error ? 1 : 0);
  const out = `${res.stdout || ''}${res.stderr || ''}`;
  const ms = Date.now() - t0;
  const briefPath = path.join(dir, 'brief.md');
  const brief = fs.existsSync(briefPath) ? fs.readFileSync(briefPath, 'utf8') : '';
  const callsPath = path.join(dir, 'backend-calls.txt');
  const calls = fs.existsSync(callsPath) ? fs.readFileSync(callsPath, 'utf8').trim().split('\n').filter(Boolean) : [];
  return { code, out, ms, brief, calls };
}

const LITE_SETTINGS = { enabled: true, skipPlan: true, skipReview: true, brief: 'minimal', nonUiOnly: true, maxFiles: 3, maxLines: 40 };

/** Настройки процесса фикстуры в store: lite-поток включён/выключен (файл рантайм не читает). */
function writeProcessConfig(liteWork = LITE_SETTINGS) {
  const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
  try {
    store.settings.set('pool.branch', 'main');
    for (const [key, value] of Object.entries(liteWork)) store.settings.set('liteWork.' + key, value);
  } finally {
    store.close();
  }
}

/** Заполнить store фикстуры слоями «Роли и Соул»: Соул владельца и вставки оркестратора. */
function seedRolePrompt(role, soul, insertions = []) {
  const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
  try {
    if (soul) store.settings.set(`role.soul.${role}`, soul);
    if (insertions.length) store.settings.set(`role.insertions.${role}`, insertions);
  } finally {
    store.close();
  }
}

/** Заполнить store фикстуры инжект-правилами (k5902): источник рантайма брифа. */
function seedInjectRules(rules) {
  const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
  try {
    for (const rule of rules) store.injects.add(rule);
  } finally {
    store.close();
  }
}

/** k5895: лимиты бюджета инжекта в store-настройках фикстуры. */
function seedInjectLimits(limits = {}) {
  const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
  try {
    if (limits.blocks !== undefined) store.settings.set('brief.injectBlocks', limits.blocks);
    if (limits.kb !== undefined) store.settings.set('brief.injectKb', limits.kb);
  } finally {
    store.close();
  }
}

/** Прогон lite-брифа: без --card, только задание/файлы/правила. */
function runLite(args = []) {
  const res = spawnSync('node', ['scripts/brief.mjs', '--lite', '--agent', 'probe', '--out', 'brief.md', ...args], { cwd: dir, encoding: 'utf8', timeout: 30000 });
  const code = res.status ?? (res.error ? 1 : 0);
  const out = `${res.stdout || ''}${res.stderr || ''}`;
  const briefPath = path.join(dir, 'brief.md');
  const brief = fs.existsSync(briefPath) ? fs.readFileSync(briefPath, 'utf8') : '';
  return { code, out, brief };
}

describe('brief.mjs', () => {
  beforeEach(() => {
    makeProject();
  });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('--inject-only: только инжект, backend не вызывается', () => {
    const r = runBrief(['--inject-only']);
    expect(r.code).toBe(0);
    // k5896: гипотезы выведены в экспорт-архив - бриф их больше не несёт.
    expect(r.out).not.toMatch(/Гипотеза цикла/);
    expect(r.out).toMatch(/Практики \(docs\/practices\.md/);
    expect(r.calls).toEqual([]); 
    expect(r.ms).toBeLessThan(5000);
  });

  it('Соул роли и вставки оркестратора из store попадают в бриф в порядке Соул → вставки → инжект', () => {
    const soul = 'СОУЛ ВЛАДЕЛЬЦА: сначала тесты, потом код.';
    const insertions = [
      { author: 'lead', text: 'ВСТАВКА 1: не трогай чужие файлы.', ts: '2026-12-19T07:00:00.000Z' },
      { author: 'lead', text: 'ВСТАВКА 2: дифф минимальный.', ts: '2026-12-19T07:01:00.000Z' },
    ];
    seedRolePrompt('coder', soul, insertions);
    const r = runBrief([], {}, 'coder-62h');
    expect(r.code).toBe(0);
    const positions = [soul, insertions[0].text, insertions[1].text, '[правило-один]'].map((part) => r.brief.indexOf(part));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it('k5902: Соул и вставки только своей роли - чужая роль в бриф не попадает', () => {
    seedRolePrompt('coder', 'СОУЛ КОДЕРА: свой текст.', [{ author: 'lead', text: 'ВСТАВКА КОДЕРА', ts: '2026-12-19T07:00:00.000Z' }]);
    seedRolePrompt('reviewer', 'СОУЛ РЕВЬЮЕРА: чужой текст.', [{ author: 'lead', text: 'ВСТАВКА РЕВЬЮЕРА', ts: '2026-12-19T07:00:00.000Z' }]);
    const r = runBrief([], {}, 'coder-62h');
    expect(r.code).toBe(0);
    expect(r.brief).toContain('СОУЛ КОДЕРА: свой текст.');
    expect(r.brief).toContain('ВСТАВКА КОДЕРА');
    expect(r.brief).not.toContain('СОУЛ РЕВЬЮЕРА');
    expect(r.brief).not.toContain('ВСТАВКА РЕВЬЮЕРА');
  });

  it('k5902: инжект из store по роли/условию; чужая роль, условие и неактивные не попадают, шаблон не влияет', () => {
    seedInjectRules([
      { id: 'store-coder', text: 'ПРАВИЛО STORE ДЛЯ КОДЕРА', condition: { role: 'coder' }, evidence: 'k5902: 1 тест' },
      { id: 'store-feat', text: 'ПРАВИЛО STORE ДЛЯ FEAT', condition: { type: 'feat' }, evidence: 'k5902: 1 тест' },
      { id: 'store-review', text: 'ПРАВИЛО STORE ДЛЯ РЕВЬЮЕРА', condition: { role: 'reviewer' }, evidence: 'k5902: 1 тест' },
      { id: 'store-tag', text: 'ПРАВИЛО STORE ДЛЯ UI-ТЕГА', condition: { tags: ['ui'] }, evidence: 'k5902: 1 тест' },
      { id: 'store-file', text: 'ПРАВИЛО STORE ДЛЯ ФАЙЛА', condition: { files: 'src/other.ts' }, evidence: 'k5902: 1 тест' },
      { id: 'store-paused', text: 'ПРАВИЛО STORE PAUSED', condition: { role: 'coder' }, evidence: 'k5902: 1 тест', status: 'paused' },
      { id: 'store-archived', text: 'ПРАВИЛО STORE ARCHIVED', condition: { role: 'coder' }, evidence: 'k5902: 1 тест', status: 'archived' },
      { id: 'store-no-evidence', text: 'ПРАВИЛО STORE БЕЗ ДОКАЗАТЕЛЬСТВА', condition: { role: 'coder' }, evidence: '   ' },
    ]);
    const first = runBrief([], {}, 'coder-62h');
    expect(first.code).toBe(0);
    expect(first.brief).toContain('[store-coder] ПРАВИЛО STORE ДЛЯ КОДЕРА');
    expect(first.brief).toContain('[store-feat] ПРАВИЛО STORE ДЛЯ FEAT');
    for (const absent of ['[store-review]', '[store-tag]', '[store-file]', '[store-paused]', '[store-archived]', '[store-no-evidence]']) {
      expect(first.brief).not.toContain(absent);
    }
    // Store-записи есть - файловый шаблон в рантайме не участвует.
    expect(first.brief).not.toContain('[правило-один]');
    expect(first.brief).not.toContain('[не-коммить]');

    fs.writeFileSync(path.join(dir, 'scripts', 'inject-template.md'), '[файловый-маркер] ФАЙЛ НЕ ДОЛЖЕН ВЛИЯТЬ\n', 'utf8');
    const second = runBrief([], {}, 'coder-62h');
    expect(second.code).toBe(0);
    expect(second.brief).toContain('[store-coder] ПРАВИЛО STORE ДЛЯ КОДЕРА');
    expect(second.brief).not.toContain('[файловый-маркер]');
  });

  it('k5895: активное правило по условию в брифе; другая роль/архив не попадают; лимит соблюдён; paused возвращается', () => {
    seedInjectRules([
      { id: 'active-strong', text: 'СИЛЬНОЕ ПРАВИЛО ДЛЯ КОДЕРА\nвторая строка', condition: { role: 'coder' }, evidence: 'n=12, k5902: 1 тест', score: 10 },
      { id: 'active-weak', text: 'СЛАБОЕ ПРАВИЛО ДЛЯ КОДЕРА', condition: { role: 'coder' }, evidence: 'k5902: 1 тест', score: 1 },
      { id: 'other-role', text: 'ПРАВИЛО ДЛЯ РЕВЬЮЕРА', condition: { role: 'reviewer' }, evidence: 'k5902: 1 тест', score: 100 },
      { id: 'archived-rule', text: 'АРХИВНОЕ ПРАВИЛО', condition: { role: 'coder' }, evidence: 'k5902: 1 тест', score: 100, status: 'archived' },
    ]);
    seedInjectLimits({ blocks: 1, kb: 8 });
    const first = runBrief([], {}, 'coder-62h');
    expect(first.code).toBe(0);
    expect(first.brief).toContain('[active-strong] СИЛЬНОЕ ПРАВИЛО ДЛЯ КОДЕРА');
    expect(first.brief).toContain('условие: role=coder');
    expect(first.brief).toContain('доказательство: n=12, k5902: 1 тест');
    expect(first.brief).not.toContain('[active-weak]');
    expect(first.brief).not.toContain('[other-role]');
    expect(first.brief).not.toContain('[archived-rule]');
    // В инжект-секции ровно один бюджетный блок (ядро шаблона не подмешивается, записей store достаточно).
    const ruleLines = first.brief.split('\n').filter((line) => /^\[[a-zа-яё0-9_-]+\]/i.test(line));
    expect(ruleLines.length).toBe(1);
    // Исключённая не удалена, а paused с причиной; архив остался архивом.
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      const weak = store.injects.get('active-weak');
      expect(weak.status).toBe('paused');
      expect(weak.text).toContain('СЛАБОЕ ПРАВИЛО');
      expect(weak.reason).toMatch(/inject_over_budget/);
      expect(store.injects.get('archived-rule').status).toBe('archived');
      expect(store.events.list({ kind: 'inject_over_budget', limit: 10 }).length).toBe(1);
    } finally {
      store.close();
    }
    // Лимит поднят - paused возвращается в бриф.
    seedInjectLimits({ blocks: 2 });
    const second = runBrief([], {}, 'coder-62h');
    expect(second.code).toBe(0);
    expect(second.brief).toContain('[active-strong]');
    expect(second.brief).toContain('[active-weak]');
    expect(second.brief).not.toContain('[other-role]');
    expect(second.brief).not.toContain('[archived-rule]');
  });

  it('k5902: --inject-only печатает правила из store, а не файловый шаблон', () => {
    seedInjectRules([
      { id: 'store-coder', text: 'ПРАВИЛО STORE ДЛЯ КОДЕРА', condition: { role: 'coder' }, evidence: 'k5902: 1 тест' },
    ]);
    const r = runBrief(['--inject-only'], {}, 'coder-62h');
    expect(r.code).toBe(0);
    expect(r.out).toContain('[store-coder] ПРАВИЛО STORE ДЛЯ КОДЕРА');
    expect(r.out).not.toContain('[правило-один]');
  });

  it('k5966: бриф кодера без процессной обвязки - тесты среза и отчёт вместо коммита/guard/метрик', () => {
    const r = runBrief([], {}, 'coder-62h');
    expect(r.code).toBe(0);
    expect(r.brief).toContain('## Тесты среза');
    expect(r.brief).toContain('- границы:');
    expect(r.brief).toContain('ничего не коммить');
    expect(r.brief).not.toContain('## Блокеры');
    expect(r.brief).not.toContain('agent-timer.mjs stage');
    expect(r.brief).not.toContain('Не коммить в main');
    expect(r.brief).not.toContain('skills/kanban-workflow.md');
    expect(processStepsInBrief(r.brief)).toEqual([]);
  });

  it('k5967: бриф кодера - выжимка карточки без процессных блоков и без обязательных скилов', () => {
    const r = runBrief([], {}, 'coder-62h');
    expect(r.code).toBe(0);
    expect(r.brief).not.toContain('## Снимок фактов');
    expect(r.brief).not.toContain('## Aegis-практики');
    expect(r.brief).not.toContain('Прочитать скилы (обязательно');
    // k5978: у кодера краткий бриф - скилы бандла называет ремесло, отдельного списка нет
    expect(r.brief).not.toContain('## Скилы бандла');
    expect(r.brief).toContain('coding-rules');
    expect(r.brief).not.toContain('skills/');
    expect(r.brief).not.toContain('Файл задачи:');
    expect(r.brief).not.toContain('Правило: флейк');
    expect(r.brief).not.toContain('## Правила среза');
    expect(r.brief).not.toContain('agent-timer.mjs stage');
    expect(processStepsInBrief(r.brief)).toEqual([]);
    expect(r.brief.length).toBeLessThan(1400);
  });

  it('k5978: в чистом репозитории без skills/ бриф не содержит висячих путей и перечисляет скилы бандла', () => {
    for (const agent of ['coder-62h', 'review-62h', 'test-62h']) {
      const r = runBrief([], {}, agent);
      expect(r.code).toBe(0);
      expect(r.brief).not.toContain('skills/');
      expect(r.brief).toContain('coding-rules');
      if (agent !== 'coder-62h') expect(r.brief).toContain('## Скилы бандла');
    }
    const inj = runBrief(['--inject-only'], {}, 'review-62h');
    expect(inj.code).toBe(0);
    expect(inj.out).not.toContain('skills/');
    expect(inj.out).toContain('скилы бандла');
  });

  it('k5978: проектные скилы подключаются необязательно из реально существующего каталога настройки', () => {
    fs.mkdirSync(path.join(dir, 'skills'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'skills', 'domain-rules.md'), '# доменные правила\n', 'utf8');
    const r = runBrief([], {}, 'review-62h');
    expect(r.code).toBe(0);
    expect(r.brief).toContain('Проектные скилы (домен проекта, опционально)');
    expect(r.brief).toContain('skills/domain-rules.md');
    expect(r.brief).toContain('## Скилы бандла');
    // product.skillsDir = '' отключает подсказку даже при наличии каталога
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try { store.settings.set('product.skillsDir', ''); } finally { store.close(); }
    const off = runBrief([], {}, 'review-62h');
    expect(off.code).toBe(0);
    expect(off.brief).not.toContain('skills/domain-rules.md');
  });

  it('k5969: бриф каждой роли содержит своё ремесло; кодер - ссылку на проектные скилы', () => {
    for (const [agent, title] of [['coder-62h', 'кодер'], ['review-62h', 'ревьюер'], ['test-62h', 'тестер']]) {
      const r = runBrief([], {}, agent);
      expect(r.code).toBe(0);
      expect(r.brief).toContain('## Ремесло: ' + title);
      expect(r.brief).toMatch(/проектные скилы/i);
      for (const other of ['кодер', 'ревьюер', 'тестер'].filter((t) => t !== title)) {
        expect(r.brief).not.toContain('## Ремесло: ' + other);
      }
    }
  });

  it('k5969: размер брифа печатается числами (символы, строки, оценка токенов)', () => {
    const r = runBrief([], {}, 'coder-62h');
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/\d+ символов · \d+ строк · ~\d+ токенов/);
  });

  it('k5966: бриф кодера короче общего - минимум токенов', () => {
    const coder = runBrief([], {}, 'coder-62h');
    const reviewer = runBrief([], {}, 'review-62h');
    expect(coder.code).toBe(0);
    expect(reviewer.code).toBe(0);
    expect(coder.brief.length).toBeLessThan(reviewer.brief.length);
  });

  it('k5966: бриф ревьюера сохраняет процессные шаги (регресс не задет)', () => {
    const r = runBrief([], {}, 'review-62h');
    expect(r.code).toBe(0);
    expect(r.brief).toContain('## Блокеры');
    expect(r.brief).toContain('agent-timer.mjs stage');
    expect(r.brief).toContain('Не коммить в main');
  });

  it('пустой Соул: блок Соула и вставок в брифе не выводится', () => {
    const r = runBrief([], {}, 'coder-62h');
    expect(r.code).toBe(0);
    expect(r.brief).not.toMatch(/### вставка/);
    expect(r.brief).not.toContain('СОУЛ');
    expect(r.brief).toContain('[правило-один]');
  });

  it('архивное знание не попадает в бриф: нет блока теории и записей архива', () => {
    fs.mkdirSync(path.join(dir, 'tasks', 'archive'), { recursive: true });
    const archivedH = '| H999 | 12.12 | архивная гипотеза | p | m | подтверждена | прогон 1/1 |';
    const archivedT = JSON.stringify({ id: 'T-9999', status: 'ждёт проверки', observed: 'архивная теория' });
    fs.writeFileSync(path.join(dir, 'tasks', 'archive', 'improvement-cycle-export.md'), archivedH + '\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'tasks', 'archive', 'theories-export.jsonl'), archivedT + '\n', 'utf8');
    const r = runBrief([]);
    expect(r.code).toBe(0);
    expect(r.brief).not.toContain('### Теория для проверки');
    expect(r.brief).not.toContain(archivedH);
    expect(r.brief).not.toContain(archivedT);
  });

  it('карточка ссылается на tasks/<файл>.md, а файл перенесён в tasks/done - путь резолвится из архива', () => {
    fs.mkdirSync(path.join(dir, 'tasks', 'done', '2026-12'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tasks', 'done', '2026-12', 't.md'), 'Status: READY\nфайлы: scripts/brief.mjs\n', 'utf8');
    fs.rmSync(path.join(dir, 'tasks', 't.md'));
    const r = runBrief([]);
    expect(r.code).toBe(0);
    expect(r.brief).toContain('Файл задачи: tasks/done/2026-12/t.md');
    expect(r.brief).not.toContain('файла задачи нет на диске');
    expect(r.brief).toContain('пути «файлы:»: 1 на месте');
  });

  it('блок «Правила среза»: контракт + режимы из --mode и строка отчёта', () => {
    const r = runBrief(['--mode', 'code,tests']);
    expect(r.code).toBe(0);
    expect(r.brief).toMatch(/## Правила среза: code, tests · всего \d+ \(контракт \d+ \+ режимы \d+\)/);
    expect(r.brief).toMatch(/Режим code:/);
    expect(r.brief).toMatch(/Режим tests:/);
    expect(r.brief).toMatch(/- code-1\. /);
    expect(r.brief).toMatch(/- tests-1\. /);
    expect(r.brief).toMatch(/- правила: \d+ · соблюдены: /);
  });

  it('команда этапов в отчёте требует --mode из брифа (k3007)', () => {
    const r = runBrief(['--mode', 'code']);
    expect(r.code).toBe(0);
    expect(r.brief).toMatch(/agent-timer\.mjs stage[^\n]*--mode code/);
  });

  it('неизвестный режим: предупреждение, профильных правил нет', () => {
    const r = runBrief(['--mode', 'teleport']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/неизвестные режимы teleport/);
    expect(r.brief).toMatch(/## Правила среза: только общий контракт · всего 6/);
    expect(r.brief).toMatch(/ВНИМАНИЕ: неизвестный режим teleport/);
    expect(r.brief).not.toMatch(/Режим code:/);
  });

  it('k5923: калибровка брифа берёт уровень C из иерархии и печатает доверие и n', () => {
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      const closed = [
        { card: 'h1', complexity: 1, minutes: 15, model: 'm-a' },
        { card: 'h2', complexity: 1, minutes: 15, model: 'm-b' },
        { card: 'h3', complexity: 1, minutes: 15, model: 'm-c' },
        { card: 'h4', complexity: 2, minutes: 12, model: 'm-a' },
        { card: 'h5', complexity: 2, minutes: 12, model: 'm-b' },
        { card: 'h6', complexity: 2, minutes: 12, model: 'm-c' },
        { card: 'h7', complexity: 3, minutes: 60, model: 'm-a' },
        { card: 'h8', complexity: 3, minutes: 60, model: 'm-b' },
        { card: 'h9', complexity: 3, minutes: 60, model: 'm-c' },
        { card: 'h10', complexity: 2, minutes: 12, model: 'm-d' },
        // ревьюер - отдельная роль: C2 набирает n=5, а роль×C2 у кодера n=4 < MIN_TRUST
        { card: 'h11', complexity: 2, minutes: 12, model: 'm-e', agent: 'review-2' },
      ];
      closed.forEach((item, index) => {
        store.cards.create({ id: item.card, columnId: 'todo', title: item.card, type: 'feat' });
        const start = Date.UTC(2026, 11, 18, 8, index * 2, 0);
        store.measurements.add({
          cardId: item.card, agent: item.agent || 'coder-2', model: item.model, complexity: item.complexity,
          estimateMin: item.complexity * 3,
          startTs: new Date(start).toISOString(), finishTs: new Date(start + item.minutes * 60000).toISOString(),
        });
      });
    } finally {
      store.close();
    }
    const r = runBrief();
    expect(r.code).toBe(0);
    expect(r.brief).toContain('P50 20 мин · P80 24 мин · 80%-й интервал [12; 24] мин · k=10 · доверие: C · n=5 · группа: C2');
    expect(r.brief).toContain('если работа подходит к P80 (24 мин)');
  });

  it('k5924: окно 0 в store учитывает всю историю, а не последние 10 пар', () => {
    const store = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      // 20 старых пар C2 × 10 мин (unit 5) и 10 новых C2 × 100 мин (unit 50).
      for (let i = 0; i < 20; i += 1) {
        store.cards.create({ id: 'old' + i, columnId: 'todo', title: 'old' + i, type: 'feat' });
        const start = Date.UTC(2026, 0, 1, 0, i * 20, 0);
        store.measurements.add({
          cardId: 'old' + i, agent: 'coder-2', model: 'm-a', complexity: 2, estimateMin: 6,
          startTs: new Date(start).toISOString(), finishTs: new Date(start + 10 * 60000).toISOString(),
        });
      }
      for (let i = 0; i < 10; i += 1) {
        store.cards.create({ id: 'new' + i, columnId: 'todo', title: 'new' + i, type: 'feat' });
        const start = Date.UTC(2026, 0, 2, 0, i * 5, 0);
        store.measurements.add({
          cardId: 'new' + i, agent: 'coder-2', model: 'm-a', complexity: 2, estimateMin: 6,
          startTs: new Date(start).toISOString(), finishTs: new Date(start + 100 * 60000).toISOString(),
        });
      }
      store.settings.set('experiments.calibrationWindow', 10);
    } finally {
      store.close();
    }
    const recent = runBrief();
    expect(recent.code).toBe(0);
    expect(recent.brief).toContain('P50 100 мин');

    const all = openStore({ file: path.join(dir, '.dsh', 'orchestrator.db') });
    try {
      all.settings.set('experiments.calibrationWindow', 0);
    } finally {
      all.close();
    }
    const full = runBrief();
    expect(full.code).toBe(0);
    expect(full.brief).toContain('P50 10 мин');
  });

  it('k5887: metrics-raw.jsonl не источник калибровки - прогноз только из store', () => {
    // файл полон пригодных пар, но store пуст: рантайм обязан дать честное «нет истории»
    const history = Array.from({ length: 5 }, (_, i) => JSON.stringify({
      kind: 'finish', card: 'h' + i, agent: 'a1', role: 'coder', complexity: 2,
      estimate_min: 20, total_min: 20, ts: '2026-12-18T10:0' + i + ':00.000Z',
    })).join('\n') + '\n';
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-raw.jsonl'), history, 'utf8');
    const r = runBrief();
    expect(r.code).toBe(0);
    expect(r.brief).toContain('прогноз: нет истории');
    expect(r.brief).not.toContain('n=5');
  });

  it('lite: только задание, файлы и правила текстом - без skills, карточки и гипотезы', () => {
    writeProcessConfig();
    const r = runLite(['--task-text', 'починить падающий парсер дат в отчёте', '--files', 'a.mjs,b.mjs', '--lines', '12', '--branch', 'coder-x']);
    expect(r.code).toBe(0);
    expect(r.brief).toContain('починить падающий парсер дат в отчёте');
    expect(r.brief).toContain('Файлы среза: 2 · строк: 12');
    expect(r.brief).toContain('- a.mjs');
    expect(r.brief).toContain('- К1. ');
    expect(r.brief).toContain('- code-6. ');
    expect(r.brief).toContain('Ничего не коммить');
    expect(r.brief).toContain('Ветка среза: coder-x');
    expect(r.brief).not.toContain('slice.mjs commit');
    expect(r.brief).not.toContain('skills/');
    expect(r.brief).not.toMatch(/k[0-9]{3,}/);
    expect(r.brief).not.toContain('Гипотеза цикла');
    expect(r.brief).not.toContain('docs/practices');
    expect(r.brief).not.toContain('Снимок фактов');
  });

  it('lite выключен: бриф не собирается, прежнее поведение', () => {
    writeProcessConfig({ ...LITE_SETTINGS, enabled: false });
    const r = runLite(['--task-text', 'починить падающий парсер дат в отчёте', '--files', 'a.mjs']);
    expect(r.code).toBe(3);
    expect(r.out).toContain('liteWork выключен');
    expect(r.brief).toBe('');
  });

  it('lite без текста задания: отказ до записи брифа', () => {
    writeProcessConfig();
    const r = runLite(['--files', 'a.mjs']);
    expect(r.code).toBe(2);
    expect(r.out).toContain('--task-text');
  });

  it('lite без --lines: объём помечен «не указано» (spawn-guard такой бриф не пропустит)', () => {
    writeProcessConfig();
    const r = runLite(['--task-text', 'починить падающий парсер дат в отчёте', '--files', 'a.mjs']);
    expect(r.code).toBe(0);
    expect(r.brief).toContain('Файлы среза: 1 · строк: не указано');
  });

  it('lite+карточка: задание и файлы из карточки, бриф карточку не называет', () => {
    writeProcessConfig();
    fs.writeFileSync(path.join(dir, 'tasks', 't.md'), 'Status: READY\nфайлы: a.mjs,b.mjs\n', 'utf8');
    const r = runLite(['--card', 'k1', '--lines', '12']);
    expect(r.code).toBe(0);
    expect(r.brief).toContain('задача');
    expect(r.brief).toContain('Файлы среза: 2 · строк: 12');
    expect(r.brief).toContain('- a.mjs');
    expect(r.brief).not.toContain('k1');
    expect(r.brief).not.toContain('skills/');
    expect(r.brief).not.toContain('Гипотеза цикла');
  });

  it('lite+карточка без файла задачи: бриф по note, файлы из --files', () => {
    writeProcessConfig();
    fs.rmSync(path.join(dir, 'tasks', 't.md'));
    const r = runLite(['--card', 'k1', '--files', 'a.mjs']);
    expect(r.code).toBe(0);
    expect(r.out).toContain('файла задачи нет');
    expect(r.brief).toContain('Файлы среза: 1');
    expect(r.brief).not.toContain('k1');
  });

  it('lite+карточка: файл задачи в tasks/done - читается оттуда, файлы среза не теряются', () => {
    writeProcessConfig();
    fs.mkdirSync(path.join(dir, 'tasks', 'done', '2026-12'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tasks', 'done', '2026-12', 't.md'), 'Status: DONE\nфайлы: a.mjs,b.mjs\n', 'utf8');
    fs.rmSync(path.join(dir, 'tasks', 't.md'));
    const r = runLite(['--card', 'k1', '--lines', '12']);
    expect(r.code).toBe(0);
    expect(r.out).not.toContain('файла задачи нет');
    expect(r.brief).toContain('Файлы среза: 2');
    expect(r.brief).toContain('- b.mjs');
  });

  it('lite+карточка: неизвестная карточка - отказ', () => {
    writeProcessConfig();
    const r = runLite(['--card', 'k404', '--files', 'a.mjs']);
    expect(r.code).toBe(2);
    expect(r.out).toContain('нет в доске');
  });
});