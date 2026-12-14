// Тесты scripts/hypotheses.mjs — состояний открытых гипотез: движется / буксует / мёртвая.
// Здесь уже были две ошибки, которые эти тесты закрывают:
//  1) \b перед кириллицей не срабатывал, и «проверяется» не распознавался как открытая H;
//  2) ячейка статуса бралась как «последняя минус два», а в предсказании бывали лишние «|».
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sourceHash } from './lib/hypothesis-registry.mjs';
import { copyScriptsFixture } from './lib/test-fixtures.mjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let dir;

const TODAY = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(5, 10).split('-').reverse().join('.');
const ROW = (id, status, hyp = 'гипотеза', pred = 'предсказание', date = TODAY) => `| ${id} | ${date} | ${hyp} | ${pred} | ${status} |`;
const ITER = (n) => `## Итерация ${n} · k1\ntext\n\n`;
const OBS = (id, n) => `- Наблюдение по ${id} (итерация ${n}): наблюдение\n`;

function makeProject({ rows, retro, observations = [], header = ['| # | дата | гипотеза | предсказание | статус |', '|---|---|---|---|---|'] }) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyp-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  copyScriptsFixture(dir, ['hypotheses.mjs']);
  const cycle = [
    ...header,
    ...rows.map((r) => (typeof r === 'string' ? r : ROW(r.id, r.status, r.hyp, r.pred, r.date))),
    '',
    ...observations,
  ].join('\n');
  fs.writeFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), cycle, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), retro, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), '', 'utf8');
}

function run(args = ['--json']) {
  try {
    return { code: 0, out: execFileSync('node', ['scripts/hypotheses.mjs', ...args], { cwd: dir, encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status ?? 1, out: `${e.stdout || ''}${e.stderr || ''}` };
  }
}

function runVerdict(args) {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/hypotheses.mjs', 'verdict', ...args], { cwd: dir, encoding: 'utf8' });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  return { code, out };
}
const cycleText = () => fs.readFileSync(path.join(dir, 'tasks', 'improvement-cycle.md'), 'utf8');
const HEADER7 = ['| # | дата | гипотеза | предсказание | метрика | статус | доказательство |', '|---|---|---|---|---|---|---|'];

describe('hypotheses.mjs', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  });

  it('распознаёт кириллический статус «проверяется» (регресс: \\b не работал)', () => {
    makeProject({ rows: [{ id: 'H1', status: 'проверяется' }], retro: ITER(5), observations: [OBS('H1', 5)] });
    const j = JSON.parse(run().out);
    expect(j.open.map((o) => o.id)).toContain('H1');
  });

  it('мёртвая: СТАРАЯ открытая без наблюдений', () => {
    makeProject({ rows: [{ id: 'H1', status: 'проверяется', date: '01.01' }], retro: ITER(5) });
    const j = JSON.parse(run().out);
    expect(j.dead).toContain('H1');
  });

  it('свежая H без наблюдений — «новая», а не «мёртвая»', () => {
    // k2042: иначе бриф уходил в фолбэк «все открытые мёртвые», и итерацию было нельзя закрыть
    makeProject({ rows: [{ id: 'H1', status: 'проверяется' }], retro: ITER(5) });
    const j = JSON.parse(run().out);
    expect(j.dead).not.toContain('H1');
    expect(j.fresh).toContain('H1');
    expect(j.open.map((o) => o.id)).toContain('H1');
  });

  it('движется: наблюдение свежее порога', () => {
    makeProject({ rows: [{ id: 'H1', status: 'проверяется' }], retro: ITER(5), observations: [OBS('H1', 5)] });
    const j = JSON.parse(run().out);
    expect(j.moving).toContain('H1');
    expect(j.stuck).not.toContain('H1');
  });

  it('буксует: наблюдение старше порога (--stale 3)', () => {
    makeProject({ rows: [{ id: 'H1', status: 'проверяется' }], retro: ITER(10), observations: [OBS('H1', 5)] });
    const j = JSON.parse(run(['--json', '--stale', '3']).out);
    expect(j.stuck).toContain('H1');
  });

  it('статус берётся из последней непустой ячейки, даже если в предсказании есть «|»', () => {
    // Регресс: «последняя минус два» уезжала, когда предсказание содержало лишние разделители
    const bad = '| H7 | 01.01 | гипотеза | рост 1|2 и 3|4 | проверяется |';
    makeProject({ rows: [bad], retro: ITER(3) });
    const j = JSON.parse(run().out);
    expect(j.dead).toContain('H7');
  });

  it('новый формат: статус из колонки «статус», а не из последней (доказательство)', () => {
    // k2042: после нормализации таблицы последняя колонка - доказательство. Если читать её
    // как статус, открытая H станет «вердиктом», а закрытая - «мёртвой».
    const header = ['| # | дата | гипотеза | предсказание | метрика | статус | доказательство |', '|---|---|---|---|---|---|---|'];
    const rows = [
      '| H1 | 12.12 | гипотеза | предсказание | t_code | проверяется | 10 мин без причины |',
      '| H2 | 12.12 | гипотеза | предсказание | t_code | подтверждена | n=4 |',
    ];
    makeProject({ header, rows, retro: ITER(5), observations: [OBS('H1', 5)] });
    const j = JSON.parse(run().out);
    expect(j.open.map((o) => o.id)).toEqual(['H1']);
    expect(j.moving).toContain('H1');
  });

  it('verdict пишет статус и доказательство в свои колонки', () => {
    makeProject({
      header: HEADER7,
      rows: ['| H1 | 12.12 | гипотеза | предсказание | t_code | проверяется | — |'],
      retro: ITER(5),
      observations: [OBS('H1', 5)],
    });
    const r = runVerdict(['H1', '--status', 'подтверждена', '--evidence', 'n=4, медиана 20 мин']);
    expect(r.code).toBe(0);
    expect(cycleText()).toMatch(/\| подтверждена \|/);
    expect(cycleText()).toMatch(/n=4, медиана 20 мин/);
    const j = JSON.parse(run().out);
    expect(j.open).toEqual([]);
  });

  it('verdict: неверный статус → exit 2 и файл не изменён', () => {
    makeProject({ header: HEADER7, rows: ['| H1 | 12.12 | гипотеза | предсказание | t_code | проверяется | — |'], retro: ITER(5) });
    const before = cycleText();
    const r = runVerdict(['H1', '--status', 'может быть', '--evidence', 'x']);
    expect(r.code).toBe(2);
    expect(cycleText()).toBe(before);
  });

  it('verdict: неизвестная H → exit 2', () => {
    makeProject({ header: HEADER7, rows: ['| H1 | 12.12 | гипотеза | предсказание | t_code | проверяется | — |'], retro: ITER(5) });
    const r = runVerdict(['H99', '--status', 'снята', '--evidence', 'x']);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/нет в живом реестре/);
  });

  it('verdict: без доказательства → exit 2', () => {
    makeProject({ header: HEADER7, rows: ['| H1 | 12.12 | гипотеза | предсказание | t_code | проверяется | — |'], retro: ITER(5) });
    const r = runVerdict(['H1', '--status', 'снята']);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/--evidence/);
  });

  it('--sync пишет машинный кэш из Markdown со штампом этого Markdown', () => {
    makeProject({ rows: [{ id: 'H1', status: 'проверяется' }], retro: ITER(5) });
    const r = run(['--sync']);
    expect(r.code).toBe(0);
    const j = JSON.parse(fs.readFileSync(path.join(dir, 'tasks', 'improvement-cycle.json'), 'utf8'));
    expect(j.hypotheses.map((x) => x.id)).toEqual(['H1']);
    expect(j.source).toBe('tasks/improvement-cycle.md');
    expect(j.sourceHash).toBe(sourceHash(cycleText()));
  });

  it('JSON-кэш без штампа не источник, даже если mtime свежее Markdown', () => {
    // k2573: раньше решал mtime - кэш с чужим реестром подменял Markdown.
    makeProject({ rows: [{ id: 'H1', status: 'проверяется' }], retro: ITER(5) });
    const jsonPath = path.join(dir, 'tasks', 'improvement-cycle.json');
    fs.writeFileSync(jsonPath, JSON.stringify({ hypotheses: [{ id: 'H9', date: '12.12', text: 'из json', status: 'проверяется' }] }), 'utf8');
    fs.utimesSync(jsonPath, new Date(Date.now() + 5000), new Date(Date.now() + 5000));
    const j = JSON.parse(run().out);
    expect(j.registrySource).toBe('markdown');
    expect(j.open.map((o) => o.id)).toEqual(['H1']);
  });

  it('кэш с верным штампом, но чужими строками, игнорируется', () => {
    makeProject({ rows: [{ id: 'H1', status: 'проверяется' }], retro: ITER(5) });
    const jsonPath = path.join(dir, 'tasks', 'improvement-cycle.json');
    const forged = { sourceHash: sourceHash(cycleText()), generatedAt: new Date().toISOString(), hypotheses: [{ id: 'H9', date: '12.12', text: 'из json', status: 'проверяется' }] };
    fs.writeFileSync(jsonPath, JSON.stringify(forged), 'utf8');
    const j = JSON.parse(run().out);
    expect(j.registrySource).toBe('markdown');
    expect(j.open.map((o) => o.id)).toEqual(['H1']);
  });

  it('вердикт меняет состояние, а --sync не откатывает его обратно', () => {
    makeProject({
      header: HEADER7,
      rows: ['| H1 | 12.12 | гипотеза | предсказание | t_code | проверяется | — |'],
      retro: ITER(5),
      observations: [OBS('H1', 5)],
    });
    run(['--sync']);
    expect(JSON.parse(run().out).open.map((o) => o.id)).toEqual(['H1']);
    expect(runVerdict(['H1', '--status', 'подтверждена', '--evidence', 'n=1, проверено']).code).toBe(0);
    // кэш от прошлого состояния не должен откатить вердикт: штамп не совпадает - читаем Markdown
    const afterVerdict = JSON.parse(run().out);
    expect(afterVerdict.registrySource).toBe('markdown');
    expect(afterVerdict.open).toEqual([]);
    run(['--sync']);
    const afterSync = JSON.parse(run().out);
    expect(afterSync.registrySource).toBe('json-кэш');
    expect(afterSync.open).toEqual([]);
  });

  it('закрытая с вердиктом не попадает в открытые', () => {
    makeProject({ rows: [{ id: 'H1', status: 'подтверждена: n=4' }], retro: ITER(5) });
    const j = JSON.parse(run().out);
    expect(j.open).toEqual([]);
  });

  it('пустой ретро: нет отрицательного «без движения», состояние «нет данных»', () => {
    makeProject({ rows: [{ id: 'H1', status: 'проверяется' }], retro: '', observations: [OBS('H1', 3)] });
    const j = JSON.parse(run().out);
    expect(j.lastIter).toBe(0);
    const row = j.open.find((o) => o.id === 'H1');
    expect(row.state).toBe('нет данных');
    expect(row.idle).toBe(null);
  });
});

describe('k2429: дедлайн открытых гипотез', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('дедлайн = последнее наблюдение + 5 итераций; просрочка видна в --json', () => {
    makeProject({ rows: [{ id: 'H1', status: 'проверяется' }], retro: ITER(11), observations: [OBS('H1', 5)] });
    const j = JSON.parse(run().out);
    expect(j.open.find((o) => o.id === 'H1').deadline).toBe(10);
    expect(j.overdue.map((x) => x.id)).toContain('H1');
  });

  it('явный дедлайн в доказательстве главнее вычисленного', () => {
    makeProject({
      header: HEADER7,
      rows: ['| H1 | 12.12 | г | п | m | проверяется | дедлайн: итерация 6 |'],
      retro: ITER(10),
      observations: [OBS('H1', 1)],
    });
    const j = JSON.parse(run().out);
    expect(j.open.find((o) => o.id === 'H1').deadline).toBe(6);
    expect(j.overdue.map((x) => x.id)).toContain('H1');
  });

  it('«нужен ещё замер, n=k» снимает просрочку явно', () => {
    makeProject({
      header: HEADER7,
      rows: ['| H1 | 12.12 | г | п | m | проверяется | нужен ещё замер, n=2 |'],
      retro: ITER(11),
      observations: [OBS('H1', 5)],
    });
    const j = JSON.parse(run().out);
    expect(j.overdue.map((x) => x.id)).not.toContain('H1');
    expect(j.extended.map((x) => x.id)).toContain('H1');
  });

  it('без наблюдений и упоминаний дедлайн не просрочен сразу', () => {
    makeProject({ rows: [{ id: 'H1', status: 'проверяется', date: '13.12' }], retro: ITER(3) });
    const j = JSON.parse(run().out);
    expect(j.overdue).toEqual([]);
  });
});
