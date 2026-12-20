/**
 * k5921: учёт временных каталогов тестов.
 *
 * Тесты создают фикстуры через mkdtemp/mkdtempSync в os.tmpdir(). Часть тестов
 * перезаписывает переменную dir (makeProject вызывается несколько раз), часть
 * вообще не имеет afterEach/afterAll — каталоги копились в %TEMP% (аудит 19.12:
 * 3870+ папок). Здесь один процессный учёт:
 *  - tempDir(prefix) создаёт каталог под project-local tmp/test-tmp/run-…;
 *  - installTempTracking() перехватывает fs.mkdtempSync / fs.mkdtemp /
 *    fs.promises.mkdtemp: даже старые тесты без правок попадают в tmp/test-tmp
 *    и в Set (перезапись переменной dir больше не теряет предыдущие каталоги);
 *  - cleanupAll() удаляет всё созданное (rmSync с ретраями для Windows);
 *  - на exit / SIGINT / SIGTERM / uncaughtExceptionMonitor учёт убирает за собой сам.
 * Каталоги вне os.tmpdir() (например, намеренно в tmp/ проекта) не переносятся,
 * но тоже регистрируются и удаляются.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// k5981: корень пакета (testlib/..), а не продуктового репозитория: временные каталоги тестов
// бандла живут в tmp пакета и в изолированной копии не выходят за её пределы.
const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE_DIR = process.env.DSH_TEST_TMP_DIR
  ? path.resolve(process.env.DSH_TEST_TMP_DIR)
  : path.join(PROJECT_ROOT, 'tmp', 'test-tmp');
const FALLBACK_BASE = path.join(os.tmpdir(), 'dsh-test-tmp');
const STATE = Symbol.for('dsh.orchestrator.testTemp.v1');
const RM_OPTIONS = { recursive: true, force: true, maxRetries: 5, retryDelay: 50 };

function state() {
  if (!globalThis[STATE]) {
    globalThis[STATE] = {
      dirs: new Set(),
      root: null,
      installed: false,
      patched: false,
      originals: {
        mkdtempSync: fs.mkdtempSync.bind(fs),
        mkdtemp: fs.mkdtemp.bind(fs),
        mkdtempPromise: fs.promises.mkdtemp.bind(fs.promises),
      },
    };
  }
  return globalThis[STATE];
}

/** Безопасный префикс имени каталога: mkdtemp принимает путь-префикс, нам нужна база. */
function safePrefix(prefix) {
  const raw = typeof prefix === 'string' ? prefix : String(prefix ?? '');
  const trimmed = raw.replace(/[\\/]+$/, '');
  const base = path.basename(trimmed || 'dsh-test-');
  const safe = base.replace(/[<>:"/\\|?*\p{Cc}]/gu, '_').replace(/^\.+$/, '').trim();
  return safe || 'dsh-test-';
}

/** Уникальный корень процесса под project-local tmp/test-tmp (фолбэк — os.tmpdir/dsh-test-tmp). */
function ensureRoot(st) {
  if (st.root) return st.root;
  const run = `${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  let lastError = null;
  for (const base of [BASE_DIR, FALLBACK_BASE]) {
    const root = path.join(base, 'run-' + run);
    try {
      fs.mkdirSync(root, { recursive: true });
      st.root = root;
      return root;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error('не удалось создать корень временных каталогов тестов');
}

function isInsideSystemTmp(prefix) {
  const raw = String(prefix ?? '');
  if (!raw) return false;
  const tmp = path.resolve(os.tmpdir());
  const resolved = path.resolve(raw);
  const norm = process.platform === 'win32' ? (value) => value.toLowerCase() : (value) => value;
  return norm(resolved) === norm(tmp) || norm(resolved).startsWith(norm(tmp) + path.sep);
}

function prefixFor(st, prefix, redirect) {
  if (redirect) return path.join(ensureRoot(st), safePrefix(prefix));
  const raw = typeof prefix === 'string' ? prefix : String(prefix ?? '');
  return raw || 'dsh-test-';
}

function removePath(dir) {
  try {
    fs.rmSync(dir, RM_OPTIONS);
    return true;
  } catch {
    try {
      return !fs.existsSync(dir);
    } catch {
      return false;
    }
  }
}

/** Создать подконтрольный временный каталог (project-local tmp/test-tmp/run-…). */
export function tempDir(prefix = 'dsh-test-') {
  const st = state();
  if (!st.installed) installTempTracking();
  const root = ensureRoot(st);
  const dir = st.originals.mkdtempSync(path.join(root, safePrefix(prefix)));
  st.dirs.add(dir);
  return dir;
}

/** Зарегистрировать уже созданный каталог (например, созданный библиотекой вне хелпера). */
export function registerTempDir(dir) {
  if (typeof dir === 'string' && dir.trim()) {
    const abs = path.resolve(dir);
    state().dirs.add(abs);
    return abs;
  }
  return dir;
}

/** Текущие незакрытые каталоги процесса (для тестов хелпера и диагностики). */
export function pendingTempDirs() {
  return [...state().dirs];
}

/** Корень текущего прогона (или null, пока ничего не создано). */
export function tempRoot() {
  return state().root;
}

/** Удалить все учтённые каталоги и корень процесса. Возвращает removed/remaining. */
export function cleanupAll() {
  const st = state();
  const removed = [];
  for (const dir of [...st.dirs]) {
    if (removePath(dir)) {
      st.dirs.delete(dir);
      removed.push(dir);
    }
  }
  if (st.root) {
    try {
      fs.rmSync(st.root, RM_OPTIONS);
      if (!fs.existsSync(st.root)) {
        st.root = null;
        for (const dir of [...st.dirs]) {
          if (!fs.existsSync(dir)) st.dirs.delete(dir);
        }
      }
    } catch {
      if (!fs.existsSync(st.root)) st.root = null;
    }
  }
  if (!st.root) {
    try { fs.rmdirSync(BASE_DIR); } catch { /* не пуст или уже нет */ }
    try { fs.rmdirSync(FALLBACK_BASE); } catch { /* не пуст или уже нет */ }
  }
  return { removed, remaining: [...st.dirs] };
}

function patchMkdtemp(st) {
  const require = createRequire(import.meta.url);
  fs.mkdtempSync = function mkdtempSync(prefix, options) {
    const redirect = isInsideSystemTmp(prefix);
    const dir = st.originals.mkdtempSync.call(fs, prefixFor(st, prefix, redirect), options);
    st.dirs.add(path.resolve(dir));
    return dir;
  };
  fs.mkdtemp = function mkdtemp(prefix, options, callback) {
    if (typeof options === 'function') {
      callback = options;
      options = undefined;
    }
    const redirect = isInsideSystemTmp(prefix);
    return st.originals.mkdtemp.call(fs, prefixFor(st, prefix, redirect), options, (error, dir) => {
      if (!error && dir) st.dirs.add(path.resolve(dir));
      callback(error, dir);
    });
  };
  fs.promises.mkdtemp = async function mkdtemp(prefix, options) {
    const redirect = isInsideSystemTmp(prefix);
    const dir = await st.originals.mkdtempPromise(prefixFor(st, prefix, redirect), options);
    st.dirs.add(path.resolve(dir));
    return dir;
  };
  try {
    require('node:module').syncBuiltinESMExports();
  } catch {
    /* syncBuiltinESMExports есть в Node >= 12; если недоступен — патч fs.* всё равно работает */
  }
}

/**
 * Фикстуры теперь лежат внутри worktree (tmp/test-tmp), а не в os.tmpdir().
 * Чтобы для них git не находил внешний репозиторий проекта (как и раньше за
 * пределами checkout), поднимаем потолок поиска git до tmp/ проекта: свой
 * .git внутри фикстуры находится до потолка, cwd=project или scripts/ видит
 * корневой репозиторий, а cwd=tmp/test-tmp/... — нет (проверено).
 */
function ensureGitCeiling() {
  try {
    const root = path.resolve(path.dirname(BASE_DIR));
    const sep = path.delimiter;
    const existing = String(process.env.GIT_CEILING_DIRECTORIES || '').split(sep).filter(Boolean);
    const norm = process.platform === 'win32' ? (value) => value.toLowerCase() : (value) => value;
    if (!existing.some((entry) => norm(path.resolve(entry)) === norm(root))) {
      process.env.GIT_CEILING_DIRECTORIES = [root, ...existing].join(sep);
    }
  } catch {
    /* переменная окружения недоступна — не критично */
  }
}

/** Включить учёт: перехват mkdtemp + уборка на exit/SIGINT/SIGTERM/uncaughtException. */
export function installTempTracking({ patch = true } = {}) {
  const st = state();
  if (!st.installed) {
    st.installed = true;
    ensureGitCeiling();
    process.on('exit', () => { cleanupAll(); });
    // monitor не перехватывает исключение и не мешает штатной обработке/выходу процесса.
    process.on('uncaughtExceptionMonitor', () => { cleanupAll(); });
    process.once('SIGINT', () => { cleanupAll(); process.exit(130); });
    process.once('SIGTERM', () => { cleanupAll(); process.exit(143); });
  }
  if (patch && !st.patched) {
    st.patched = true;
    patchMkdtemp(st);
  }
  return st;
}
