// k4675: песочница программ агента над store - node:vm без Node-возможностей.
// Программа исполняется как тело функции: результат - её return, наружу отдаётся только JSON.
// Что внутри: db (белый список репозиториев store) и буферизованный console. Нет require,
// process, fs, fetch, динамического import, таймеров и глобалей харнесса.
import vm from 'node:vm';

export const DEFAULT_TIMEOUT_MS = 5000;
export const DEFAULT_MEMORY_MB = 64;
export const DEFAULT_MAX_RESULT_BYTES = 256 * 1024;

/** Репозитории store, которые видит программа; transaction/close/file наружу не отдаются. */
export const SANDBOX_REPOSITORIES = Object.freeze(['columns', 'cards', 'events', 'agents', 'measurements', 'settings']);

const BRIDGE_KEY = '__dshSandboxBridge';
const BOOTSTRAP_TIMEOUT_MS = 1000;
const MAX_LOG_LINES = 1000;
const MAX_LOG_BYTES = 64 * 1024;

/**
 * Код, который выполняется в контексте до программы: строит db и console из моста.
 * Все функции, которые увидит программа, создаются здесь, в песочнице: host-функцию
 * нельзя отдавать наружу - через её constructor достаётся host-реalm и process.
 */
const BOOTSTRAP_SOURCE = `(() => {
  const bridge = globalThis.__dshSandboxBridge;
  const parse = JSON.parse;
  const stringify = JSON.stringify;
  const manifest = parse(bridge.manifest());
  const format = (value) => {
    if (typeof value === 'string') return value;
    try {
      const json = stringify(value);
      return json === undefined ? String(value) : json;
    } catch {
      return String(value);
    }
  };
  const call = (method, args) => {
    let argsJson;
    try {
      argsJson = stringify(args);
    } catch {
      throw new TypeError('db.' + method + ': аргументы не сериализуются в JSON');
    }
    const response = parse(bridge.call(method, argsJson));
    if (!response.ok) {
      const error = new Error(String(response.error.message));
      error.name = String(response.error.name);
      throw error;
    }
    return response.value;
  };
  const db = {};
  for (const repo of Object.keys(manifest)) {
    const target = {};
    for (const name of manifest[repo]) target[name] = (...args) => call(repo + '.' + name, args);
    db[repo] = target;
  }
  const write = (...args) => bridge.log(args.map(format).join(' '));
  globalThis.db = db;
  globalThis.console = { log: write, info: write, warn: write, error: write, debug: write };
  delete globalThis.__dshSandboxBridge;
})();`;

/**
 * Обёртка программы: внутри песочницы же ловит ошибку и сериализует результат.
 * Через границу идёт только строка JSON: host не трогает объекты песочницы, поэтому
 * подменённые геттеры/toJSON/prepareStackTrace не получают в стеке host-функций.
 */
const programSource = (code) => `(() => {
  const stringify = JSON.stringify;
  const quote = (text) => stringify(String(text));
  const describe = (error) => {
    try {
      const name = error && typeof error.name === 'string' ? error.name : 'Error';
      const message = error && typeof error.message === 'string' ? error.message : String(error);
      return '{"ok":false,"error":{"name":' + quote(name) + ',"message":' + quote(message) + '}}';
    } catch {
      return '{"ok":false,"error":{"name":"Error","message":"ошибка без описания"}}';
    }
  };
  try {
    const value = (function () {
${code}
    })();
    if (value !== null && typeof value === 'object') {
      const then = value.then;
      if (typeof then === 'function') return describe(new TypeError('программа вернула promise - асинхронный код не поддерживается, нужен JSON-результат'));
    }
    const json = stringify(value);
    if (json === undefined) return describe(new TypeError('программа не вернула JSON-значение - нужен return сериализуемого результата'));
    return '{"ok":true,"json":' + stringify(json) + '}';
  } catch (error) {
    return describe(error);
  }
})()`;

const clip = (text, limit) => (text.length > limit ? text.slice(0, limit) + '…' : text);

/**
 * Имя и текст брошенного значения. Ошибка может прийти из песочницы: её name/message -
 * тоже код песочницы, поэтому описание не имеет права сорвать контракт «всегда envelope».
 */
function thrownInfo(error) {
  try {
    const name = error && typeof error.name === 'string' ? error.name : 'Error';
    const message = error && typeof error.message === 'string' ? error.message : String(error);
    return { name: clip(String(name), 100), message: clip(String(message), 2000) };
  } catch {
    return { name: 'Error', message: 'ошибка без описания: её name/message тоже бросили исключение' };
  }
}

function errorEnvelope(name, message) {
  return JSON.stringify({ ok: false, error: { name: String(name || 'Error'), message: String(message || '') } });
}

function errorEnvelopeFrom(error) {
  const info = thrownInfo(error);
  return errorEnvelope(info.name, info.message);
}

/** Мост host → песочница: принимает только JSON-строки, отдаёт только JSON-строки. */
function createBridge({ store, logs }) {
  const manifest = {};
  for (const name of SANDBOX_REPOSITORIES) {
    const repo = store[name];
    const methods = repo && typeof repo === 'object'
      ? Object.keys(repo).filter((key) => typeof repo[key] === 'function')
      : [];
    if (methods.length) manifest[name] = methods;
  }
  return {
    manifest: () => JSON.stringify(manifest),
    call(method, argsJson) {
      try {
        const dot = String(method).indexOf('.');
        const repoName = String(method).slice(0, dot);
        const fnName = String(method).slice(dot + 1);
        const repo = store[repoName];
        const fn = repo && repo[fnName];
        if (!manifest[repoName] || !manifest[repoName].includes(fnName) || typeof fn !== 'function') {
          return errorEnvelope('TypeError', 'db.' + method + ' не существует');
        }
        const args = JSON.parse(String(argsJson));
        if (!Array.isArray(args)) return errorEnvelope('TypeError', 'db.' + method + ': аргументы должны быть массивом');
        const value = fn.apply(repo, args);
        const json = value === undefined ? 'null' : JSON.stringify(value);
        if (json === undefined) return errorEnvelope('TypeError', 'db.' + method + ': результат не сериализуется в JSON');
        return '{"ok":true,"value":' + json + '}';
      } catch (error) {
        return errorEnvelopeFrom(error);
      }
    },
    log(text) {
      logs.push(text);
    },
  };
}

/** Буфер логов с потолком: болтливая программа не должна съесть память хоста. */
function createLogBuffer() {
  const lines = [];
  let bytes = 0;
  let truncated = false;
  return {
    lines,
    push(text) {
      if (truncated) return;
      const line = String(text);
      const size = Buffer.byteLength(line, 'utf8');
      if (lines.length >= MAX_LOG_LINES || bytes + size > MAX_LOG_BYTES) {
        truncated = true;
        lines.push('… логи обрезаны');
        return;
      }
      bytes += size;
      lines.push(line);
    },
  };
}

/**
 * node:vm не отгораживает очередь микрозадач от процесса: необработанный reject из
 * программы роняет хост (Node по умолчанию бросает UnhandledPromiseRejection), а поймать
 * его после синхронного прогона уже нечем. Подписка на время прогона гасит reject'ы
 * промисов из песочницы (они не экземпляры хостового Promise), хостовые оставляет как были.
 */
let shieldRuns = 0;
let shieldInstalled = false;
const shieldRejection = (reason, promise) => {
  if (promise instanceof Promise) throw reason;
};

function runWithRejectionShield(fn) {
  if (!shieldInstalled) {
    shieldInstalled = true;
    process.on('unhandledRejection', shieldRejection);
  }
  shieldRuns += 1;
  try {
    return fn();
  } finally {
    shieldRuns -= 1;
    // Снять подписку можно только после того, как Node обработал reject'ы этого тика
    // (они идут раньше immediates); пока идут другие прогоны - оставить.
    setImmediate(() => {
      if (shieldRuns > 0 || !shieldInstalled) return;
      shieldInstalled = false;
      process.removeListener('unhandledRejection', shieldRejection);
    });
  }
}

const requirePositive = (value, name) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new TypeError('sandbox.' + name + ': положительное число обязательно');
  return number;
};

const failure = (logs, error) => ({ ok: false, value: null, logs: logs.lines, error });

function describeRunError(error, timeoutMs) {
  try {
    if (error && error.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') {
      return 'TimeoutError: время выполнения истекло (' + timeoutMs + ' мс)';
    }
  } catch {
    // подменённый код ошибки не должен мешать описанию
  }
  const info = thrownInfo(error);
  return info.name + ': ' + info.message;
}

/** Разобрать строку-конверт из песочницы; всё, что не по форме, - отказ, а не исключение. */
function parseOutcome(raw, logs, maxResultBytes) {
  if (typeof raw !== 'string') return failure(logs, 'TypeError: программа вернула не JSON-строку');
  let outcome;
  try {
    outcome = JSON.parse(raw);
  } catch {
    return failure(logs, 'TypeError: программа вернула повреждённый JSON');
  }
  if (!outcome || outcome.ok !== true) {
    const error = outcome && outcome.error && typeof outcome.error === 'object' ? outcome.error : {};
    const name = typeof error.name === 'string' && error.name ? error.name : 'Error';
    const message = typeof error.message === 'string' ? error.message : '';
    return failure(logs, clip(name, 100) + ': ' + clip(message, 2000));
  }
  if (typeof outcome.json !== 'string') return failure(logs, 'TypeError: в конверте нет JSON-результата');
  const bytes = Buffer.byteLength(outcome.json, 'utf8');
  if (bytes > maxResultBytes) return failure(logs, 'RangeError: результат ' + bytes + ' байт больше лимита ' + maxResultBytes);
  try {
    return { ok: true, value: JSON.parse(outcome.json), logs: logs.lines, error: null };
  } catch {
    return failure(logs, 'TypeError: результат не разбирается как JSON');
  }
}

/**
 * Выполнить программу агента над store.
 *
 * Контракт: code - тело функции, значение - её return. В песочнице только db
 * (SANDBOX_REPOSITORIES) и console в буфер. Лимиты: timeoutMs на весь синхронный прогон
 * (вместе с микрозадачами), memoryMb - лучшая из возможных проверок (node:vm не умеет
 * жёсткий лимит памяти контекста: превышение видно по heap после прогона, а не обрывает его),
 * maxResultBytes - размер JSON-результата. Возврат всегда JSON: { ok, value, logs, error };
 * error - строка «Имя: текст» или null.
 */
export function runProgram(code, { store, timeoutMs = DEFAULT_TIMEOUT_MS, memoryMb = DEFAULT_MEMORY_MB, maxResultBytes = DEFAULT_MAX_RESULT_BYTES } = {}) {
  if (typeof code !== 'string' || !code.trim()) throw new TypeError('sandbox.code: непустая строка обязательна');
  if (!store || typeof store !== 'object') throw new TypeError('sandbox.store: хранилище обязательно');
  const timeout = Math.max(1, Math.trunc(requirePositive(timeoutMs, 'timeoutMs')));
  const memory = requirePositive(memoryMb, 'memoryMb');
  const maxResult = requirePositive(maxResultBytes, 'maxResultBytes');

  const logs = createLogBuffer();
  const bridge = createBridge({ store, logs });
  // null-прототип: у контекста не должно быть host Object.prototype - иначе
  // globalThis.constructor.constructor('return process')() достаёт хост (проверено).
  const context = vm.createContext(Object.create(null), { name: 'dsh-sandbox', microtaskMode: 'afterEvaluate' });
  context[BRIDGE_KEY] = bridge;
  try {
    vm.runInContext(BOOTSTRAP_SOURCE, context, { timeout: BOOTSTRAP_TIMEOUT_MS });
  } finally {
    delete context[BRIDGE_KEY];
  }

  const heapBefore = process.memoryUsage().heapUsed;
  let raw;
  try {
    raw = runWithRejectionShield(() => vm.runInContext(programSource(code), context, {
      filename: 'sandbox-program.js',
      timeout,
      displayErrors: true,
      // import: модули не подключаются; вечно ожидающий promise вместо reject - иначе
      // необработанный reject из importPromise роняет хост (проверено).
      importModuleDynamically: () => new Promise(() => {}),
    }));
  } catch (error) {
    return failure(logs, describeRunError(error, timeout));
  }

  const heapSpent = process.memoryUsage().heapUsed - heapBefore;
  if (heapSpent > memory * 1024 * 1024) {
    return failure(logs, 'RangeError: похоже, превышен лимит памяти ' + memory + ' МБ (прирост heap ~'
      + Math.round(heapSpent / 1024 / 1024) + ' МБ; node:vm не даёт жёсткого лимита, проверка по факту)');
  }
  return parseOutcome(raw, logs, maxResult);
}
