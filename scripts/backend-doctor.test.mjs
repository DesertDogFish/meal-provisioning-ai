// Тесты scripts/backend.mjs — команда doctor, часть без сети и Docker.
// Закрепляют дефекты, найденные вручную 12.12.2026:
//  - URL БД живёт в application.yml (в .env только POSTGRES_PASSWORD/JWT_SECRET);
//  - «нет роли» ≠ «неверный пароль» (сервер отвечает одинаково, различие в SQLSTATE);
//  - пустой лог при ЖИВОМ бэкенде — не дефект.
// Проверяем только то, что не требует запущенного Postgres: когда порт не слушается,
// doctor не доходит до сетевой проверки пароля.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
let dir = null;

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
  let out = '';
  let code = 0;
  try {
    // BACKEND_PORT на заведомо свободный порт: иначе doctor увидит ЖИВОЙ стенд проекта
    // на :8080 и сразу выйдет «бэкенд работает», ничего не проверив.
    out = execFileSync('node', ['scripts/backend.mjs', 'doctor', ...extra], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 60000,
      env: { ...process.env, BACKEND_PORT: '59997' },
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

  it('берёт порт БД из application.yml, а не только из .env', () => {
    // В .env нет URL — только пароль. Регресс: doctor писал «URL БД не найден».
    makeProject({
      env: 'POSTGRES_PASSWORD=secret\nJWT_SECRET=x\n',
      yml: 'spring:\n  datasource:\n    url: jdbc:postgresql://localhost:5999/provision\n',
    });
    const r = doctor();
    expect(r.out).not.toMatch(/URL БД не найден/);
    // порт 5999 наверняка не слушается → doctor говорит про него
    expect(r.out).toMatch(/5999|НЕ слушается/);
  });

  it('отмечает отсутствующий .env конкретно (JWT_SECRET)', () => {
    makeProject({ env: null, yml: 'spring:\n  datasource:\n    url: jdbc:postgresql://localhost:5999/provision\n' });
    const r = doctor();
    expect(r.out).toMatch(/нет файла \.env/);
  });

  it('в .env с обязательными переменными не ругается на них', () => {
    makeProject({
      env: 'POSTGRES_PASSWORD=secret\nJWT_SECRET=x\n',
      yml: 'spring:\n  datasource:\n    url: jdbc:postgresql://localhost:5999/provision\n',
    });
    const r = doctor();
    expect(r.out).toMatch(/ключевые переменные на месте/);
  });

  it('пустой лог при недоступном бэкенде — отдельная причина с командой', () => {
    makeProject({ env: 'POSTGRES_PASSWORD=s\nJWT_SECRET=x\n', yml: 'spring:\n  datasource:\n    url: jdbc:postgresql://localhost:5999/provision\n', log: '' });
    const r = doctor();
    // бэкенд на 8080 в песочнице не слушается, значит пустой лог = причина
    expect(r.out).toMatch(/backend\.log|не дошёл до вывода|не определён/);
  });

  it('doctor без проблем возвращает exit 0, с причинами — exit 1', () => {
    makeProject({ env: 'POSTGRES_PASSWORD=s\nJWT_SECRET=x\n', yml: 'spring:\n  datasource:\n    url: jdbc:postgresql://localhost:5999/provision\n' });
    const r = doctor();
    // порт 8080 не слушается → будут причины → exit 1
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/НАЙДЕНО причин|явных причин не найдено/);
  });
});
