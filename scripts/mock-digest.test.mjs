// k4008: критичные тесты mock-digest (CLI, артефакты, бюджет дайджеста, Skeleton.tsx tsc).
// Запуск: npx vitest run --config vitest.scripts.config.ts scripts/mock-digest.test.mjs
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from './mock-digest/cli.mjs';

const ROOT = process.cwd();
const CLI = path.join(ROOT, 'scripts', 'mock-digest.mjs');
const TSC = path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
const MOCK_DIR = path.join(ROOT, 'provisions', 'design-lab');
const RUN_TIMEOUT = 120000;

const runCli = (args) => spawnSync(process.execPath, [CLI, ...args], {
  cwd: ROOT, encoding: 'utf8', timeout: RUN_TIMEOUT,
});

let tmpRoot = '';
let msetDir = '';
let tripDir = '';
let msetRun = null;
let tripRun = null;

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

beforeAll(() => {
  fs.mkdirSync(path.join(ROOT, 'tmp'), { recursive: true });
  tmpRoot = fs.mkdtempSync(path.join(ROOT, 'tmp', 'k4008-mock-digest-'));
  msetDir = path.join(tmpRoot, 'm-settings');
  tripDir = path.join(tmpRoot, 'trip2');
  msetRun = runCli(['--screen', 'm-settings', '--out', msetDir, '--shots']);
  tripRun = runCli([
    '--mock', path.join(MOCK_DIR, 'trip2.html'), '--width', '390', '--stage', 'menu',
    '--out', tripDir, '--shots', '--json',
  ]);
}, RUN_TIMEOUT);

afterAll(() => {
  if (tmpRoot) fs.rmSync(tmpRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('mock-digest CLI и артефакты', () => {
  it('m-settings: создаёт все артефакты, digest.json валиден, digest.md в бюджете 2–8 KB и меньше исходника', () => {
    expect(msetRun.status, msetRun.stderr).toBe(0);
    const required = [
      'digest.md', 'digest.json', 'markup.html', 'skeleton.css', 'Skeleton.tsx',
      'behavior.js', 'behavior-index.md', 'shot-top.png', 'shot-full.png',
    ];
    for (const name of required) {
      const file = path.join(msetDir, name);
      expect(fs.existsSync(file), name).toBe(true);
      expect(fs.statSync(file).size, name).toBeGreaterThan(0);
    }
    const json = readJson(path.join(msetDir, 'digest.json'));
    expect(json.slug).toBe('m-settings');
    expect(json.counts.nodes).toBeGreaterThan(0);
    expect(json.counts.controls).toBeGreaterThan(0);
    expect(Object.keys(json.measurements).length).toBe(json.counts.nodes);
    expect(json.tree.k).toBe('el');
    expect(json.css.keptRules).toBeGreaterThan(0);
    expect(json.css.cssomClosed).toBe(false);
    expect(Array.isArray(json.behavior.functions)).toBe(true);
    expect(json.behavior.functions.length).toBeGreaterThan(0);

    const digestFile = path.join(msetDir, 'digest.md');
    const digestBytes = fs.statSync(digestFile).size;
    const sourceBytes = fs.statSync(path.join(MOCK_DIR, 'm-settings.html')).size;
    // Решение по порогу зафиксировано в tasks/mock-port-method.md («Решение по порогу digest», ревью-17):
    // для короткого макета m-settings 10% = 622 B меньше 7 обязательных разделов + дерева из 66 узлов,
    // поэтому порог здесь — 2–8 KB и <=80% исходника; строгий <=10% действует для большого trip2 (ниже).
    const M_SETTINGS_MAX_SOURCE_RATIO = 0.8;
    expect(sourceBytes).toBeGreaterThan(5000);
    expect(digestBytes).toBeLessThanOrEqual(8000);
    expect(digestBytes).toBeGreaterThanOrEqual(2000);
    expect(digestBytes / sourceBytes).toBeLessThanOrEqual(M_SETTINGS_MAX_SOURCE_RATIO);
    const md = fs.readFileSync(digestFile, 'utf8');
    for (const n of [1, 2, 3, 4, 5, 6, 7]) expect(md).toContain('## ' + n + '.');
  });

  it('trip2 (stage menu): digest.md <=10% исходника, data.json и скриншоты созданы', () => {
    expect(tripRun.status, tripRun.stderr).toBe(0);
    const summary = JSON.parse(tripRun.stdout);
    const sourceBytes = fs.statSync(path.join(MOCK_DIR, 'trip2.html')).size;
    const digestBytes = fs.statSync(path.join(tripDir, 'digest.md')).size;
    expect(digestBytes).toBe(summary.digestBytes);
    expect(digestBytes).toBeLessThanOrEqual(Math.floor(sourceBytes * 0.10));
    expect(summary.ratioPercent).toBeLessThanOrEqual(10);
    expect(fs.existsSync(path.join(tripDir, 'shot-top.png'))).toBe(true);
    expect(fs.existsSync(path.join(tripDir, 'shot-full.png'))).toBe(true);
    const dataFile = path.join(tripDir, 'data.json');
    expect(fs.existsSync(dataFile)).toBe(true);
    expect(readJson(dataFile)).toBeTypeOf('object');
    const json = readJson(path.join(tripDir, 'digest.json'));
    expect(json.stage).toBe('menu');
    expect(json.width).toBe(390);
    expect(json.counts.nodes).toBeGreaterThan(100);
    expect(json.counts.scripts).toBeGreaterThan(0);
  });

  it('stdout mock-digest — только сводка (без сырых HTML/CSS/JS)', () => {
    const out = msetRun.stdout;
    expect(out).toContain('mock-digest: m-settings');
    expect(out.length).toBeLessThan(4000);
    expect(out.split('\n').length).toBeLessThan(30);
    for (const marker of ['<!doctype', '<html', '<div', 'function ', 'const ', '</style>', 'body.has-phone']) {
      expect(out.toLowerCase()).not.toContain(marker.toLowerCase());
    }
    // --json печатает один валидный JSON без преамбулы
    expect(() => JSON.parse(tripRun.stdout)).not.toThrow();
  });

  it('Skeleton.tsx обоих экранов проходит tsc --noEmit (strict)', () => {
    const files = [path.join(msetDir, 'Skeleton.tsx'), path.join(tripDir, 'Skeleton.tsx')];
    for (const f of files) expect(fs.existsSync(f)).toBe(true);
    const res = spawnSync(process.execPath, [
      TSC, '--noEmit', '--jsx', 'react-jsx', '--strict', '--skipLibCheck',
      '--moduleResolution', 'bundler', '--module', 'esnext', '--target', 'es2020',
      '--noUnusedLocals', ...files,
    ], { cwd: ROOT, encoding: 'utf8', timeout: RUN_TIMEOUT });
    expect(res.status, res.stdout + res.stderr).toBe(0);
  });

  it('parseArgs: алиас m-settings, валидация ширины/темы, --no-skeleton', () => {
    const opts = parseArgs(['--screen', 'm-settings']);
    expect(opts.slug).toBe('m-settings');
    expect(opts.width).toBe(390);
    expect(opts.mockFile.replace(/\\/g, '/')).toMatch(/provisions\/design-lab\/m-settings\.html$/);
    expect(parseArgs(['--mock', 'provisions/design-lab/trip2.html', '--width', '390', '--stage', 'menu', '--no-skeleton']).stage).toBe('menu');
    expect(parseArgs(['--screen', 'm-settings', '--no-skeleton']).noSkeleton).toBe(true);
    expect(() => parseArgs(['--screen', 'm-settings', '--width', '100'])).toThrow(/320\.\.2560/);
    expect(() => parseArgs(['--screen', 'm-settings', '--theme', 'pink'])).toThrow(/light\|dark/);
    expect(() => parseArgs([])).toThrow(/нужен --screen/);
    expect(parseArgs(['--help']).help).toBe(true);
    const bad = runCli([]);
    expect(bad.status).toBe(2);
    expect(bad.stderr).toContain('нужен --screen');
  });
});
