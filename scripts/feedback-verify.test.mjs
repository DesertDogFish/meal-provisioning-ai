// Тесты scripts/feedback-verify.mjs: совет «открыт», а проблема уже исправлена — надо поймать.
// Ключевое свойство: СОСТАВНОЙ совет (#34: «не печатает первопричину, лог пустой И РВЁТСЯ
// при рестарте») нельзя закрыть, когда выполнена лишь часть требований — это ложное «исправлено».
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openScriptsFixture } from './lib/test-fixtures.mjs';

const ROOT = process.cwd();

const FEEDBACK_HEADER = '| n | совет | совпадений | источники | статус |\n|---|---|---:|---|---|';
const row = (n, text, status = 'открыт') => `| ${n} | ${text} | 1 | agent (k1) | ${status} |`;

// Валидный JS: feedback-verify только читает файл регулярками, но фикстура не должна
// быть синтаксически битой — иначе тест проверяет не то, что задумано.
const DETACHED = 'const child = spawn(cmd); child.unref(); /* detached: true */\n';
const DOCTOR = 'async function doctor() { return 0; }\n';
const LOG_LINE = "const LOG = path.join(ROOT, 'tmp', 'backend.log');\n";
const ROTATE = 'fs.appendFileSync(LOG, chunk);\n';

const FILES = ['feedback-verify.mjs'];
const fixture = openScriptsFixture({ id: import.meta.url, files: FILES });
let dir = null;

function makeProject({ feedbackRows, files }) {
  dir = fixture.reset('fver').dir;
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, 'scripts', name), body, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'agent-feedback.md'), [FEEDBACK_HEADER, ...feedbackRows].join('\n') + '\n', 'utf8');
  return dir;
}

/** Возвращает {code, json|null, raw} — json=null, если вывод не JSON (тогда raw содержит ошибку). */
function run(args = ['--json']) {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/feedback-verify.mjs', ...args], { cwd: dir, encoding: 'utf8' });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  let json;
  try {
    json = JSON.parse(out);
  } catch {
    json = null;
  }
  return { code, json, raw: out };
}

describe('feedback-verify.mjs', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    // k5922: каталог фикстуры переиспользуется между тестами и убирается на выходе процесса.
    dir = null;
  });

  it('совет закрыт машиной, когда код содержит исправление', () => {
    makeProject({
      feedbackRows: [row(1, 'backend.mjs up внутри run-кода умирает вместе с job-сессией - нужен detached/unref')],
      files: { 'backend.mjs': DETACHED },
    });
    const r = run();
    expect(r.json, `вывод не JSON: ${r.raw.slice(0, 300)}`).not.toBeNull();
    expect(r.json.stale.map((s) => s.n)).toContain(1);
  });

  it('совет остаётся открытым, если исправления в коде нет', () => {
    makeProject({
      feedbackRows: [row(1, 'backend.mjs up внутри run-кода умирает вместе с job-сессией - нужен detached/unref')],
      files: { 'backend.mjs': 'const x = 1;\n' },
    });
    const r = run();
    expect(r.json, `вывод не JSON: ${r.raw.slice(0, 300)}`).not.toBeNull();
    expect(r.json.stale).toEqual([]);
    expect(r.json.alive).toContain(1);
  });

  it('совет «в карточке» тоже сверяется машиной', () => {
    makeProject({
      feedbackRows: [row(1, 'backend.mjs up внутри run-кода умирает вместе с job-сессией - нужен detached/unref', 'в карточке k3701')],
      files: { 'backend.mjs': DETACHED },
    });
    const r = run();
    expect(r.json, `вывод не JSON: ${r.raw.slice(0, 300)}`).not.toBeNull();
    expect(r.json.stale.map((s) => s.n)).toContain(1);
  });

  it('составной #34 НЕ закрывается при 2 из 3 условий', () => {
    makeProject({
      feedbackRows: [row(34, 'стенд умирает молча: backend.mjs up не печатает первопричину, лог пустой и рвётся при рестарте')],
      files: { 'backend.mjs': DOCTOR + LOG_LINE },
    });
    const r = run();
    expect(r.json, `вывод не JSON: ${r.raw.slice(0, 300)}`).not.toBeNull();
    expect(r.json.stale).toEqual([]);
    expect(r.json.alive).toContain(34);
  });

  it('составной #34 закрывается при всех трёх условиях', () => {
    makeProject({
      feedbackRows: [row(34, 'стенд умирает молча: backend.mjs up не печатает первопричину, лог пустой и рвётся при рестарте')],
      files: { 'backend.mjs': DOCTOR + LOG_LINE + ROTATE },
    });
    const r = run();
    expect(r.json, `вывод не JSON: ${r.raw.slice(0, 300)}`).not.toBeNull();
    expect(r.json.stale.map((s) => s.n)).toContain(34);
  });

  it('закрытые советы не пересматриваются', () => {
    makeProject({
      feedbackRows: [row(1, 'backend.mjs up умирает вместе с job-сессией - нужен detached/unref', 'применён')],
      files: { 'backend.mjs': DETACHED },
    });
    const r = run();
    expect(r.json, `вывод не JSON: ${r.raw.slice(0, 300)}`).not.toBeNull();
    expect(r.json.open).toBe(0);
    expect(r.json.stale).toEqual([]);
  });

  it('--apply обновляет устаревшие, не стирая остальные советы', () => {
    makeProject({
      feedbackRows: [
        row(1, 'backend.mjs up внутри run-кода умирает вместе с job-сессией - нужен detached/unref'),
        row(2, 'совет без машинной пробы'),
        row(3, 'уже применённый совет', 'применён (k1)'),
      ],
      files: { 'backend.mjs': DETACHED },
    });
    const r = run(['--apply']);
    expect(r.code).toBe(0);
    const text = fs.readFileSync(path.join(dir, 'tasks', 'agent-feedback.md'), 'utf8');
    expect(text).toMatch(/применён \(проверено машиной/);
    expect(text).toMatch(/совет без машинной пробы/);
    expect(text).toMatch(/уже применённый совет/);
  });

  it('--apply помечает устаревшие и указывает доказательство', () => {
    makeProject({
      feedbackRows: [
        row(1, 'backend.mjs up внутри run-кода умирает вместе с job-сессией - нужен detached/unref'),
        row(2, 'нужен backend.mjs doctor: порты, пароль'),
      ],
      files: { 'backend.mjs': DETACHED + DOCTOR },
    });
    const r = run(['--apply']);
    expect(r.code).toBe(0);
    const text = fs.readFileSync(path.join(dir, 'tasks', 'agent-feedback.md'), 'utf8');
    expect(text).toMatch(/применён \(проверено машиной/);
  });
});
