// Единственный безопасный писатель доски .dsh-kanban.json.
//
// Почему он нужен: доска «ломается» не мистически. Её писали из нескольких мест по-разному:
//   - scripts/kanban.mjs  — с блокировкой и атомарной записью (tmp + rename);
//   - scripts/spawn-guard.mjs — ПРЯМЫМ fs.writeFileSync, без блокировки, без проверки и без копии.
// Если два процесса пишут одновременно (панель + скрипт), или процесс умирает посреди записи,
// файл обрезается и его приходится восстанавливать ребутом харнесса.
//
// Правила этого модуля:
//   1. одна блокировка на файл (каталог <файл>.cli-lock, TTL — на случай падения);
//   2. НИКОГДА не писать невалидную доску (сначала проверка схемы);
//   3. копия предыдущей валидной версии в <файл>.bak перед каждой записью;
//   4. атомарная замена через tmp + rename;
//   5. хранить снимок «последней хорошей» (<файл>.last-good) и уметь сказать,
//      что текущая доска меньше него (признак перезаписи устаревшей копией панели).

import fs from 'node:fs';
import path from 'node:path';

const LOCK_TTL_MS = 10_000;
const LOCK_WAIT_TRIES = 40;
const BAK = '.bak';
const LAST_GOOD = '.last-good';
// k2429: ревизия доски. Панель держит доску в памяти и пишет её целиком; монотонный номер
// записи позволяет увидеть, что панель пишет устаревшую копию (её ревизия меньше файла).
const REVISION = 'revision';

export const boardPath = (file) =>
  file ? path.resolve(file) : process.env.KANBAN_BOARD_FILE ? path.resolve(process.env.KANBAN_BOARD_FILE) : path.resolve(process.cwd(), '.dsh-kanban.json');

const sleepSync = (ms) => {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    /* синхронная пауза: CLI короткий, держать блокировку дольше нельзя */
  }
};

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
  if (labels.size) for (const c of board.cards) if (c.label && !labels.has(c.label)) problems.push(`${c.id}: метка ${c.label} не объявлена`);
  return problems;
}

export function readBoard(file) {
  const p = boardPath(file);
  const raw = fs.readFileSync(p, 'utf8');
  return JSON.parse(raw);
}

/** Ревизия доски: монотонный номер записи. У старых досок поля нет - считаем 0. */
export function revisionOf(board) {
  const n = board && board[REVISION];
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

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
    const board = JSON.parse(fs.readFileSync(p, 'utf8'));
    const problems = validate(board);
    return problems.length ? { board: null, problems, path: p } : { board, problems: [], path: p };
  } catch (e) {
    return { board: null, problems: [e.message], path: p };
  }
}

function acquire(p) {
  const lockDir = p + '.cli-lock';
  for (let attempt = 0; attempt < LOCK_WAIT_TRIES; attempt++) {
    try {
      fs.mkdirSync(lockDir);
      return lockDir;
    } catch (err) {
      if (err.code !== 'EEXIST') throw new Error('не удалось взять блокировку доски: ' + err.message, { cause: err });
      try {
        if (Date.now() - fs.statSync(lockDir).mtimeMs > LOCK_TTL_MS) {
          fs.rmSync(lockDir, { recursive: true, force: true });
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
    fs.rmSync(lockDir, { recursive: true, force: true });
  } catch {
    /* снимется по TTL */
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

function writeAtomic(p, board) {
  const payload = serializeBoard(board);
  const tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, payload, 'utf8');
  fs.renameSync(tmp, p);
}

/**
 * Единственный путь изменения доски.
 *   mutator(board) -> результат мутации (может вернуть undefined)
 * Возвращает результат mutator. Если после мутации доска невалидна — НЕ пишет и бросает.
 */
export function withBoard(mutator, { file } = {}) {
  const p = boardPath(file);
  if (!fs.existsSync(p)) throw new Error('файл доски не найден: ' + p);
  const lockDir = acquire(p);
  try {
    const before = JSON.parse(fs.readFileSync(p, 'utf8'));
    const result = mutator(before);
    // k2429: каждая запись поднимает ревизию - по ней видно устаревшую копию панели.
    before[REVISION] = revisionOf(before) + 1;
    const problems = validate(before);
    if (problems.length) {
      // Записывать «полувалидную» доску нельзя: лучше отказ с причиной, чем порча.
      throw new Error('доска НЕ записана, она невалидна: ' + problems.slice(0, 5).join('; '));
    }
    // резервная копия предыдущей версии (для восстановления, если что-то пойдёт не так позже)
    try {
      fs.copyFileSync(p, p + BAK);
    } catch {
      /* копия не критична для записи */
    }
    writeAtomic(p, before);
    try {
      fs.copyFileSync(p, p + LAST_GOOD);
    } catch {
      /* снимок не критичен */
    }
    return result;
  } finally {
    release(lockDir);
  }
}

/**
 * Признаки «доску перетёрли устаревшей копией»: карточек меньше, чем в снимке last-good,
 * или пропали id, которые там были. Панель держит доску в памяти и может записать старую копию.
 */
export function detectLoss(file) {
  const p = boardPath(file);
  const cur = readBoardSafe(p);
  if (!cur.board) return { ok: false, reason: 'доска не читается: ' + cur.problems.slice(0, 3).join('; '), lost: [] };
  let good;
  try {
    good = JSON.parse(fs.readFileSync(p + LAST_GOOD, 'utf8'));
  } catch {
    return { ok: true, reason: 'снимка прошлой версии нет — сравнивать не с чем', lost: [] };
  }
  const goodIds = new Set((good.cards || []).map((c) => c.id));
  const curIds = new Set(cur.board.cards.map((c) => c.id));
  const lost = [...goodIds].filter((id) => !curIds.has(id));
  // k2429: откат ревизии - тот же признак перезаписи устаревшей копией панели, что и потеря
  // карточек, но ловит случай, когда карточки целы, а правки (комментарии/колонки) откатились.
  const revFile = revisionOf(cur.board);
  const revSnapshot = revisionOf(good);
  const revisionRolledBack = revFile > 0 && revSnapshot > revFile; // legacy-панель не пишет revision: сравнивать не с чем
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
  return { ok: true, reason: `карточек ${curIds.size}, ревизия ${revFile}, потерянных нет`, lost: [] };
}

/**
 * Восстановление из <.bak> (или из <.last-good>), если текущая доска невалидна.
 * Делает копию испорченной версии в <файл>.corrupt-<время> и НИЧЕГО не удаляет.
 */
export function repairBoard(file) {
  const p = boardPath(file);
  const cur = readBoardSafe(p);
  if (cur.board) return { repaired: false, reason: 'доска валидна — чинить нечего' };
  for (const src of [p + BAK, p + LAST_GOOD]) {
    if (!fs.existsSync(src)) continue;
    const cand = readBoardSafe(src);
    if (!cand.board) continue;
    if (fs.existsSync(p)) {
      fs.copyFileSync(p, `${p}.corrupt-${new Date().toISOString().replace(/[:.]/g, '-')}`);
    }
    fs.copyFileSync(src, p);
    return { repaired: true, from: src, cards: cand.board.cards.length };
  }
  return { repaired: false, reason: 'нет валидной копии (.bak / .last-good) — нужно восстановление из git' };
}
