// Бюджет практик по килобайтам: promote-all вытесняет до влезания, а не до лимита записей.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { PRACTICES_MAX_KB, parsePractices, promoteAllCandidates, promoteCandidate } from '../../dsh-orchestrator/lib/guard/lib/practices.mjs';
import { copyScriptsFixture } from './test-fixtures.mjs';

const MAX_BYTES = PRACTICES_MAX_KB * 1024;
/** Байты файла так, как его пишет CLI: с финальным переводом строки. */
const bytes = (text) => Buffer.byteLength(text.endsWith('\n') ? text : text + '\n', 'utf8');
const lineBytes = (line) => Buffer.byteLength(line, 'utf8') + 1;

let dir = null;

function makeDir() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'practices-budget-'));
  return dir;
}

const practicesFile = (active, candidates = []) => [
  '# Практики',
  '',
  '## Активные',
  '',
  ...active,
  '',
  '## Кандидаты',
  '',
  ...candidates,
  '',
].join('\n');

/** Запись практики ровно на size байт UTF-8 (кириллица в шапке тоже считается). */
function entry(i, size = 360) {
  const head = `- [process] запись ${i} - `;
  const tail = ' k1, 1 · 01.01.2026';
  return head + 'x'.repeat(size - Buffer.byteLength(head + tail, 'utf8')) + tail;
}

const CANDIDATE = '- [tests] кандидат на границе - k9, 3/3 · 18.12.2026';

/** Файл у границы: 52 записи по 360 Б + кандидат = перебор меньше чем на две записи. */
function boundaryFile() {
  const active = Array.from({ length: 52 }, (_, i) => entry(i));
  return { text: practicesFile(active, [CANDIDATE]), active };
}

/** Сколько нижних записей нужно вытеснить, чтобы файл влез: по одной записи на вытеснение. */
function neededEvictions(text, active) {
  return Math.ceil((bytes(text) - MAX_BYTES) / lineBytes(active[0]));
}

describe('бюджет практик: promote-all по килобайтам', () => {
  afterEach(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('вытесняет снизу ровно столько записей, сколько нужно для влезания', () => {
    const { text, active } = boundaryFile();
    const needed = neededEvictions(text, active);
    expect(bytes(text)).toBeGreaterThan(MAX_BYTES);
    expect(needed).toBeGreaterThan(0);
    expect(needed).toBeLessThan(active.length);

    const r = promoteAllCandidates(text);

    expect(r.evicted).toHaveLength(needed);
    expect(r.evicted[0]).toBe(active[active.length - 1]); // самые старые - снизу файла
    expect(bytes(r.text)).toBeLessThanOrEqual(MAX_BYTES);
    // на одну запись меньше - и файл снова не влезает: вытеснено ровно необходимое
    expect(bytes(r.text) + lineBytes(active[0])).toBeGreaterThan(MAX_BYTES);
    const p = parsePractices(r.text);
    expect(p.candidates).toHaveLength(0);
    expect(p.active[0].text).toContain('кандидат на границе');
    expect(p.active).toHaveLength(active.length + 1 - needed);
  });

  it('пустой файл - no-op', () => {
    expect(promoteAllCandidates('')).toEqual({ text: '', promoted: [], evicted: [] });
  });

  it('кандидат не влезает даже после вытеснения всех активных: отчёт с числами, а не молчание', () => {
    const huge = '- [tests] огромный - ' + 'x'.repeat(MAX_BYTES) + ' · 18.12.2026';
    const text = practicesFile([entry(0, 200)], [huge]);

    let error = null;
    try { promoteAllCandidates(text); } catch (e) { error = e; }

    expect(error).toBeInstanceOf(Error);
    const m = String(error.message).match(/кандидатов 1 на (\d+) Б, свободно (\d+) Б/);
    expect(m).not.toBeNull();
    expect(Number(m[1])).toBeGreaterThan(MAX_BYTES);
    expect(Number(m[1])).toBeGreaterThan(Number(m[2]));
    expect(String(error.message)).toMatch(/не хватает \d+ Б/);
  });

  it('promote одной записи держит тот же бюджет по КБ', () => {
    const { text } = boundaryFile();
    const r = promoteCandidate(text, 'кандидат на границе');
    expect(r.promoted).toContain('кандидат на границе');
    expect(r.evicted.length).toBeGreaterThan(0);
    expect(bytes(r.text)).toBeLessThanOrEqual(MAX_BYTES);
  });

  it('CLI promote-all на границе: вытесненное уходит в архив, файл остаётся в бюджете', () => {
    makeDir();
    copyScriptsFixture(dir, ['practices.mjs']);
    const { text, active } = boundaryFile();
    const needed = neededEvictions(text, active);
    fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'docs', 'practices.md'), text, 'utf8');

    const out = execFileSync('node', ['scripts/practices.mjs', 'promote-all'], { cwd: dir, encoding: 'utf8' });

    expect(out).toContain(`вытеснено в архив: ${needed}`);
    const archive = fs.readFileSync(path.join(dir, 'tasks', 'archive', 'practices-evicted.md'), 'utf8');
    expect(archive).toContain(active[active.length - 1]);
    const written = fs.readFileSync(path.join(dir, 'docs', 'practices.md'), 'utf8');
    expect(bytes(written)).toBeLessThanOrEqual(MAX_BYTES);
    expect(parsePractices(written).candidates).toHaveLength(0);
  });

  it('CLI promote-all при нехватке места: числа в stderr, файл и архив не тронуты', () => {
    makeDir();
    copyScriptsFixture(dir, ['practices.mjs']);
    const huge = '- [tests] огромный - ' + 'x'.repeat(MAX_BYTES) + ' · 18.12.2026';
    const text = practicesFile([entry(0, 200)], [huge]);
    fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'docs', 'practices.md'), text, 'utf8');

    const run = spawnSync('node', ['scripts/practices.mjs', 'promote-all'], { cwd: dir, encoding: 'utf8' });

    expect(run.status).not.toBe(0);
    expect(run.stderr).toMatch(/не влезают в бюджет/);
    expect(run.stderr).toMatch(/кандидатов 1 на \d+ Б, свободно \d+ Б/);
    expect(fs.readFileSync(path.join(dir, 'docs', 'practices.md'), 'utf8')).toBe(text);
    expect(fs.existsSync(path.join(dir, 'tasks', 'archive', 'practices-evicted.md'))).toBe(false);
  });
});
