/**
 * Dev-бэкенд как управляемый процесс: status / up / down / wait.
 *
 * Зачем: дважды за заход 10.12.2026 бэкенд на :8080 оказывался лежать, потому что был
 * запущен внутри сессии саб-агента или фонового job'а и умирал вместе с ней. Из-за этого
 * «живые» проверки падали, а отчёты получали «не подтверждено».
 *
 * Использование:
 *   node scripts/backend.mjs status   # слушает ли :8080, отвечает ли API
 *                                     # жив = 2xx/401/403/404; 503/таймаут = стенд НЕ готов (k1807)
 *   node scripts/backend.mjs up       # запустить отдельным процессом (переживает сессию), лог tmp/backend.log
 *                                     # сначала свежий jar (java -jar), иначе сборка jar; mvn spring-boot:run — последний fallback
 *   node scripts/backend.mjs down     # остановить процесс на :8080
 *   node scripts/backend.mjs logs [--tail 50]  # хвост tmp/backend.log: что сервис говорит
 *   node scripts/backend.mjs wait     # ждать готовности до 120 с
 *   node scripts/backend.mjs doctor   # ПОЧЕМУ не поднимается: порт, БД, .env, лог, причина падения
 *   node scripts/backend.mjs ensure   # ГАРАНТИРОВАТЬ стенд: поднять, если лежит, и подтвердить готовность
 *
 * ensure появился 12.12.2026 по совету #21: агент не должен сам помнить «сначала проверь стенд»;
 * одна команда возвращает 0 только если API реально отвечает.
 */

import { spawn, execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const ROOT = process.cwd();
// Порт настраиваемый: тесты и второй стенд не должны цепляться к живому :8080,
// иначе doctor в изоляции сразу говорит «бэкенд работает» и ничего не проверяет.
const PORT = Number(process.env.BACKEND_PORT || 8080);
const API = `http://localhost:${PORT}/api/v1`;
// BACKEND_LOG: переопределение для проверок, чтобы не затирать живой лог работающего стенда
const LOG = process.env.BACKEND_LOG ? path.resolve(process.env.BACKEND_LOG) : path.join(ROOT, 'tmp', 'backend.log');
const BACKEND_DIR = path.join(ROOT, 'backend');
const TARGET = path.join(BACKEND_DIR, 'target');
// jar собирается с фиксированной меткой (reproducible build, mtime 1980) — свежесть
// определяем по штампу, который ставим сами после успешной сборки.
const JAR_STAMP = path.join(TARGET, '.backend-jar.stamp');
const cmd = process.argv[2] || 'status';
/** Аргумент вида --tail 50 (общего парсера у скрипта нет: команда - argv[2]). */
const argOf = (name, def = '') => {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : def;
};
// --dry-run: показать выбранный путь запуска и ничего не поднимать (так проверяется выбор jar/maven).
const DRY_RUN = process.env.BACKEND_DRY_RUN === '1' || process.argv.includes('--dry-run');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Проба API: жив ли стенд. k1807: «жив» = приложение отвечает по HTTP осмысленно
 * (2xx; 401/403 — защищённый эндпоинт; 404 — маршрута/ресурса нет), а НЕ «на порт
 * что-то ответило»: зависший бэкенд отдаёт 503 или не отвечает вовсе, и это должно
 * быть видно как «стенд не готов», а не «API отвечает».
 */
async function apiProbe() {
  try {
    const r = await fetch(API + '/auth/me', { signal: AbortSignal.timeout(2500) });
    const alive = r.ok || r.status === 401 || r.status === 403 || r.status === 404;
    return { alive, http: r.status };
  } catch (e) {
    return { alive: false, http: null, timeout: e?.name === 'TimeoutError' };
  }
}

async function apiAlive() {
  return (await apiProbe()).alive;
}

function portPid() {
  try {
    const out = execSync('netstat -ano -p tcp', { encoding: 'utf8' });
    const line = out.split(/\r?\n/).find((l) => new RegExp(`:${PORT} +`).test(l) && /LISTENING/.test(l));
    return line ? Number(line.trim().split(/\s+/).pop()) : null;
  } catch {
    return null;
  }
}

async function status(quiet = false) {
  const pid = portPid();
  const probe = await apiProbe();
  const alive = probe.alive;
  // «Порт слушает» — сетевой факт, а не побочный продукт netstat: pid есть только на
  // Windows (netstat -ano), поэтому на остальных платформах спрашиваем сам порт.
  // Иначе Linux-стенд печатался бы «не слушает» даже когда API отвечает 503.
  const listening = pid !== null || await portOpen(PORT);
  if (!quiet) {
    // k1807: «порт слушает» и «API жив» — разные факты. Зависший процесс печатается
    // отдельным состоянием с причиной (503/таймаут), чтобы не было ложного «живой».
    const port = listening ? (pid ? `pid ${pid}${alive ? '' : ' слушает'}` : 'слушает') : 'не слушает';
    const reason = probe.http ? `HTTP ${probe.http}` : probe.timeout ? 'таймаут' : 'нет ответа';
    const api = alive ? 'отвечает' : `не отвечает (${reason})`;
    console.log(`порт ${PORT}: ${port} | API: ${api}${listening && !alive ? ' | стенд НЕ готов' : ''}`);
  }
  return { pid, alive, http: probe.http };
}

/** Собранные Spring Boot jar: без sources/javadoc/.original, свежие первыми. */
function findJars() {
  try {
    return fs.readdirSync(TARGET)
      .filter((f) => f.endsWith('.jar') && !/-(sources|javadoc)\.jar$/.test(f) && !f.endsWith('.original'))
      .map((f) => ({ path: path.join(TARGET, f), mtimeMs: fs.statSync(path.join(TARGET, f)).mtimeMs }))
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
  } catch {
    return [];
  }
}

/** Самая свежая метка кода/ресурсов/pom: если jar старше — он устарел. */
function newestSourceMs() {
  let newest = 0;
  const mark = (p) => { try { newest = Math.max(newest, fs.statSync(p).mtimeMs); } catch { /* нет файла */ } };
  const walk = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else mark(p);
    }
  };
  walk(path.join(BACKEND_DIR, 'src'));
  mark(path.join(BACKEND_DIR, 'pom.xml'));
  return newest;
}

/**
 * Как стартовать: готовый свежий jar (секунды) или сборка jar (долго).
 * Решение вынесено отдельной функцией, чтобы его проверяли тесты, а не только живой запуск.
 */
function launchPlan() {
  const jar = findJars()[0];
  if (!jar) return { mode: 'build+jar', why: 'jar не собран' };
  let stamp = null;
  try { stamp = JSON.parse(fs.readFileSync(JAR_STAMP, 'utf8')); } catch { /* штампа нет */ }
  if (!stamp || !stamp.at) return { mode: 'build+jar', why: 'jar собран не нами — нет штампа свежести' };
  // размер — дешёвый отпечаток: неудачная сборка могла перезаписать jar, а штамп остаться
  let size = 0;
  try { size = fs.statSync(jar.path).size; } catch { /* jar исчез */ }
  if (stamp.size !== size) return { mode: 'build+jar', why: 'jar изменился после сборки' };
  const newest = newestSourceMs();
  if (newest && Date.parse(stamp.at) < newest) return { mode: 'build+jar', why: 'jar старше исходников' };
  return { mode: 'jar', jar };
}

/** java из JAVA_HOME, если он там есть: mvn находит JVM сам, а spawn('java') может не найти. */
function javaCmd() {
  const home = process.env.JAVA_HOME;
  if (home) {
    const exe = path.join(home, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
    if (fs.existsSync(exe)) return exe;
  }
  return 'java';
}

async function up() {
  const { pid, alive } = await status(true);
  if (alive) {
    console.log('бэкенд уже работает');
    return;
  }
  if (pid) {
    // k1807: занятый порт с мёртвым API (503/таймаут) — не «готов», и второй maven
    // на этот порт не встанет. Останавливаем зависший процесс штатным down().
    console.log(`порт ${PORT} занят pid ${pid}, но API не отвечает — останавливаю перед запуском`);
    down();
    await sleep(1500);
  }
  const plan = launchPlan();
  if (DRY_RUN) {
    console.log(`план запуска: ${plan.mode}${plan.jar ? ' · ' + path.relative(ROOT, plan.jar.path) : ''}${plan.why ? ' · ' + plan.why : ''}`);
    return;
  }
  fs.mkdirSync(path.dirname(LOG), { recursive: true });
  // .env читаем в Node и передаём в окружение: парсинг внутри cmd-строки ломался
  // (бэкенд не стартовал, лог не обновлялся).
  const env = { ...process.env };
  const envFile = path.join(ROOT, '.env');
  if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([^#=]+?)\s*=\s*(.*)$/);
      if (m) env[m[1].trim()] = m[2].trim().replace(/^"|"$/g, '');
    }
  }
  const out = fs.openSync(LOG, 'w');
  const spawnDetached = (file, argv) => {
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- spawn без shell, argv-массивом; file/argv из плана запуска бэкенда
    const child = spawn(file, argv, { cwd: BACKEND_DIR, env, detached: true, stdio: ['ignore', out, out], windowsHide: true });
    child.unref();
    return child;
  };
  let child;
  if (plan.mode === 'jar') {
    child = spawnDetached(javaCmd(), ['-jar', plan.jar.path]);
  } else {
    console.log(`нет свежего jar (${plan.why}) — собираю, это долго`);
    let built;
    try {
      execSync('cmd.exe /c "mvn -o -q -DskipTests package"', { cwd: BACKEND_DIR, env, stdio: 'inherit' });
      built = true;
    } catch {
      built = false;
    }
    const jar = findJars()[0];
    if (built && jar) {
      // штамп свежести: следующий up не будет пересобирать jar без нужды
      try {
        fs.writeFileSync(JAR_STAMP, JSON.stringify({ jar: path.basename(jar.path), size: fs.statSync(jar.path).size, at: new Date().toISOString() }));
      } catch { /* не критично */ }
      child = spawnDetached(javaCmd(), ['-jar', jar.path]);
    } else {
      console.log('собранный jar не появился — запускаю старый путь (mvn spring-boot:run)');
      child = spawnDetached('cmd.exe', ['/c', 'mvn -o -q spring-boot:run']);
    }
  }
  console.log('запускаю бэкенд отдельным процессом, лог: tmp/backend.log');
  await wait(120, child);
}

/** Последние n строк лога: причина вместо «смотри сам». */
function logTail(n = 15) {
  try {
    const text = fs.readFileSync(LOG, 'utf8').trim();
    if (!text) return '(лог пуст)';
    return text.split(/\r?\n/).slice(-n).join('\n');
  } catch {
    return '(лога нет)';
  }
}

/**
 * Проверка пароля к PostgreSQL по сетевому протоколу, без psql и без docker.
 * Возвращает: 'ok' | 'bad-password' | 'no-db' | 'unknown'.
 * Отвечаем на запрос аутентификации: cleartext(3), md5(5), SCRAM-SHA-256(10).
 */
function pgAuthCheck(host, port, user, password, database) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
        /* уже закрыт */
      }
      resolve(v);
    };
    const socket = net.connect({ port, host });
    socket.setTimeout(5000, () => done('unknown'));
    socket.on('error', () => done('unknown'));

    const packet = (type, payload) => {
      const b = Buffer.alloc(1 + 4 + payload.length);
      b.write(type, 0, 'ascii');
      b.writeInt32BE(4 + payload.length, 1);
      payload.copy(b, 5);
      return b;
    };
    const nonce = crypto.randomBytes(18).toString('base64');
    const clientFirstBare = `n=,r=${nonce}`;
    let buf = Buffer.alloc(0);

    socket.on('connect', () => {
      const body = Buffer.concat([
        Buffer.from([0, 3, 0, 0]),
        Buffer.from(`user\0${user}\0database\0${database}\0\0`, 'utf8'),
      ]);
      const b = Buffer.alloc(4 + body.length);
      b.writeInt32BE(4 + body.length, 0);
      body.copy(b, 4);
      socket.write(b);
    });

    socket.on('data', (chunk) => {
      try {
        buf = Buffer.concat([buf, chunk]);
        while (buf.length >= 5) {
          const type = String.fromCharCode(buf[0]);
          const len = buf.readInt32BE(1);
          if (buf.length < 1 + len) break;
          const p = buf.subarray(5, 1 + len);
          buf = buf.subarray(1 + len);
          if (type === 'R') {
            const code = p.readInt32BE(0);
            if (code === 10) {
              const mech = Buffer.from('SCRAM-SHA-256\0', 'utf8');
              const data = Buffer.from(`n,,${clientFirstBare}`, 'utf8');
              const lb = Buffer.alloc(4);
              lb.writeInt32BE(data.length, 0);
              socket.write(packet('p', Buffer.concat([mech, lb, data])));
            } else if (code === 11) {
              const serverFirst = p.subarray(4).toString('utf8').replace(/\0+$/, '');
              const kv = {};
              for (const part of serverFirst.split(',')) {
                const eq = part.indexOf('=');
                if (eq === 1) kv[part[0]] = part.slice(2);
              }
              if (!kv.r || !kv.s || !kv.i) return done('unknown');
              const salted = crypto.pbkdf2Sync(password, Buffer.from(kv.s, 'base64'), Number(kv.i), 32, 'sha256');
              const clientKey = crypto.createHmac('sha256', salted).update('Client Key').digest();
              const storedKey = crypto.createHash('sha256').update(clientKey).digest();
              const wo = `c=biws,r=${kv.r}`;
              const sig = crypto.createHmac('sha256', storedKey).update(`${clientFirstBare},${serverFirst},${wo}`).digest();
              const proof = Buffer.alloc(clientKey.length);
              for (let i = 0; i < clientKey.length; i++) proof[i] = clientKey[i] ^ sig[i];
              socket.write(packet('p', Buffer.from(`${wo},p=${proof.toString('base64')}`, 'utf8')));
            } else if (code === 0) {
              socket.write(packet('Q', Buffer.from('select 1\0', 'utf8')));
            } else if (code === 3) {
              socket.write(packet('p', Buffer.from(`${password}\0`, 'utf8')));
            } else if (code === 5) {
              const salt = p.subarray(4, 8);
              // nosemgrep: javascript.lang.security.audit.md5-used-as-password.md5-used-as-password -- MD5 - протокол аутентификации PostgreSQL (md5 handshake), не хранение пароля
              const inner = crypto.createHash('md5').update(password + user).digest('hex');
              const outer = crypto.createHash('md5').update(Buffer.concat([Buffer.from(inner), salt])).digest('hex');
              socket.write(packet('p', Buffer.from(`md5${outer}\0`, 'utf8')));
            }
          } else if (type === 'E') {
            const text = p.toString('utf8');
            // PostgreSQL на несуществующую роль отвечает тем же «password authentication failed»,
            // что и на неверный пароль. Это разные причины с разной починкой, поэтому различаем
            // по коду SQLSTATE: 28P01 = неверный пароль, 28000 = роль отсутствует/нет доступа.
            if (/"provision"|password authentication failed/i.test(text) && /28000/.test(text)) return done('no-role');
            if (/password authentication failed/i.test(text)) return done('bad-password');
            if (/role .* does not exist/i.test(text)) return done('no-role');
            if (/database .* does not exist/i.test(text)) return done('no-db');
            return done('unknown');
          } else if (type === 'Z') {
            return done('ok');
          }
        }
      } catch (e) {
        if (process.env.KANBAN_DEBUG_DOCTOR) console.error('pgAuthCheck error:', e.message);
        done('unknown');
      }
    });
  });
}

/**
 * ensure: стенд работает или готов на 100%. Возвращает 0 только при живом API.
 * Порядок: уже жив → поднять → ждать → если не дождались, прогнать doctor и показать причину.
 * Смысл: агенту не надо помнить «сначала проверь стенд» и не надо разбирать причину самому.
 */
async function ensure() {
  const pid = portPid();
  if (pid && (await apiAlive())) {
    console.log(`стенд уже работает (pid ${pid}) — можно проверять`);
    return 0;
  }
  await up();
  if (await apiAlive()) {
    console.log('стенд поднят и отвечает — можно проверять');
    return 0;
  }
  console.log('\nстенд НЕ поднялся. Причина:');
  await doctor();
  return 1;
}

async function wait(limitSec = 120, child = null) {
  const started = Date.now();
  const elapsed = () => Math.round((Date.now() - started) / 1000);
  let nextReport = 15;
  for (;;) {
    const sec = elapsed();
    if (sec >= limitSec) break;
    // ранняя смерть дочернего Maven: ждать нечего, показываем причину сразу
    if (child && child.exitCode !== null) {
      console.log(`бэкенд завершился с кодом ${child.exitCode} за ${sec} с. Последние строки лога:`);
      console.log(logTail());
      process.exitCode = 1;
      return false;
    }
    await sleep(3000);
    if (await apiAlive()) {
      console.log(`бэкенд готов (${elapsed()} с)`);
      return true;
    }
    if (elapsed() >= nextReport) {
      console.log(`… жду бэкенд ${elapsed()} с из ${limitSec}`);
      nextReport += 15;
    }
  }
  console.log(`бэкенд не поднялся за ${limitSec} с. Последние строки лога:`);
  console.log(logTail());
  process.exitCode = 1;
  return false;
}

/** Порт свободен? (чтобы отличить «занят другим» от «никто не слушает») */
function portOpen(port, host = '127.0.0.1', timeout = 800) {
  return new Promise((resolve) => {
    const s = net.connect({ port, host });
    const done = (v) => {
      s.destroy();
      resolve(v);
    };
    s.setTimeout(timeout);
    s.on('connect', () => done(true));
    s.on('timeout', () => done(false));
    s.on('error', () => done(false));
  });
}

function readEnvFile() {
  const p = path.join(ROOT, '.env');
  const out = {};
  if (!fs.existsSync(p)) return out;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([^#=]+?)\s*=\s*(.*)$/);
    if (m) out[m[1].trim()] = m[2].trim().replace(/^"|"$/g, '');
  }
  return out;
}

/** Разбор URL БД: какой хост/порт/база ждёт Spring.
 *  Источники по приоритету: переменная окружения → application.yml. В этом проекте .env
 *  НЕ содержит URL БД (только POSTGRES_PASSWORD/JWT_SECRET), а порт живёт в application.yml,
 *  поэтому чтение одного .env давало ложное «URL не найден». */
function dbTarget(env) {
  const fromEnv = env.SPRING_DATASOURCE_URL || env.DB_URL || env.DATABASE_URL || '';
  let raw = fromEnv;
  let source = fromEnv ? 'переменная окружения' : '';
  if (!raw) {
    const yml = path.join(ROOT, 'backend', 'src', 'main', 'resources', 'application.yml');
    if (fs.existsSync(yml)) {
      const y = fs.readFileSync(yml, 'utf8');
      const m = y.match(/url:\s*(jdbc:postgresql:\/\/[^\s]+)/i);
      if (m) {
        raw = m[1];
        source = 'backend/src/main/resources/application.yml';
      }
    }
  }
  const m = raw.match(/jdbc:postgresql:\/\/([^:/]+):(\d+)\/([^?\s]+)/i) || raw.match(/postgresql:\/\/([^:/]+):(\d+)\/([^?\s]+)/i);
  return m ? { host: m[1], port: Number(m[2]), db: m[3], raw, source } : null;
}

function dockerPs() {
  try {
    return execSync('docker ps --format "{{.Names}}|{{.Ports}}|{{.Status}}"', { encoding: 'utf8' })
      .split(/\r?\n/)
      .filter(Boolean)
      .map((l) => {
        const [name, ports, state] = l.split('|');
        return { name, ports: ports || '', state: state || '' };
      });
  } catch {
    return null;
  }
}

/**
 * doctor: отвечает на «почему не поднимается», а не только «не поднимается».
 * Порядок проверок — от дешёвых и частых причин к дорогим.
 */
async function doctor() {
  const env = readEnvFile();
  const findings = [];
  const hint = (text, fix) => findings.push({ text, fix });

  // 1) уже работает?
  const pid = portPid();
  const alive = await apiAlive();
  // С --checks идём дальше даже при живом бэкенде: часть проверок (демо-вход) полезна
  // именно на работающем стенде — это «паспорт стенда», а не только разбор поломки.
  const forceRepr = process.argv.includes('--checks');
  if (pid && alive && !forceRepr) {
    console.log(`✓ бэкенд работает (pid ${pid}), разбор не нужен (для паспорта: doctor --checks)`);
    return 0;
  }
  if (pid && alive) console.log(`✓ бэкенд работает (pid ${pid})`);

  // 2) порт 8080: занят кем-то чужим или свободен
  if (pid && !alive) {
    hint(`порт 8080 занят процессом pid ${pid}, но API не отвечает — это не наш бэкенд или он висит`, `node scripts/backend.mjs down, затем up`);
  } else {
    console.log('· порт 8080 свободен');
  }

  // 3) .env: JWT_SECRET обязателен; URL и пароль БД могут приходить из application.yml/окружения
  if (!fs.existsSync(path.join(ROOT, '.env'))) {
    hint('нет файла .env — Spring упадёт с «JWT_SECRET is not set»', 'создать .env из .env.example');
  } else {
    const missing = [];
    if (!env.JWT_SECRET) missing.push('JWT_SECRET');
    // пароль БД: либо в .env, либо в окружении (application.yml читает из обоих)
    if (!env.POSTGRES_PASSWORD && !env.SPRING_DATASOURCE_PASSWORD && !process.env.POSTGRES_PASSWORD && !process.env.SPRING_DATASOURCE_PASSWORD) {
      missing.push('POSTGRES_PASSWORD (или SPRING_DATASOURCE_PASSWORD)');
    }
    if (missing.length) hint(`в .env нет: ${missing.join(', ')}`, 'дописать в .env (AGENTS.md «Грабли окружения»)');
    else console.log('· .env: ключевые переменные на месте');
  }

  // 4) БД: две независимые причины, которые раньше были слиты в один if/else:
  //    (а) порт, который ждёт Spring, не слушается; (б) docker как поставщик БД.
  //    Из-за слияния при пустом docker проверка порта из application.yml не выполнялась
  //    вовсе (в CI без контейнеров это давало ложно-зелёный doctor).
  const target = dbTarget(env);
  const ps = dockerPs();
  if (!target) {
    hint('URL БД не найден ни в .env, ни в application.yml — какой порт ждёт Spring, неизвестно', 'дописать spring.datasource.url в application.yml или SPRING_DATASOURCE_URL в .env');
  } else {
    const portListening = await portOpen(target.port);
    const pgLike = (ps || []).filter((c) => /postgres|pg/i.test(`${c.name} ${c.ports}5432`));
    if (!portListening) {
      const offered = ps && ps.length
        ? (pgLike.length ? pgLike : ps).map((c) => `${c.name}: ${c.ports || 'нет портов'}`).join('; ')
        : '';
      hint(
        `Spring ждёт БД на ${target.host}:${target.port}, но этот порт НЕ слушается${offered ? `. Docker отдаёт: ${offered}` : ''}`,
        `выровнять порты: либо spring.datasource.url в application.yml на фактический порт контейнера, либо пересоздать контейнер с -p ${target.port}:5432`,
      );
    } else if (!ps) {
      console.log(`· БД ${target.host}:${target.port} слушается (docker недоступен — чей это порт, не проверить)`);
    } else {
      // слушает — но кто? Не путать: "0.0.0.0:55433->5432/tcp" означает ВНУТРЕННИЙ 5432 контейнера,
      // наружу он отдан на 55433. Поэтому ищем контейнер по хосту-порту слева от "->".
      const external = ps.find((c) => new RegExp(`:${target.port}->`).test(c.ports));
      if (external) {
        console.log(`· БД ${target.host}:${target.port} слушается контейнером ${external.name}`);
      } else {
        hint(
          `порт ${target.port} слушается, но не контейнером (docker отдаёт: ${pgLike.map((c) => `${c.name}→${c.ports || 'нет'}`).join('; ')}). Возможно, это нативная PostgreSQL — убедись, что там есть база ${target.db}`,
          `это нормально, если на 5432 стоит локальная БД. Проверить: подключись к ${target.db} или запусти flight-тест бэкенда`,
        );
      }
      // база не та — самая неочевидная причина «умирает молча»
      if (external && /\bcreated\b/i.test(external.state)) {
        hint(`контейнер ${external.name} не запущен (состояние: ${external.state})`, `docker start ${external.name}`);
      }
    }
  }
  if (ps === null) {
    hint('docker не отвечает — БД из docker compose не поднять', 'запустить Docker Desktop');
  } else if (!ps.length) {
    hint('контейнеров docker нет — PostgreSQL не запущен', 'docker compose up -d db');
  }

  // 5) лог: пустой лог — это не «нет ошибки», а «ошибка не попала в лог»
  if (!fs.existsSync(LOG)) {
    hint('лог tmp/backend.log ещё не создавался — бэкенд не запускали через этот скрипт', 'node scripts/backend.mjs up');
  } else {
    const size = fs.statSync(LOG).size;
    if (size === 0) {
      // Если бэкенд уже отвечает, пустой лог не дефект: сервер поднят иначе (вручную из терминала).
      if (alive) {
        console.log('· лог tmp/backend.log пуст, но бэкенд отвечает — значит поднят не через этот скрипт');
      } else {
        hint(
          'лог tmp/backend.log ПУСТ (0 байт) — процесс не дошёл до вывода. Часто: mvn не стартовал, нет .env, или процесс убит сразу после старта',
          'запустить руками из backend/: cmd.exe /c "mvn -o spring-boot:run" и посмотреть вывод',
        );
      }
    } else {
      const text = fs.readFileSync(LOG, 'utf8');
      const m = text.match(/(ERROR|Caused by|APPLICATION FAILED TO START|IllegalStateException|Connection refused|password authentication failed)[^\n]*/i);
      if (m) hint(`в логе ошибка: ${m[0].slice(0, 160)}`, 'см. tmp/backend.log целиком: tail -50 tmp/backend.log');
      else console.log(`· лог: ${size} байт, явной ERROR-строки не нашлось`);
    }
  }

  // 6) java/mvn жив?
  try {
    const procs = execSync('tasklist', { encoding: 'utf8' });
    if (!/java\.exe/i.test(procs)) console.log('· процессов java нет — бэкенд точно не запущен');
  } catch {
    /* не Windows — не критично */
  }

  // 7) главная причина молчаливых смертей: пароль БД не совпадает с тем, что в сервере.
  // Spring падает на flywayInitializer с «password authentication failed for user», а при -q
  // это единственное сообщение тонет. Проверяем сами, по протоколу PostgreSQL: если
  // сервер отвечает «authentication failed» — это и есть причина. Работает и для нативной
  // PostgreSQL (без docker), чего контейнерная проверка не умеет.
  if (target) {
    const user = env.SPRING_DATASOURCE_USERNAME || 'provision';
    const pass = env.POSTGRES_PASSWORD || env.SPRING_DATASOURCE_PASSWORD;
    if (pass) {
      const verdict = await pgAuthCheck(target.host, target.port, user, pass, target.db);
      if (verdict === 'bad-password') {
        hint(
          `пароль БД не совпадает: сервер ${target.host}:${target.port} отклоняет вход под «${user}» в базу ${target.db}. Отсюда «jwtProperties / flywayInitializer» и видимость пустого лога при -q`,
          `выровнять пароль: либо в .env поставить настоящий пароль сервера, либо задать его на сервере (ALTER USER ${user} WITH PASSWORD '…')`,
        );
      } else if (verdict === 'ok') {
        console.log(`· вход в БД ${target.db} под ${user} по паролю из .env — ок`);
      } else if (verdict === 'no-db') {
        hint(`сервер отвечает, но базы «${target.db}» нет`, `создать базу: CREATE DATABASE ${target.db}`);
      } else if (verdict === 'no-role') {
        hint(
          `роли «${user}» нет на сервере ${target.host}:${target.port} — это НЕ неверный пароль, а «сюда попал не тот сервер» (частая причина: на 5432 висит системная/чужая PostgreSQL, а контейнер проекта не запущен)`,
          `поднять БД проекта: docker start provision-postgres (нужен свободный порт ${target.port}); после — node scripts/backend.mjs doctor`,
        );
      }
    }
  }

  // 8) демо-вход: совать агенту «admin@provision.app/password123» без проверки — источник
  // советов вида #36 («креды из e2e не работают на сиде»). Проверяем ЖИВЫМ запросом и
  // печатаем рабочую пару только если она правда работает.
  if (alive) {
    const env = readEnvFile();
    const adminPass = env.ADMIN_PASSWORD || env.DEMO_USER_PASSWORD;
    if (!adminPass) {
      console.log('· демо-вход: ADMIN_PASSWORD не задан — пароль демо-учётки неизвестен (проверка входа пропущена)');
    } else {
      try {
        const r = await fetch(API + '/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'admin@provision.app', password: adminPass }),
          signal: AbortSignal.timeout(4000),
        });
        if (r.ok) {
          console.log('· демо-вход: admin@provision.app / ADMIN_PASSWORD — работает (HTTP 200)');
        } else {
          hint(
            `демо-вход не работает: admin@provision.app с ADMIN_PASSWORD из .env → HTTP ${r.status}`,
            'проверь ADMIN_PASSWORD в .env или пересоздай сид; e2e использует переменную, а не хардкод',
          );
        }
      } catch {
        console.log('· демо-вход: не удалось проверить (запрос логина не прошёл)');
      }
    }
  }

  if (!findings.length) {
    console.log('\nявных причин не найдено: попробуй node scripts/backend.mjs up и смотри tmp/backend.log');
  } else {
    console.log(`\nНАЙДЕНО причин: ${findings.length}`);
    findings.forEach((f, i) => {
      console.log(`  ${i + 1}. ${f.text}`);
      if (f.fix) console.log(`     починить: ${f.fix}`);
    });
  }
  return findings.length ? 1 : 0;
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

/**
 * Хвост лога стенда: агент при ожидании читает ЕГО, а не ждёт вслепую.
 * Путь печатается всегда - при пустом/отсутствующем файле это единственная зацепка.
 */
function logs() {
  const tailN = Math.max(1, Number(argOf('tail', '50')) || 50);
  console.log(`лог: ${LOG}`);
  if (!fs.existsSync(LOG)) {
    console.log('файла нет - стенд не запускали через этот скрипт (или у процесса другой BACKEND_LOG)');
    console.log('поднять: node scripts/backend.mjs up');
    return;
  }
  const text = fs.readFileSync(LOG, 'utf8');
  const all = text.split(/\r?\n/);
  if (all.length && all[all.length - 1] === '') all.pop();
  console.log(`(${fs.statSync(LOG).size} байт, хвост ${tailN} строк)`);
  console.log(all.length ? all.slice(-tailN).join('\n') : '(лог пуст)');
  if (!text.trim()) console.log('файл пуст: процесс мог писать в другой BACKEND_LOG или ещё не дошёл до вывода');
}

if (cmd === 'status') await status();
else if (cmd === 'up') await up();
else if (cmd === 'down') down();
else if (cmd === 'logs') logs();
else if (cmd === 'wait') await wait();
else if (cmd === 'doctor') process.exitCode = await doctor();
else if (cmd === 'ensure') process.exitCode = await ensure();
else console.log('использование: node scripts/backend.mjs status|up|down|logs|wait|doctor|ensure');
