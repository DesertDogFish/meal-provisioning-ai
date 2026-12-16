// Тесты scripts/backend.mjs up: выбор пути запуска (готовый jar vs сборка jar).
// Проверяем РЕШЕНИЕ (--dry-run), а не спавн процессов: тест не должен поднимать стенд
// и не должен трогать чужой :8080. BACKEND_PORT уводим на заведомо свободный порт.
//
// Свежесть jar определяется ШТАМПОМ, а не mtime: spring-boot собирает jar с фиксированной
// меткой (reproducible build, 1980-02-01), и по mtime любой jar всегда «старше» исходников.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
let dir = null;

/**
 * Мини-проект: backend/src + .env, при желании собранный jar и штамп свежести.
 * Возрасты в мс ОТНОСИТЕЛЬНО сейчас: sourceAgeMs > stampAgeMs = jar свежее исходников.
 */
function makeProject({ jars = [], jarAgeMs = 0, sourceAgeMs = 60_000, stampAgeMs = null, stampSize = null } = {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bfast-'));
  fs.mkdirSync(path.join(dir, 'scripts', 'lib'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'lib', 'port-ready.mjs'), path.join(dir, 'scripts', 'lib', 'port-ready.mjs'));
  fs.mkdirSync(path.join(dir, 'backend', 'src', 'main', 'resources'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'backend', 'target'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'backend.mjs'), path.join(dir, 'scripts', 'backend.mjs'));
  fs.writeFileSync(path.join(dir, '.env'), 'JWT_SECRET=x\n', 'utf8');
  const now = Date.now();
  const age = (p, ms) => fs.utimesSync(p, new Date(now - ms), new Date(now - ms));
  const src = path.join(dir, 'backend', 'src', 'main', 'resources', 'application.yml');
  fs.writeFileSync(src, 'server:\n  port: 8080\n', 'utf8');
  age(src, sourceAgeMs);
  for (const name of jars) {
    const p = path.join(dir, 'backend', 'target', name);
    fs.writeFileSync(p, 'jar', 'utf8');
    age(p, jarAgeMs);
  }
  if (stampAgeMs !== null) {
    const stamp = path.join(dir, 'backend', 'target', '.backend-jar.stamp');
    const size = stampSize ?? (jars[0] ? fs.statSync(path.join(dir, 'backend', 'target', jars[0])).size : 0);
    fs.writeFileSync(stamp, JSON.stringify({ jar: jars[0] || 'app.jar', size, at: new Date(now - stampAgeMs).toISOString() }), 'utf8');
  }
  return dir;
}

function upDry() {
  let out;
  let code = 0;
  try {
    out = execFileSync('node', ['scripts/backend.mjs', 'up', '--dry-run'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 60000,
      env: { ...process.env, BACKEND_PORT: '59996', BACKEND_DRY_RUN: '1' },
    });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  return { code, out };
}

describe('backend.mjs up: выбор пути запуска', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('свежий jar со штампом → запуск java -jar', () => {
    makeProject({ jars: ['app.jar'], sourceAgeMs: 60_000, stampAgeMs: 0 });
    const r = upDry();
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/план запуска: jar/);
    expect(r.out).toMatch(/app\.jar/);
  });

  it('jar есть, но штампа нет → сборка (mtime jar не показатель: reproducible build)', () => {
    makeProject({ jars: ['app.jar'], sourceAgeMs: 60_000 });
    const r = upDry();
    expect(r.out).toMatch(/план запуска: build\+jar/);
    expect(r.out).toMatch(/нет штампа/);
  });

  it('jar нет → сборка jar, а не молчаливый maven', () => {
    makeProject({ jars: [] });
    const r = upDry();
    expect(r.out).toMatch(/план запуска: build\+jar/);
    expect(r.out).toMatch(/jar не собран/);
  });

  it('штамп старше исходников → сборка jar', () => {
    makeProject({ jars: ['app.jar'], sourceAgeMs: 0, stampAgeMs: 120_000 });
    const r = upDry();
    expect(r.out).toMatch(/план запуска: build\+jar/);
    expect(r.out).toMatch(/старше исходников/);
  });

  it('jar перезаписан после сборки (размер не совпал со штампом) → сборка', () => {
    makeProject({ jars: ['app.jar'], stampAgeMs: 0, stampSize: 999 });
    const r = upDry();
    expect(r.out).toMatch(/план запуска: build\+jar/);
    expect(r.out).toMatch(/изменился после сборки/);
  });

  it('jar.original и -sources.jar не считаются запускаемым jar', () => {
    makeProject({ jars: ['app.jar.original', 'app-sources.jar'] });
    const r = upDry();
    expect(r.out).toMatch(/план запуска: build\+jar/);
  });

  it('свежий jar выбирается среди нескольких', () => {
    makeProject({ jars: ['old.jar', 'new.jar'], stampAgeMs: 0 });
    fs.utimesSync(path.join(dir, 'backend', 'target', 'old.jar'), new Date(Date.now() - 600_000), new Date(Date.now() - 600_000));
    const r = upDry();
    expect(r.out).toMatch(/план запуска: jar/);
    expect(r.out).toMatch(/new\.jar/);
  });

  it('dry-run ничего не запускает и не пишет лог', () => {
    makeProject({ jars: ['app.jar'], stampAgeMs: 0 });
    upDry();
    expect(fs.existsSync(path.join(dir, 'tmp', 'backend.log'))).toBe(false);
  });
});
