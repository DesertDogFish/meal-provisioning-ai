// Тесты scripts/feedback.mjs: сводный реестр советов агентов.
// Важное поведение: одинаковые советы сливаются (а не дублируются), повторяющиеся всплывают
// наверх со счётчиком, триаж даёт исход каждому совету, а гейт краснеет на зависших/сверх порога.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
let dir = null;

function makeProject({ feedback = null, retro = null, budget = null } = {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-'));
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  // k2265: копируем scripts целиком - фиксированный список отставал от импорт-графа feedback.mjs.
  fs.cpSync(path.join(ROOT, 'scripts'), path.join(dir, 'scripts'), { recursive: true });
  if (feedback !== null) fs.writeFileSync(path.join(dir, 'tasks', 'agent-feedback.md'), feedback, 'utf8');
  if (retro !== null) fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), retro, 'utf8');
  if (budget !== null) fs.writeFileSync(path.join(dir, 'scripts', 'process-budget.json'), JSON.stringify(budget), 'utf8');
  return dir;
}

const HEADER = '| n | совет | совпадений | источники | статус | итерация |\n|---|---|---:|---|---|---|';
const row = (n, text, status = 'открыт', iteration = '', count = 1) => `| ${n} | ${text} | ${count} | agent (k1) | ${status} | ${iteration} |`;
const REGISTRY = (...rows) => [HEADER, ...rows].join('\n') + '\n';
const RETRO = '## Итерация 5 · k1\nx\n';

function run(args) {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/feedback.mjs', ...args], { cwd: dir, encoding: 'utf8', timeout: 60000 });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  return { code, out };
}

const rows = () => fs.readFileSync(path.join(dir, 'tasks', 'agent-feedback.md'), 'utf8');

describe('feedback.mjs', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('создаёт реестр при первом add', () => {
    makeProject();
    run(['add', '--text', 'нужен doctor для стенда', '--agent', 'coder-x', '--card', 'k1']);
    expect(rows()).toMatch(/нужен doctor для стенда/);
    expect(rows()).toMatch(/\| открыт \|/);
  });

  it('одинаковые советы сливаются, а не дублируются', () => {
    makeProject();
    run(['add', '--text', 'нужен doctor для стенда', '--agent', 'coder-a', '--card', 'k1']);
    run(['add', '--text', 'нужен doctor для стенда', '--agent', 'coder-b', '--card', 'k2']);
    const text = rows();
    const occurrences = (text.match(/нужен doctor для стенда/g) || []).length;
    expect(occurrences).toBe(1);
    // счётчик совпадений стал 2
    expect(text).toMatch(/\|\s*2\s*\|/);
  });

  it('закрытие меняет статус, а не удаляет запись', () => {
    makeProject();
    run(['add', '--text', 'совет номер один', '--agent', 'a', '--card', 'k1']);
    const text = rows();
    const m = text.match(/^\|\s*(\d+)\s*\|/m);
    expect(m).not.toBeNull();
    const id = m[1];
    run(['close', '--id', id, '--status', 'применён']);
    const after = rows();
    expect(after).toMatch(/совет номер один/);
    expect(after).toMatch(/применён/);
  });

  it('list печатает реестр и не падает на пустом', () => {
    makeProject();
    const r = run(['list']);
    expect(r.code).toBe(0);
  });

  it('triage --card маршрутизирует совет в карточку', () => {
    makeProject({ feedback: REGISTRY(row(1, 'совет')) });
    const r = run(['triage', '1', '--card', 'k3532']);
    expect(r.code).toBe(0);
    expect(rows()).toMatch(/в карточке k3532/);
  });

  it('triage --close закрывает с причиной', () => {
    makeProject({ feedback: REGISTRY(row(1, 'совет')) });
    const r = run(['triage', '1', '--close', 'не актуально']);
    expect(r.code).toBe(0);
    expect(rows()).toMatch(/закрыт: не актуально/);
  });

  it('triage --duplicate схлопывает в другую запись и суммирует счётчики', () => {
    makeProject({ feedback: REGISTRY(row(1, 'основной совет', 'открыт', '', 2), row(2, 'почти тот же совет', 'открыт', '', 3)) });
    const r = run(['triage', '2', '--duplicate', '1']);
    expect(r.code).toBe(0);
    const text = rows();
    // запись-дубль помечена и не удалена; у основной счётчик 2+3
    expect(text).toMatch(/дубль #1/);
    expect(text).toMatch(/\|\s*5\s*\|/);
  });

  it('«применён» без карточки/коммита отклоняется', () => {
    makeProject({ feedback: REGISTRY(row(1, 'совет')) });
    const r = run(['triage', '1', '--apply']);
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/--card k#### или --commit/);
    expect(rows()).toMatch(/\| открыт \|/);
  });

  it('triage --apply --card пишет применён со ссылкой', () => {
    makeProject({ feedback: REGISTRY(row(1, 'совет')) });
    const r = run(['triage', '1', '--apply', '--card', 'k3532']);
    expect(r.code).toBe(0);
    expect(rows()).toMatch(/применён \(k3532\)/);
  });

  it('dedupe --apply схлопывает точные дубли по нормализации', () => {
    makeProject({ feedback: REGISTRY(row(1, 'Один и тот же совет!', 'открыт', '', 1), row(2, 'один и тот же совет', 'открыт', '', 2)) });
    const r = run(['dedupe', '--apply']);
    expect(r.code).toBe(0);
    const text = rows();
    expect((text.match(/тот же совет/gi) || []).length).toBe(1);
    expect(text).toMatch(/\|\s*3\s*\|/);
  });

  it('gate красный: открытый совет старше окна', () => {
    makeProject({ feedback: REGISTRY(row(1, 'зависший совет', 'открыт', 1)), retro: RETRO, budget: { feedbackWindow: 1, feedbackOpenMax: 10 } });
    const r = run(['gate']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/завис #1/);
    expect(r.out).toMatch(/triage 1/);
  });

  it('gate зелёный: совет этой же итерации в пределах окна', () => {
    // ретро заканчивается итерацией 5 → идёт 6-я; совет из 6-й ещё не «пережил» итерацию
    makeProject({ feedback: REGISTRY(row(1, 'свежий совет', 'открыт', 6)), retro: RETRO, budget: { feedbackWindow: 1, feedbackOpenMax: 10 } });
    const r = run(['gate']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/гейт фидбека чист/);
  });

  it('gate красный: открытых больше порога', () => {
    makeProject({
      feedback: REGISTRY(row(1, 'a', 'открыт', 6), row(2, 'b', 'открыт', 6), row(3, 'c', 'открыт', 6)),
      retro: RETRO,
      budget: { feedbackWindow: 1, feedbackOpenMax: 2 },
    });
    const r = run(['gate']);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/больше порога 2/);
  });

  it('gate --fix закрывает устаревшие советы (код уже исправлен)', () => {
    makeProject({ feedback: REGISTRY(row(1, 'нужен backend.mjs doctor: порты, пароль')), budget: { feedbackWindow: 1, feedbackOpenMax: 10 } });
    fs.writeFileSync(path.join(dir, 'scripts', 'backend.mjs'), 'async function doctor() { return 0; }\n', 'utf8');
    const r = run(['gate', '--fix']);
    expect(r.code).toBe(0);
    expect(rows()).toMatch(/применён \(проверено машиной/);
  });

  it('gate не блокирует совет без возраста (legacy), но говорит, как его восстановить', () => {
    makeProject({ feedback: REGISTRY(row(1, 'старый совет')), retro: RETRO, budget: { feedbackWindow: 1, feedbackOpenMax: 10 } });
    const r = run(['gate']);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/без возраста \(legacy\): 1/);
  });
});
