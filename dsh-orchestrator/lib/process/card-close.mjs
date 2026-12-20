/**
 * k4582: общие шаги закрытия карточки для close-card / zero-slice / accept-slice.
 *
 * Зачем отдельный модуль: три команды делают одну работу с разными воротами - доска
 * (Done + путь файла в note), файл задачи (Status: DONE + перенос в tasks/done/<месяц>/),
 * журналы и откат. Правило живёт здесь одно, а не трижды в трёх скриптах.
 *
 * Принцип отката: доска откатывается КОМПЕНСИРУЮЩЕЙ мутацией (ревизия растёт, а не
 * откатывается - иначе scripts/lib/board.mjs detectLoss видит «доску перезаписали
 * устаревшей копией»), файлы - восстановлением снимка (байты), перенос - обратным git mv.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import { boardPath, readBoardSafe, unchanged, withBoard } from '../guard/lib/board.mjs';
import { mainCheckoutRoot } from '../session-files.mjs';
import { ciProblems } from './slice-cycle.mjs';
import { analyzeIterations } from '../guard/rules/iteration-log.mjs';
import { taskFileFromNote } from '../guard/rules/task-status.mjs';
import { bundleArgs } from '../runtime-paths.mjs';

export const DONE_COLUMN = 'c4';

/** Колонка Done: явная настройка доски или c4 (как у guard/kanban). */
export const doneColumnId = (board) => (board && board.completedColumnId) || DONE_COLUMN;

/** Непустая строка из флага; true/массив - не значение. */
export const str = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * Флаги CLI: значение или true, повторяемый --na собирается отдельно (как в card.mjs).
 * Позиционные аргументы не нужны: у всех трёх команд карточка - --card.
 */
export function parseFlags(argv = []) {
  const flags = {};
  const na = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    const value = next === undefined || next.startsWith('--') ? true : next;
    if (value !== true) i++;
    if (key === 'na') {
      if (typeof value === 'string') na.push(value);
      continue;
    }
    flags[key] = flags[key] === undefined ? value : [].concat(flags[key], value);
  }
  return { flags, na };
}

/** Сырые аргументы без «своих» флагов: их получает следующий шаг (iteration-close и т. п.). */
export function forwardedArgs(argv = [], owned = new Set()) {
  const out = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    const hasValue = next !== undefined && !next.startsWith('--');
    if (owned.has(key)) {
      if (hasValue) i++;
      continue;
    }
    out.push(arg);
    if (hasValue) {
      out.push(next);
      i++;
    }
  }
  return out;
}

export const readText = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

export const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

/**
 * Запуск внешней команды без падения на ненулевом коде: { code, out }.
 * out - stdout+stderr, чтобы отчёт отказа содержал причину, а не пустоту.
 */
export function run(cmd, args, { cwd = process.cwd() } = {}) {
  try {
    const out = execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { code: 0, out: String(out ?? '') };
  } catch (error) {
    return { code: error?.status ?? 1, out: String(error?.stdout ?? '') + String(error?.stderr ?? '') };
  }
}

export const git = (args, opts = {}) => run('git', args, opts);
export const runNode = (args, opts = {}) => run(process.execPath, args, opts);

/** Закрытие - только из главного checkout: журналы и доска там, worktree живёт своей копией ветки. */
export function mainCheckoutProblem(cwd = process.cwd()) {
  const top = git(['rev-parse', '--show-toplevel'], { cwd }).out.trim();
  const main = mainCheckoutRoot(cwd);
  const norm = (p) => path.resolve(p).toLowerCase();
  if (!top || norm(top) !== norm(main)) {
    return `закрытие идёт из главного checkout (${main}), а не из worktree ${top || cwd}`;
  }
  return '';
}

/* ---------- доска ---------- */

export const boardOf = (boardFile) => readBoardSafe(boardFile).board;

export function cardOnBoard(board, card) {
  return (board?.cards ?? []).find((c) => c && c.id === card) ?? null;
}

/** Ссылка на файл задачи из note (то же правило, что у guard). */
export const taskRefOf = (cardData) => taskFileFromNote(cardData?.note);

/**
 * Одна мутация доски: колонка/дата/note карточки. Возвращает было/стало для отчёта;
 * повтор с теми же значениями не пишет доску (unchanged).
 */
export function setCardState({ file, card, columnId, completedAt, note, opKey = '' }) {
  return withBoard((board) => {
    const data = cardOnBoard(board, card);
    if (!data) throw new Error('карточки ' + card + ' нет на доске');
    const before = { columnId: data.columnId, completedAt: data.completedAt ?? null, note: data.note ?? '' };
    if (columnId !== undefined) data.columnId = columnId;
    if (completedAt !== undefined) data.completedAt = completedAt;
    if (note !== undefined && note !== null) data.note = note;
    const after = { columnId: data.columnId, completedAt: data.completedAt ?? null, note: data.note ?? '' };
    const payload = { card, before, after };
    return JSON.stringify(before) === JSON.stringify(after) ? unchanged(payload) : payload;
  }, { file, opKey });
}

/* ---------- файл задачи ---------- */

/** Месяц переноса - по ЛОКАЛЬНОЙ дате (UTC-срез сдвигал бы ночное закрытие на прошлый месяц). */
export function doneRelFor(taskRel, date = new Date()) {
  const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  return 'tasks/done/' + month + '/' + path.posix.basename(String(taskRel).replace(/\\/g, '/'));
}

/** Закрытый файл: Status: DONE + Closed: <дата>, остальное содержимое не трогаем. */
export function closeTaskText(text, date = new Date().toISOString().slice(0, 10)) {
  let out = String(text ?? '');
  if (/^Status:/m.test(out)) out = out.replace(/^Status:.*$/m, 'Status: DONE');
  else out = 'Status: DONE\n' + out;
  if (!/^Closed:/m.test(out)) out = out.replace(/^Status: DONE$/m, 'Status: DONE\nClosed: ' + date);
  return out;
}

/** note после переноса: старый путь заменяется на tasks/done/<месяц>/<файл>. */
export function noteWithDonePath(note, taskRel, doneRel) {
  const src = String(note ?? '');
  if (!taskRel || !doneRel || src.includes(doneRel)) return src;
  return src.replace(taskRel, doneRel);
}

/**
 * Перенос файла задачи в tasks/done/<месяц>/: git mv для отслеживаемого, rename для нового.
 * Повтор идемпотентен: файл уже на месте - moved:false.
 */
export function moveTaskToDone({ taskRel, doneRel, cwd = process.cwd() }) {
  const src = path.resolve(cwd, taskRel);
  const dest = path.resolve(cwd, doneRel);
  if (!fs.existsSync(src)) {
    if (fs.existsSync(dest)) return { moved: false, already: true, tracked: false, from: taskRel, to: doneRel };
    throw new Error('нет файла задачи: ' + taskRel);
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tracked = git(['ls-files', '--error-unmatch', '--', taskRel], { cwd }).code === 0;
  if (tracked) {
    const r = git(['mv', taskRel, doneRel], { cwd });
    if (r.code) throw new Error('git mv не прошёл: ' + r.out.trim());
  } else {
    fs.renameSync(src, dest);
  }
  return { moved: true, already: false, tracked, from: taskRel, to: doneRel };
}

/** Обратный перенос для отката: файл возвращается на живой путь (индекс тоже). */
export function moveTaskBack(move, { cwd = process.cwd() } = {}) {
  if (!move?.moved) return false;
  const src = path.resolve(cwd, move.to);
  const dest = path.resolve(cwd, move.from);
  if (!fs.existsSync(src)) return false;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (move.tracked) {
    const r = git(['mv', move.to, move.from], { cwd });
    return r.code === 0;
  }
  fs.renameSync(src, dest);
  return true;
}

/* ---------- результаты ---------- */

const resultsBody = (results, evidence) => {
  const body = String(results ?? '').trim();
  const proof = String(evidence ?? '').trim();
  return body + (proof ? '\n\nДоказательства: ' + proof : '');
};

/** «## Результаты» дописывается один раз: повтор с тем же текстом не создаёт дубль. */
export function appendResults(text, results, evidence = '') {
  const src = String(text ?? '');
  const body = resultsBody(results, evidence);
  if (!body) throw new Error('пустые результаты: писать нечего');
  if (src.includes(body)) return { text: src, changed: false };
  if (!/^## Результаты\s*$/m.test(src)) {
    return { text: src.replace(/\s*$/, '') + '\n\n## Результаты\n\n' + body + '\n', changed: true };
  }
  return { text: src.replace(/^## Результаты\s*$/m, (line) => line + '\n\n' + body), changed: true };
}

/* ---------- журналы и откат ---------- */

// Продуктовый инжект-шаблон сюда не входит: его путь знает product.scriptsDir,
// снимок и коммит инжекта делает iteration-close (lib/process/iteration-journals.mjs).
export const JOURNAL_FILES = [
  'tasks/metrics-log.md',
  'tasks/retro-log.md',
  'tasks/improvement-cycle.md',
  'tasks/metrics-raw.jsonl',
  'docs/dashboard.md',
];

/** Снимок файлов (байты) до записей: null = файла не было, откат его удалит. */
export function snapshotFiles(files = []) {
  const snap = new Map();
  for (const file of files) {
    const abs = path.resolve(file);
    try {
      snap.set(abs, fs.readFileSync(abs));
    } catch {
      snap.set(abs, null);
    }
  }
  return snap;
}

export function restoreFiles(snap) {
  const restored = [];
  for (const [abs, buf] of snap) {
    try {
      if (buf === null) {
        if (fs.existsSync(abs)) fs.rmSync(abs, { force: true });
      } else {
        fs.writeFileSync(abs, buf);
      }
      restored.push(path.relative(process.cwd(), abs) || abs);
    } catch {
      /* один файл не восстановился - остальные важнее */
    }
  }
  return restored;
}

/* ---------- ревью, CI, итерации ---------- */

export function readReviews(file = 'tasks/reviews.jsonl') {
  return readText(file)
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

/** Последний approve по карточке: вердикт ревьюера - предпосылка закрытия. */
export function latestApprove(reviews, card) {
  return (reviews ?? []).filter((r) => r && r.card === card && r.verdict === 'approve' && r.commit).at(-1) ?? null;
}

export function commitExists(commit, cwd = process.cwd()) {
  return git(['cat-file', '-e', String(commit) + '^{commit}'], { cwd }).code === 0;
}

export function isAncestor(a, b, cwd = process.cwd()) {
  const r = git(['merge-base', '--is-ancestor', String(a), String(b)], { cwd });
  return r.code === 0 ? true : r.code === 1 ? false : null;
}

/** Зелёный CI по принятому коммиту (одно правило - slice-cycle.ciProblems). */
export function ciGate({ commit, ciStatus, isAncestor: ancestor = () => null }) {
  return ciProblems({ head: commit, ciStatus, isAncestor: ancestor });
}

export const iterationsOf = (retroText) => {
  try {
    return analyzeIterations(String(retroText ?? '')).entries;
  } catch {
    return [];
  }
};

/** Номер последней итерации карточки из ретро (заголовок «## Итерация N · k…»). */
export function iterationForCard(retroText, card) {
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- card - id карточки kNNNN из аргументов CLI (--card), не свободный текст
  const word = new RegExp('\\b' + String(card) + '\\b');
  const mine = iterationsOf(retroText).filter((e) => word.test(String(e.tail ?? '')));
  return mine.length ? Number(mine.at(-1).number) : null;
}

/** Итерация N действительно записана (для --iter: не доверяем числу на слово). */
export function iterationRecorded(retroText, n, card) {
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- card - id карточки kNNNN из аргументов CLI (--card), не свободный текст
  const word = new RegExp('\\b' + String(card) + '\\b');
  return iterationsOf(retroText).some((e) => Number(e.number) === Number(n) && word.test(String(e.tail ?? '')));
}

export function metricRowForCard(metricsText, card) {
  const esc = String(card).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- card экранирован строкой выше (esc): все спецсимволы RegExp заменены
  return new RegExp('^\\|\\s*\\d{4}-\\d{2}-\\d{2}\\s*\\|\\s*' + esc + '\\s*\\|', 'm').test(String(metricsText ?? ''));
}

/* ---------- guard и коммит ---------- */

export function guardRun({ args = [], cwd = process.cwd() } = {}) {
  return runNode(bundleArgs('guard/cli', ['--strict', ...args]), { cwd });
}

/** Хвост вывода guard: причина отказа без простыни. */
export function guardExcerpt(result, limit = 40) {
  return String(result?.out ?? '').split(/\r?\n/).filter(Boolean).slice(-limit).join('\n');
}

/**
 * Коммит перечисленных путей: add только их, commit без pathspec (как card.mjs).
 * Нет изменений - committed:false без второго коммита.
 */
export function commitFiles({ files = [], message, cwd = process.cwd() }) {
  const existing = files.filter((f) => fs.existsSync(path.resolve(cwd, f)));
  if (!existing.length) return { committed: false, reason: 'нет файлов для коммита' };
  const add = git(['add', '--', ...existing], { cwd });
  if (add.code) return { committed: false, error: add.out.trim() };
  const status = git(['status', '--porcelain', '--', ...existing], { cwd });
  if (!status.out.trim()) return { committed: false, reason: 'дерево по этим файлам чистое' };
  const commit = git(['commit', '-m', message], { cwd });
  if (commit.code) {
    git(['reset', '--', ...existing], { cwd });
    return { committed: false, error: commit.out.trim() };
  }
  return { committed: true, sha: git(['rev-parse', 'HEAD'], { cwd }).out.trim() };
}

export { boardPath };
