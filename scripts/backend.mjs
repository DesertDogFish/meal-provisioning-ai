/**
 * Dev-бэкенд как управляемый процесс: status / up / down / wait.
 *
 * Зачем: дважды за заход 10.12.2026 бэкенд на :8080 оказывался лежать, потому что был
 * запущен внутри сессии саб-агента или фонового job'а и умирал вместе с ней. Из-за этого
 * «живые» проверки падали, а отчёты получали «не подтверждено».
 *
 * Использование:
 *   node scripts/backend.mjs status   # слушает ли :8080, отвечает ли API
 *   node scripts/backend.mjs up       # запустить отдельным процессом (переживает сессию), лог tmp/backend.log
 *   node scripts/backend.mjs down     # остановить процесс на :8080
 *   node scripts/backend.mjs wait     # ждать готовности до 120 с
 */

import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const API = 'http://localhost:8080/api/v1';
const LOG = path.join(ROOT, 'tmp', 'backend.log');
const cmd = process.argv[2] || 'status';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function apiAlive() {
  try {
    const r = await fetch(API + '/auth/me', { signal: AbortSignal.timeout(2500) });
    return r.status === 401 || r.ok;
  } catch {
    return false;
  }
}

function portPid() {
  try {
    const out = execSync('netstat -ano -p tcp', { encoding: 'utf8' });
    const line = out.split(/\r?\n/).find((l) => /:8080\s/.test(l) && /LISTENING/.test(l));
    return line ? Number(line.trim().split(/\s+/).pop()) : null;
  } catch {
    return null;
  }
}

async function status(quiet = false) {
  const pid = portPid();
  const alive = await apiAlive();
  if (!quiet) {
    console.log(`порт 8080: ${pid ? `pid ${pid}` : 'не слушает'} | API: ${alive ? 'отвечает' : 'не отвечает'}`);
  }
  return { pid, alive };
}

async function up() {
  const { alive } = await status(true);
  if (alive) {
    console.log('бэкенд уже работает');
    return;
  }
  fs.mkdirSync(path.dirname(LOG), { recursive: true });
  const cmdLine =
    'cd /d ' + ROOT + '\\backend && ' +
    'for /f "usebackq tokens=1,* delims==" %a in ("..\\.env") do @set "%a=%b" >nul 2>&1 & ' +
    `mvn -o -q spring-boot:run > "${LOG}" 2>&1`;
  spawn('cmd.exe', ['/c', cmdLine], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  console.log('запускаю бэкенд отдельным процессом, лог: tmp/backend.log');
  await wait();
}

async function wait(limitSec = 120) {
  for (let i = 0; i < limitSec / 3; i += 1) {
    await sleep(3000);
    if (await apiAlive()) {
      console.log(`бэкенд готов (${(i + 1) * 3} с)`);
      return true;
    }
  }
  console.log('бэкенд не поднялся за ' + limitSec + ' с — смотри tmp/backend.log');
  process.exitCode = 1;
  return false;
}

function down() {
  const pid = portPid();
  if (!pid) {
    console.log('порт 8080 свободен');
    return;
  }
  execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' });
  console.log(`остановлен pid ${pid}`);
}

if (cmd === 'status') await status();
else if (cmd === 'up') await up();
else if (cmd === 'down') down();
else if (cmd === 'wait') await wait();
else console.log('использование: node scripts/backend.mjs status|up|down|wait');
