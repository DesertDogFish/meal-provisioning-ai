// Единственный безопасный писатель доски .dsh-kanban.json.
//
// Почему он нужен: доска «ломается» не мистически. Её писали из нескольких мест по-разному:
//   - scripts/kanban.mjs  — с блокировкой и атомарной записью (tmp + rename);
//   - scripts/spawn-guard.mjs — ПРЯМЫМ projectFs.writeFileSync, без блокировки, без проверки и без копии.
// Если два процесса пишут одновременно (панель + скрипт), или процесс умирает посреди записи,
// файл обрезается и его приходится восстанавливать ребутом харнесса.
//
// Правила этого модуля:
//   1. одна блокировка на файл: каталог в общем git-каталоге (для linked worktree), иначе
//      <файл>.cli-lock рядом с доской; TTL — на случай падения процесса;
//   2. НИКОГДА не писать невалидную доску (сначала проверка схемы);
//   3. одна транзакция: доска, .bak (прошлая версия), .last-good (последняя согласованная
//      версия) и журнал транзакции (номер/хэш/карточки; в общем git-каталоге) меняются под одной блокировкой;
//   4. атомарная замена через tmp + rename с повтором на EIO/EBUSY/EPERM (Windows);
//   5. доска в linked worktree читается из главного checkout (общий git-каталог), а не из
//      устаревшей копии ветки;
//   6. detectLoss сравнивает с последней согласованной транзакцией, а не со старым снимком.
//
// Что сериализует, а что нет:
//   - все скрипты (kanban.mjs, spawn-guard.mjs, archive-done.mjs) пишут ТОЛЬКО через withBoard:
//     read-modify-write целиком под общей блокировкой (dsh-kanban.lock в общем git-каталоге),
//     атомарная подмена доски и снимков + монотонная revision + журнал транзакции;
//   - панель DSH (kanban_*) пишет файл своей копией из памяти и lock НЕ берёт. Скрипт против
//     скрипта сериализован lock-ом; скрипт против панели — только обнаружение: атомарный rename
//     не оставляет полузаписи, устаревшую копию панели ловит revision < txn.revision или
//     panelWriteVerdict, а запись панели без revision (revFile === 0) не считается откатом —
//     состояние сверяется по contentHash (содержимое без поля revision).
//   - Остаточная гонка (панель перезаписала файл между чтением и записью скрипта) закроется
//     только на стороне плагина: перед записью он должен вызывать withBoard/panelWriteVerdict
//     или брать тот же dsh-kanban.lock в общем git-каталоге и поднимать revision. Внешний
//     плагин в этом репозитории не правится — контракт зафиксирован в задаче k3602.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { mainCheckoutRoot } from '../../session-files.mjs';
import { projectExecFileSync, projectFs, projectRoot } from '../context.mjs';

const LOCK_TTL_MS = 10_000;
const LOCK_WAIT_TRIES = 40;
const WRITE_RETRIES = 8;
const OPS_LIMIT = 100;
const BAK = '.bak';
const LAST_GOOD = '.last-good';
const TXN_LEGACY = '.txn.json';
const TXN_COMMON = 'dsh-kanban.txn.json';
const REVISION = 'revision';
// Ошибки, которыми Windows сообщает «файл занят другим процессом»; лечатся повтором.
const TRANSIENT_CODES = new Set(['EBUSY', 'EAGAIN', 'EACCES', 'EPERM', 'EMFILE', 'ENFILE', 'EIO']);

/**
 * Семантические id колонок доски (§6.2 store) - единый словарь доски, CLI и миграции.
 * Смысл колонки задаёт только он: порядок, заголовок и фактический id панели (c1, c4, c5287…)
 * на смысл не влияют.
 */
export const SEMANTIC_COLUMN_IDS = Object.freeze([
  'triage', 'todo', 'in_progress', 'review', 'testing', 'pre_release', 'done', 'archive',
]);

/**
 * Фактические id колонок доски -> семантический id. Archive (c5287) здесь обязана быть:
 * без неё её карточки уезжали в triage (k5763). Новый id без строки здесь - предупреждение
 * CLI/guard, а не догадка по заголовку.
 */
export const COLUMN_SEMANTIC_IDS = Object.freeze({
  c3467: 'triage', c1: 'todo', c2: 'in_progress', c3: 'review', c4: 'done', c5287: 'archive',
});

/** Семантический id колонки доски; null - id не описан словарём (карточки такой колонки не переносятся). */
export function semanticColumnId(columnId) {
  return COLUMN_SEMANTIC_IDS[columnId] ?? null;
}

/** Сентинел «мутация ничего не изменила»: withBoard не пишет и не поднимает ревизию. */
export const NO_CHANGE = Symbol.for('dsh.board.noChange');
export const unchanged = (value) => ({ [NO_CHANGE]: true, value });

/**
 * k4576: панель доски - единственный писатель. CLI предупреждает в stderr, что при живой
 * панели запись по файлу будет откачена её копией из памяти до перезагрузки.
 */
export const PANEL_WRITER_WARNING =
  'ПРЕДУПРЕЖДЕНИЕ: панель доски - единственный писатель (skills/kanban-workflow.md, правило 7). ' +
  'Если панель открыта, после этой CLI-записи перезагрузи её: иначе она откатит изменения своей копией из памяти.';

/**
 * k4586: единственная точка вывода предупреждения. Пишем в stderr: stdout CLI доски -
 * машинный контракт (JSON), и предупреждение не должно его ломать.
 */
export function warnPanelWriter(out = process.stderr) {
  out.write(PANEL_WRITER_WARNING + '\n');
}

const sleepSync = (ms) => {
  const until = Date.now() + ms;
  while (Date.now() < until) continue;
};

const isTransient = (err) => Boolean(err && TRANSIENT_CODES.has(err.code));

/** Повтор файловой операции на транзиентных ошибках Windows; прочие ошибки — сразу наверх. */
function retrySync(fn) {
  let lastErr;
  for (let attempt = 0; attempt < WRITE_RETRIES; attempt++) {
    try {
      return fn();
    } catch (err) {
      lastErr = err;
      if (!isTransient(err) || attempt === WRITE_RETRIES - 1) break;
      sleepSync(30 + attempt * 25);
    }
  }
  throw lastErr;
}

const gitText = (args, cwd) => {
  try {
    return projectExecFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 }).trim();
  } catch {
    return null;
  }
};

const gitCommonDir = (dir) => {
  const common = gitText(['rev-parse', '--git-common-dir'], dir);
  return common ? path.resolve(dir, common) : null;
};

export const boardPath = (file) => {
  if (file) return path.resolve(file);
  if (process.env.KANBAN_BOARD_FILE) return path.resolve(process.env.KANBAN_BOARD_FILE);
  return path.join(mainCheckoutRoot(projectRoot()), '.dsh-kanban.json');
};

const txnPathForBoard = (p) => {
  const common = gitCommonDir(path.dirname(p));
  return common ? path.join(common, TXN_COMMON) : p + TXN_LEGACY;
};

/** Путь журнала последней согласованной транзакции: в общем git-каталоге, иначе рядом с доской. */
export function boardTransactionPath(file) {
  return txnPathForBoard(boardPath(file));
}

/** Путь блокировки: в общем git-каталоге (один замок на все worktree), иначе рядом с доской. */
export function boardLockPath(file) {
  const p = boardPath(file);
  const common = gitCommonDir(path.dirname(p));
  return common ? path.join(common, 'dsh-kanban.lock') : p + '.cli-lock';
}

/**
 * Схема доски. Возвращает список проблем (пусто = доска годная).
 * Проверяем ровно то, на чём падала панель: cards, уникальные id, объявленные колонки и метки.
 */
export function validate(board) {
  const problems = [];
  if (!board || typeof board !== 'object') return ['доска не объект'];
  if (!Array.isArray(board.cards)) return ['нет массива cards'];
  const ids = new Set();
  board.cards.forEach((c, i) => {
    if (!c || typeof c !== 'object') return problems.push(`карточка #${i}: не объект`);
    if (!c.id) problems.push(`карточка #${i}: нет id`);
    else if (ids.has(c.id)) problems.push(`дубль id ${c.id}`);
    else ids.add(c.id);
    if (!c.columnId) problems.push(`${c.id || '#' + i}: нет columnId`);
    if (c.comments !== undefined && !Array.isArray(c.comments)) problems.push(`${c.id}: comments не массив`);
  });
  const cols = new Set((board.columns || []).map((c) => c && c.id).filter(Boolean));
  if (cols.size) for (const c of board.cards) if (c.columnId && !cols.has(c.columnId)) problems.push(`${c.id}: колонка ${c.columnId} не объявлена`);
  const labels = new Set((board.labels || []).map((l) => l && l.name).filter(Boolean));
  for (const c of board.cards) if (c.label && !labels.has(c.label)) problems.push(`${c.id}: метка ${c.label} не объявлена`);
  return problems;
}

export function readBoard(file) {
  const p = boardPath(file);
  return JSON.parse(retrySync(() => projectFs.readFileSync(p, 'utf8')));
}

/** Ревизия доски: монотонный номер записи. У старых досок поля нет - считаем 0. */
export function revisionOf(board) {
  const n = board && board[REVISION];
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

/** Колонка Done: явная настройка доски или c4 (то же умолчание, что у guard и archive-done). */
const doneColumnId = (board) => (board && board.completedColumnId) || 'c4';

/**
 * Вердикт записи из панели (k2429): панель держит доску в памяти, поэтому её запись
 * принимается, только если ревизия панели совпадает с ревизией файла. Иначе «перезагрузи панель»:
 * запись устаревшей копии затрёт свежие правки (цепочка «закрыл в файле → панель откатила»).
 */
export function panelWriteVerdict(incoming, { file } = {}) {
  const cur = readBoardSafe(file);
  if (!cur.board) return { ok: false, reason: 'доска на диске не читается: ' + cur.problems.slice(0, 3).join('; ') };
  const panel = revisionOf(incoming);
  const disk = revisionOf(cur.board);
  if (panel !== disk) {
    return {
      ok: false,
      revision: { panel, file: disk },
      reason: `перезагрузи панель: ревизия панели ${panel}, файла ${disk} - панель держит устаревшую копию доски`,
    };
  }
  return { ok: true, revision: disk };
}

/** Валидная доска или null (с причиной). Никогда не бросает на битом файле. */
export function readBoardSafe(file) {
  const p = boardPath(file);
  try {
    const board = JSON.parse(retrySync(() => projectFs.readFileSync(p, 'utf8')));
    const problems = validate(board);
    return problems.length ? { board: null, problems, path: p } : { board, problems: [], path: p };
  } catch (e) {
    return { board: null, problems: [e.message], path: p };
  }
}

const lockPathForBoard = (p) => {
  const common = gitCommonDir(path.dirname(p));
  return common ? path.join(common, 'dsh-kanban.lock') : p + '.cli-lock';
};

function acquire(p) {
  const lockDir = lockPathForBoard(p);
  for (let attempt = 0; attempt < LOCK_WAIT_TRIES; attempt++) {
    try {
      projectFs.mkdirSync(lockDir);
      return lockDir;
    } catch (err) {
      if (err.code !== 'EEXIST') throw new Error('не удалось взять блокировку доски: ' + err.message, { cause: err });
      try {
        if (Date.now() - projectFs.statSync(lockDir).mtimeMs > LOCK_TTL_MS) {
          projectFs.rmSync(lockDir, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue;
      }
      sleepSync(20 + attempt * 10);
    }
  }
  throw new Error('доска занята другим процессом дольше ожидаемого: ' + lockDir);
}

function release(lockDir) {
  try {
    projectFs.rmSync(lockDir, { recursive: true, force: true });
  } catch {
    return;
  }
}

/**
 * Канонический формат доски на диске (k2620): минифицированный JSON одной строкой, без
 * завершающего перевода строки - ровно так пишет панель DSH, доминирующий писатель. Любой
 * другой формат даёт гигантские диффы «+1 / −24 961» при чередовании писателей.
 * Формат живёт здесь, у единственного безопасного писателя; другие писатели (kanban.mjs)
 * обязаны брать его отсюда, а не собирать JSON сами.
 */
export function serializeBoard(board) {
  return JSON.stringify(board);
}

const hashPayload = (text) => crypto.createHash('sha256').update(text).digest('hex');

/** Хэш содержимого доски без поля revision: панель может писать доску без него. */
export function boardContentHash(board) {
  const withoutRevision = { ...board };
  delete withoutRevision[REVISION];
  return hashPayload(serializeBoard(withoutRevision));
}

let tmpCounter = 0;

function writeTemp(target, payload) {
  const tmp = `${target}.${process.pid}.${Date.now()}.${++tmpCounter}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  retrySync(() => projectFs.writeFileSync(tmp, payload, 'utf8'));
  return tmp;
}

const renameRetry = (tmp, target) => retrySync(() => projectFs.renameSync(tmp, target));

const readIfExists = (p) => {
  try {
    return retrySync(() => projectFs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
};

function restoreRaw(target, raw) {
  try {
    if (raw == null) {
      if (projectFs.existsSync(target)) projectFs.rmSync(target, { force: true });
      return;
    }
    const tmp = writeTemp(target, raw);
    retrySync(() => projectFs.renameSync(tmp, target));
  } catch {
    return;
  }
}

/** Последняя согласованная транзакция доски (рядом с доской): номер, хэш, карточки, ops для повторов. */
export function readTransaction(file) {
  const raw = readIfExists(txnPathForBoard(boardPath(file)));
  if (raw == null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * k4586: последняя запись доски была из CLI. Признак - содержимое доски совпадает с
 * последней транзакцией withBoard: панель, записавшая после CLI, меняет содержимое
 * (и ревизию) своей копией, и подсказка «перезагрузи панель» снимается сама.
 * null - транзакции нет или доска с тех пор изменилась.
 */
export function lastWriteWasCli(file) {
  const p = boardPath(file);
  const cur = readBoardSafe(p);
  if (!cur.board) return null;
  const txn = readTransaction(p);
  if (!txn || !Number.isInteger(txn.revision) || txn.revision <= 0) return null;
  const same = hashPayload(serializeBoard(cur.board)) === txn.hash
    || (typeof txn.contentHash === 'string' && txn.contentHash === boardContentHash(cur.board));
  return same ? { revision: txn.revision, at: txn.at ?? null, pid: txn.pid ?? null } : null;
}

/**
 * Единственный путь изменения доски.
 *   mutator(board) -> результат мутации (может вернуть undefined или unchanged(value))
 *   opts.opKey — ключ идемпотентности: повтор с тем же ключом вернёт сохранённый результат
 *                и не изменит доску (нет дублей и откатов чужих изменений).
 * Возвращает результат mutator. Если после мутации доска невалидна — НЕ пишет и бросает.
 */
export function withBoard(mutator, { file, opKey = '' } = {}) {
  const p = boardPath(file);
  if (!projectFs.existsSync(p)) throw new Error('файл доски не найден: ' + p);
  const lockDir = acquire(p);
  const temps = [];
  try {
    const previousRaw = retrySync(() => projectFs.readFileSync(p, 'utf8'));
    const before = JSON.parse(previousRaw);
    const prevTxn = readTransaction(p);
    const txnPath = txnPathForBoard(p);
    const key = opKey ? String(opKey) : '';
    if (key && prevTxn && prevTxn.ops && Object.prototype.hasOwnProperty.call(prevTxn.ops, key)) {
      return prevTxn.ops[key].result ?? null;
    }
    const result = mutator(before);
    if (result && typeof result === 'object' && result[NO_CHANGE]) return result.value;
    before[REVISION] = revisionOf(before) + 1;
    const problems = validate(before);
    if (problems.length) {
      throw new Error('доска НЕ записана, она невалидна: ' + problems.slice(0, 5).join('; '));
    }
    const payload = serializeBoard(before);
    const txn = {
      version: 1,
      revision: before[REVISION],
      hash: hashPayload(payload),
      contentHash: boardContentHash(before),
      cards: before.cards.map((c) => c.id),
      doneCards: before.cards.filter((c) => c.columnId === doneColumnId(before)).map((c) => c.id),
      at: new Date().toISOString(),
      pid: process.pid,
    };
    const ops = prevTxn && prevTxn.ops && typeof prevTxn.ops === 'object' ? { ...prevTxn.ops } : {};
    if (key) {
      ops[key] = { at: txn.at, result: result === undefined ? null : result };
      const keys = Object.keys(ops);
      for (const oldKey of keys.slice(0, Math.max(0, keys.length - OPS_LIMIT))) delete ops[oldKey];
    }
    if (Object.keys(ops).length) txn.ops = ops;
    const old = { bak: readIfExists(p + BAK), lastGood: readIfExists(p + LAST_GOOD), txn: readIfExists(txnPath) };
    const parts = [
      [p, payload],
      [p + LAST_GOOD, payload],
      [p + BAK, previousRaw],
      [txnPath, JSON.stringify(txn)],
    ];
    for (const [target, body] of parts) temps.push([writeTemp(target, body), target]);
    const renamed = [];
    try {
      for (const [tmp, target] of temps) {
        renameRetry(tmp, target);
        renamed.push(target);
      }
    } catch (err) {
      for (const target of renamed.reverse()) {
        if (target === p) restoreRaw(p, previousRaw);
        else if (target === p + BAK) restoreRaw(target, old.bak);
        else if (target === p + LAST_GOOD) restoreRaw(target, old.lastGood);
        else if (target === txnPath) restoreRaw(target, old.txn);
      }
      throw err;
    }
    return result;
  } finally {
    for (const [tmp] of temps) {
      try {
        if (projectFs.existsSync(tmp)) projectFs.rmSync(tmp, { force: true });
      } catch {
        continue;
      }
    }
    release(lockDir);
  }
}

/**
 * Признаки «доску перетёрли устаревшей копией»: сравниваем с последней согласованной
 * транзакцией (журнал в общем git-каталоге), а не со старым снимком .last-good.
 * Сравниваются множества id карточек (потеря не маскируется добавленной карточкой),
 * состояние — по hash/contentHash, ревизия — только если панель её пишет (revFile > 0).
 */
export function detectLoss(file) {
  const p = boardPath(file);
  const cur = readBoardSafe(p);
  if (!cur.board) return { ok: false, reason: 'доска не читается: ' + cur.problems.slice(0, 3).join('; '), lost: [] };
  const curIds = new Set(cur.board.cards.map((c) => c.id));
  const revFile = revisionOf(cur.board);
  const txn = readTransaction(p);
  if (txn && Number.isInteger(txn.revision) && txn.revision > 0) {
    const txnIds = new Set(Array.isArray(txn.cards) ? txn.cards : []);
    const lostAll = [...txnIds].filter((id) => !curIds.has(id));
    // Done - ротируемая история: удаление Done-карточки не потеря. Какие карточки были в Done,
    // знает транзакция (doneCards); у старых транзакций поля нет - там поведение прежнее.
    const doneIds = new Set(Array.isArray(txn.doneCards) ? txn.doneCards : []);
    const lost = lostAll.filter((id) => !doneIds.has(id));
    const added = [...curIds].filter((id) => !txnIds.has(id));
    const sameState = hashPayload(serializeBoard(cur.board)) === txn.hash
      || (typeof txn.contentHash === 'string' && txn.contentHash === boardContentHash(cur.board));
    if (sameState) {
      return { ok: true, reason: `карточек ${curIds.size}, ревизия ${revFile}, транзакция ${txn.revision}, потерянных нет`, lost: [] };
    }
    const revisionRolledBack = revFile > 0 && revFile < txn.revision;
    if (lostAll.length) {
      const panelDeletion = !revisionRolledBack && revFile > 0 && revFile >= txn.revision && added.length === 0;
      if (panelDeletion) {
        return { ok: true, reason: `карточек ${curIds.size}, ревизия ${revFile}, удаление панелью на актуальной ревизии согласовано, потерянных нет`, lost: [] };
      }
      if (lost.length || revisionRolledBack) {
        const parts = [];
        if (lost.length) parts.push(`потеряны карточки: ${lost.slice(0, 8).join(', ')}${lost.length > 8 ? ' …' : ''} (в транзакции ${txnIds.size}, в файле ${curIds.size})`);
        if (revisionRolledBack) parts.push(`ревизия откатилась: в файле ${revFile}, в последней согласованной транзакции ${txn.revision} - доску перезаписали устаревшей копией; перезагрузи панель`);
        return {
          ok: false,
          reason: parts.join('; '),
          lost,
          ...(revisionRolledBack ? { revision: { file: revFile, snapshot: txn.revision } } : {}),
        };
      }
      return { ok: true, reason: `карточек ${curIds.size}, ревизия ${revFile}, транзакция ${txn.revision}: удалены Done-карточки (${lostAll.length}) - ротация истории, потерянных нет`, lost: [] };
    }
    if (revisionRolledBack) {
      return {
        ok: false,
        reason: `ревизия откатилась: в файле ${revFile}, в последней согласованной транзакции ${txn.revision} - доску перезаписали устаревшей копией; перезагрузи панель`,
        lost: [],
        revision: { file: revFile, snapshot: txn.revision },
      };
    }
    return { ok: true, reason: `карточек ${curIds.size}, ревизия ${revFile}, транзакция ${txn.revision}, потерянных нет`, lost: [] };
  }
  const rawGood = readIfExists(p + LAST_GOOD);
  if (rawGood == null) return { ok: true, reason: 'снимка прошлой версии нет — сравнивать не с чем', lost: [] };
  let good;
  try {
    good = JSON.parse(rawGood);
  } catch {
    return { ok: true, reason: 'снимок прошлой версии не читается — сравнивать не с чем', lost: [] };
  }
  const goodCards = Array.isArray(good.cards) ? good.cards : [];
  const goodIds = new Set(goodCards.map((c) => c.id));
  const lostAll = [...goodIds].filter((id) => !curIds.has(id));
  // Снимок знает колонки: пропавшая Done-карточка - ротация истории, не потеря.
  const goodDone = new Set(goodCards.filter((c) => c.columnId === doneColumnId(good)).map((c) => c.id));
  const lost = lostAll.filter((id) => !goodDone.has(id));
  const added = [...curIds].filter((id) => !goodIds.has(id));
  const revSnapshot = revisionOf(good);
  const revisionRolledBack = revFile > 0 && revSnapshot > revFile;
  const staleSnapshot = revSnapshot > revFile && lostAll.length > 0 && lostAll.length === goodIds.size && added.length > 0;
  if (staleSnapshot) {
    return { ok: true, reason: `карточек ${curIds.size}, ревизия ${revFile}, снимок устарел (доска ушла вперёд), потерянных нет`, lost: [] };
  }
  if (lost.length || revisionRolledBack) {
    const parts = [];
    if (lost.length) parts.push(`потеряны карточки: ${lost.slice(0, 8).join(', ')}${lost.length > 8 ? ' …' : ''} (было ${goodIds.size}, стало ${curIds.size})`);
    if (revisionRolledBack) parts.push(`ревизия откатилась: в файле ${revFile}, в снимке ${revSnapshot} - панель записала устаревшую копию; перезагрузи панель`);
    return {
      ok: false,
      reason: parts.join('; '),
      lost,
      ...(revisionRolledBack ? { revision: { file: revFile, snapshot: revSnapshot } } : {}),
    };
  }
  if (lostAll.length) {
    return { ok: true, reason: `карточек ${curIds.size}, ревизия ${revFile}: удалены Done-карточки (${lostAll.length}) - ротация истории, потерянных нет`, lost: [] };
  }
  return { ok: true, reason: `карточек ${curIds.size}, ревизия ${revFile}, потерянных нет`, lost: [] };
}

/**
 * Восстановление из <.bak> (или из <.last-good>), если текущая доска невалидна.
 * Делает копию испорченной версии в <файл>.corrupt-<время> и НИЧЕГО не удаляет.
 */
export function repairBoard(file) {
  const p = boardPath(file);
  const lockDir = acquire(p);
  try {
    const cur = readBoardSafe(p);
    if (cur.board) return { repaired: false, reason: 'доска валидна — чинить нечего' };
    for (const src of [p + BAK, p + LAST_GOOD]) {
      if (!projectFs.existsSync(src)) continue;
      const cand = readBoardSafe(src);
      if (!cand.board) continue;
      if (projectFs.existsSync(p)) {
        try {
          retrySync(() => projectFs.copyFileSync(p, `${p}.corrupt-${new Date().toISOString().replace(/[:.]/g, '-')}`));
        } catch {
          console.warn('не сохранена копия испорченной доски: ' + p);
        }
      }
      const raw = retrySync(() => projectFs.readFileSync(src, 'utf8'));
      const tmp = writeTemp(p, raw);
      renameRetry(tmp, p);
      try {
        const payload = serializeBoard(cand.board);
        const txn = {
          version: 1,
          revision: revisionOf(cand.board),
          hash: hashPayload(payload),
          cards: cand.board.cards.map((c) => c.id),
          at: new Date().toISOString(),
          pid: process.pid,
          repairedFrom: path.basename(src),
        };
        const txnPath = txnPathForBoard(p);
        const ttmp = writeTemp(txnPath, JSON.stringify(txn));
        renameRetry(ttmp, txnPath);
      } catch {
        console.warn('журнал транзакции починки не записан: ' + p);
      }
      return { repaired: true, from: src, cards: cand.board.cards.length };
    }
    return { repaired: false, reason: 'нет валидной копии (.bak / .last-good) — нужно восстановление из git' };
  } finally {
    release(lockDir);
  }
}
