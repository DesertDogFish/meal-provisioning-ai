/**
 * k2089: замок стенда - один бэкенд на E2E/гейты, чтобы два кодера не гоняли его одновременно.
 *
 * Простой lock-файл, а не сервис: acquire пишет tmp/stand.lock, release удаляет.
 * Живой чужой замок ждём до таймаута и падаем с понятным текстом; замок старше TTL
 * считается протухшим (упавший агент не держит стенд вечно).
 *
 *   node scripts/stand-lock.mjs acquire --owner coder-1 [--reason e2e] [--timeout 60]
 *   node scripts/stand-lock.mjs acquire --agent coder-1   # --agent - алиас --owner
 *   node scripts/stand-lock.mjs release --owner coder-1
 *   node scripts/stand-lock.mjs status
 */
import fs from 'node:fs';
import path from 'node:path';

export const LOCK_FILE = 'tmp/stand.lock';
/** Замок старше 30 минут протухает: упавший кодер не блокирует стенд навсегда. */
export const LOCK_TTL_MS = 30 * 60_000;

/** Разбор файла замка: null/мусор -> null (замка нет, а не «занято»). */
export function parseLock(text) {
  if (text == null || !String(text).trim()) return null;
  try {
    const raw = JSON.parse(String(text));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  } catch {
    return null;
  }
}

/** Состояние: free | mine | held | stale (возраст в минутах). */
export function lockState(lock, { owner = '', now = Date.now(), ttlMs = LOCK_TTL_MS } = {}) {
  if (!lock) return { state: 'free', ageMin: 0 };
  const at = new Date(lock.at ?? 0).getTime();
  const known = Number.isFinite(at) && at > 0;
  const ageMin = known ? Math.round((now - at) / 60000) : Math.round(ttlMs / 60000);
  if (owner && String(lock.owner) === String(owner)) return { state: 'mine', ageMin };
  if (!known || now - at > ttlMs) return { state: 'stale', ageMin };
  return { state: 'held', ageMin };
}

/** Можно ли взять: свободно/моё/протухшее - да, живой чужой - нет. */
export function canAcquire(lock, opts = {}) {
  const st = lockState(lock, opts);
  return { ...st, ok: st.state !== 'held' };
}

/** Понятный текст занятого замка: кто, сколько, как освободить. */
export function lockMessage(lock, { ageMin = 0, waitedSec = 0 } = {}) {
  const owner = lock?.owner || 'неизвестно';
  const since = lock?.at ? new Date(lock.at).toISOString().slice(11, 16) : '?';
  return 'стенд занят: ' + owner + ' с ' + since + ' UTC (' + ageMin + ' мин), ждали ' + waitedSec + ' с. '
    + 'Освободит: node scripts/stand-lock.mjs release --owner ' + owner
    + ' (или перехват протухшего: --timeout 0); состояние: node scripts/stand-lock.mjs status';
}

const isMain = process.argv[1] && /stand-lock\.mjs$/.test(process.argv[1].replace(/\\/g, '/'));
if (isMain) {
  const argv = process.argv.slice(2);
  const arg = (n, d = '') => {
    const i = argv.indexOf('--' + n);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
  };
  const cmd = argv[0] || 'status';
  const owner = arg('owner', arg('agent', process.env.AGENT_NAME || ''));
  const timeoutSec = Number(arg('timeout', 60));
  const readLock = () => parseLock(fs.existsSync(LOCK_FILE) ? fs.readFileSync(LOCK_FILE, 'utf8') : null);
  const writeLock = (lock) => {
    fs.mkdirSync(path.dirname(LOCK_FILE), { recursive: true });
    fs.writeFileSync(LOCK_FILE, JSON.stringify(lock, null, 2) + '\n');
  };
  if (cmd === 'status') {
    const lock = readLock();
    const st = lockState(lock, { owner });
    console.log(st.state === 'free'
      ? 'стенд свободен (' + LOCK_FILE + ')'
      : 'стенд: ' + st.state + ' · держит ' + (lock?.owner || '?') + ' · ' + st.ageMin + ' мин · причина: ' + (lock?.reason || 'не указана'));
    process.exit(0);
  } else if (cmd === 'acquire') {
    if (!owner) {
      console.error('нужно --owner <агент> (или --agent) - node scripts/stand-lock.mjs acquire --owner coder-1');
      process.exit(2);
    }
    const started = Date.now();
    for (;;) {
      const lock = readLock();
      const st = canAcquire(lock, { owner });
      if (st.ok) {
        if (st.state === 'stale') console.error('перехват протухшего замка (' + (lock?.owner || '?') + ', ' + st.ageMin + ' мин)');
        writeLock({ owner, pid: process.pid, at: new Date().toISOString(), reason: arg('reason', '') });
        console.log('замок стенда взят: ' + owner + ' (' + LOCK_FILE + ')');
        process.exit(0);
      }
      const waited = Math.round((Date.now() - started) / 1000);
      if (waited >= timeoutSec) {
        console.error(lockMessage(lock, { ageMin: st.ageMin, waitedSec: waited }));
        process.exit(1);
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  } else if (cmd === 'release') {
    const lock = readLock();
    if (!lock) {
      console.log('замка нет');
      process.exit(0);
    }
    if (owner && String(lock.owner) !== String(owner)) {
      console.error('замок держит ' + lock.owner + ', а не ' + owner + ': снять может только владелец');
      process.exit(1);
    }
    try { fs.rmSync(LOCK_FILE); } catch { /* уже снят */ }
    console.log('замок снят (' + (lock.owner || '?') + ')');
    process.exit(0);
  } else {
    console.error('команды: acquire | release | status');
    process.exit(2);
  }
}
