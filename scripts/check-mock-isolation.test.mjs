// Тесты scripts/check-mock-isolation.mjs (k1678): mock не должен попадать в прод-артефакт и precache.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const SCRIPT = path.join(ROOT, 'scripts', 'check-mock-isolation.mjs');
let dir = null;

function makeDist({ assets = [], precache = ['/assets/index-abc.js'] } = {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mockiso-'));
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  for (const a of assets) fs.writeFileSync(path.join(dir, 'assets', a), '// x');
  if (precache !== null) {
    fs.writeFileSync(path.join(dir, 'precache-manifest.json'), JSON.stringify({ generatedAt: 'x', urls: precache }), 'utf8');
  }
  return dir;
}

function run(env = {}) {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', [SCRIPT, '--dist', dir], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 60000,
      env: { ...process.env, VITE_ENABLE_MOCK: '', ...env },
    });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  return { code, out };
}

describe('check-mock-isolation.mjs', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('чистый артефакт: mock-файлов и записей precache нет → exit 0', () => {
    makeDist();
    const r = run();
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/не попал/);
  });

  it('mock-чанк в dist → exit 1 и он назван', () => {
    makeDist({ assets: ['mockServer-D4XNfE4G.js'] });
    const r = run();
    expect(r.code).toBe(1);
    expect(r.out).toContain('mockServer-D4XNfE4G.js');
  });

  it('mock в precache-manifest → exit 1 (его скачал бы каждый пользователь PWA)', () => {
    makeDist({ precache: ['/assets/index-abc.js', '/assets/mockPersistence-C0bP2r-h.js'] });
    const r = run();
    expect(r.code).toBe(1);
    expect(r.out).toContain('precache /assets/mockPersistence-C0bP2r-h.js');
  });

  it('явная демо-сборка VITE_ENABLE_MOCK=true: mock разрешён, exit 0', () => {
    makeDist({ assets: ['mockServer-D4XNfE4G.js'], precache: ['/assets/mockServer-D4XNfE4G.js'] });
    const r = run({ VITE_ENABLE_MOCK: 'true' });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/разрешён/);
  });

  it('нет каталога сборки → exit 2 с подсказкой', () => {
    dir = path.join(os.tmpdir(), 'mockiso-missing-' + Date.now());
    const r = run();
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/сначала npm run build/);
  });

  it('битый precache-manifest → exit 2, а не молчаливое «ок»', () => {
    makeDist();
    fs.writeFileSync(path.join(dir, 'precache-manifest.json'), '{ not json', 'utf8');
    const r = run();
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/не читается/);
  });
});
