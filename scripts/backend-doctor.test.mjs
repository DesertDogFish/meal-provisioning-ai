// Тесты scripts/backend.mjs — команда doctor, часть без сети и Docker.
// Закрепляют дефекты, найденные вручную 12.12.2026:
//  - URL БД живёт в application.yml (в .env только POSTGRES_PASSWORD/JWT_SECRET);
//  - «нет роли» ≠ «неверный пароль» (сервер отвечает одинаково, различие в SQLSTATE);
//  - пустой лог при ЖИВОМ бэкенде — не дефект.
// Проверяем только то, что не требует запущенного Postgres: когда порт не слушается,
// doctor не доходит до сетевой проверки пароля.
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
let dir = null;

/**
 * Свободный порт, который тест только что держал и отпустил: фикстура не зависит от
 * того, что на машине (или в CI) случайно слушается конкретный порт.
 */
function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

function ymlWithDbUrl(port) {
  return `spring:\n  datasource:\n    url: jdbc:postgresql://localhost:${port}/provision\n`;
}

/**
 * Окружение дочернего скрипта задаёт тест, а не рабочее дерево: иначе переменные
 * разработчика (SPRING_DATASOURCE_URL, POSTGRES_PASSWORD, BACKEND_LOG, …) меняют
 * поведение doctor и тест зеленеет/краснеет от машины, а не от кода.
 */
function childEnv(extra = {}) {
  const env = { ...process.env, BACKEND_PORT: '59997', ...extra };
  for (const key of ['SPRING_DATASOURCE_URL', 'DB_URL', 'DATABASE_URL', 'POSTGRES_PASSWORD', 'SPRING_DATASOURCE_PASSWORD', 'SPRING_DATASOURCE_USERNAME', 'BACKEND_LOG']) delete env[key];
  return env;
}

function makeProject({ env = null, yml = null, log = null } = {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bdoctor-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'backend', 'src', 'main', 'resources'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts', 'backend.mjs'), path.join(dir, 'scripts', 'backend.mjs'));
  if (env !== null) fs.writeFileSync(path.join(dir, '.env'), env, 'utf8');
  if (yml !== null) fs.writeFileSync(path.join(dir, 'backend', 'src', 'main', 'resources', 'application.yml'), yml, 'utf8');
  if (log !== null) fs.writeFileSync(path.join(dir, 'tmp', 'backend.log'), log, 'utf8');
  return dir;
}

function doctor(extra = []) {
  let out;
  let code = 0;
  try {
    // BACKEND_PORT на заведомо свободный порт: иначе doctor увидит ЖИВОЙ стенд проекта
    // на :8080 и сразу выйдет «бэкенд работает», ничего не проверив.
    out = execFileSync('node', ['scripts/backend.mjs', 'doctor', ...extra], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 60000,
      env: childEnv(),
    });
  } catch (e) {
    code = e.status ?? 1;
    out = `${e.stdout || ''}${e.stderr || ''}`;
  }
  return { code, out };
}

describe('backend.mjs doctor', () => {
  beforeEach(() => {
    dir = null;
  });
  afterEach(() => {
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it('берёт порт БД из application.yml, а не только из .env', async () => {
    // В .env нет URL — только пароль. Регресс: doctor писал «URL БД не найден».
    const dbPort = await freePort();
    makeProject({
      env: 'POSTGRES_PASSWORD=secret\nJWT_SECRET=x\n',
      yml: ymlWithDbUrl(dbPort),
    });
    const r = doctor();
    expect(r.out).not.toMatch(/URL БД не найден/);
    // свободный порт не слушается → doctor говорит именно про него, даже без docker-контейнеров
    expect(r.out).toMatch(new RegExp(`${dbPort}|НЕ слушается`));
  });

  it('отмечает отсутствующий .env конкретно (JWT_SECRET)', async () => {
    makeProject({ env: null, yml: ymlWithDbUrl(await freePort()) });
    const r = doctor();
    expect(r.out).toMatch(/нет файла \.env/);
  });

  it('в .env с обязательными переменными не ругается на них', async () => {
    makeProject({
      env: 'POSTGRES_PASSWORD=secret\nJWT_SECRET=x\n',
      yml: ymlWithDbUrl(await freePort()),
    });
    const r = doctor();
    expect(r.out).toMatch(/ключевые переменные на месте/);
  });

  it('пустой лог при недоступном бэкенде — отдельная причина с командой', async () => {
    makeProject({ env: 'POSTGRES_PASSWORD=s\nJWT_SECRET=x\n', yml: ymlWithDbUrl(await freePort()), log: '' });
    const r = doctor();
    // бэкенд на 8080 в песочнице не слушается, значит пустой лог = причина
    expect(r.out).toMatch(/backend\.log|не дошёл до вывода|не определён/);
  });

  it('doctor без проблем возвращает exit 0, с причинами — exit 1', async () => {
    makeProject({ env: 'POSTGRES_PASSWORD=s\nJWT_SECRET=x\n', yml: ymlWithDbUrl(await freePort()) });
    const r = doctor();
    // порт 8080 не слушается → будут причины → exit 1
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/НАЙДЕНО причин|явных причин не найдено/);
  });
});

/**
 * k1807: status не должен выдавать зависший процесс за живой стенд.
 * Двойник API поднимается в этом же процессе, поэтому дочерний скрипт запускаем
 * асинхронно (execFile), а не execFileSync: иначе сервер не может ответить, пока
 * событийный цикл заблокирован.
 */
describe('backend.mjs status: живость API по ответу, а не по факту HTTP', () => {
  /** response: код статуса или 'hang' — соединение принимается, ответа нет. */
  function fakeApi(response) {
    return new Promise((resolve) => {
      const server = http.createServer((req, res) => {
        if (response === 'hang') return;
        res.writeHead(response, { 'Content-Type': 'application/json' }).end('{}');
      });
      server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
    });
  }

  async function statusOf(port) {
    try {
      // process.execPath + пустой PATH: в системе нет netstat, как на ubuntu-раннере CI.
      // «Порт слушает» должно следовать из сетевого факта, а не из Windows-утилиты.
      const { stdout } = await execFileAsync(process.execPath, ['scripts/backend.mjs', 'status'], {
        cwd: dir,
        encoding: 'utf8',
        timeout: 30000,
        env: childEnv({ BACKEND_PORT: String(port), PATH: '' }),
      });
      return stdout;
    } catch (e) {
      return `${e.stdout || ''}${e.stderr || ''}`;
    }
  }

  async function withFakeApi(response, check) {
    makeProject();
    const { server, port } = await fakeApi(response);
    try {
      await check(port);
    } finally {
      server.closeAllConnections?.();
      server.close();
    }
  }

  it('503 от API — не жив: отдельное состояние «порт слушает, API не отвечает»', async () => {
    await withFakeApi(503, async (port) => {
      const out = await statusOf(port);
      expect(out).toMatch(/API: не отвечает/);
      expect(out).toContain('503');
      expect(out).toMatch(/НЕ готов/);
    });
  });

  it('таймаут API (порт слушает, ответа нет) — не жив', async () => {
    await withFakeApi('hang', async (port) => {
      const out = await statusOf(port);
      expect(out).toMatch(/API: не отвечает/);
      expect(out).toMatch(/таймаут/);
    });
  });

  for (const code of [200, 401, 403, 404]) {
    it(`HTTP ${code} от API — жив`, async () => {
      await withFakeApi(code, async (port) => {
        const out = await statusOf(port);
        expect(out).toMatch(/API: отвечает/);
      });
    });
  }
});
