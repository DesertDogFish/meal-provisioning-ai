// k5807: CLI диспетча переехал в пакет; scripts/dispatch.mjs - тонкий реэкспорт.
/**
 * k2300: старт задания одной командой - spawn-guard ДО отправки.
 *   node scripts/dispatch.mjs --agent coder-x --card k2300 --brief tmp/brief-coder-x.md --task tmp/task.md
 *   node scripts/dispatch.mjs --lite --agent coder-x --brief tmp/brief-coder-x.md --task-text "..." [--worktree <wt>]
 * Зелёный spawn-guard: печатает сообщение и пишет tmp/dispatch-<agent>.json (свежесть для guard).
 * Красный: exit 1, сообщение не печатается.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

import { unchanged, withBoard } from '../guard/lib/board.mjs';
import { readBoardSourceSafe } from '../guard/lib/board-source.mjs';
import { IN_PROGRESS_COLUMN, composeMessage, dispatchDecision, leaseArgs, timerStartArgs, timerStartNeeded } from '../process/dispatch.mjs';
import { readMetricsRawJournal } from '../guard/lib/metrics-raw.mjs';

/**
 * process-14.12: machine-очередь - штатный вход, ручной выбор - с явной причиной.
 * k4550: карточка уже в In Progress (её назначил оркестратор) идёт без --manual.
 */
export function dispatchEligible({ next = null, card = '', manual = '', columnId = '', now = Date.now() } = {}) {
  if (columnId === IN_PROGRESS_COLUMN) return { ok: true, reason: 'карточка уже в In Progress' };
  const fresh = Boolean(next && Array.isArray(next.cards) && now - Date.parse(String(next.at || '')) < 30 * 60000);
  if (fresh && next.cards.includes(card)) return { ok: true, reason: 'из machine-очереди' };
  if (manual.trim()) return { ok: true, reason: 'ручной выбор: ' + manual.trim() };
  return { ok: false, reason: 'карточка не из machine-очереди и нет --manual' };
}

/**
 * k4612 (#16): карточку в In Progress переводит сам dispatch до отправки задания.
 * Раньше это был ручной шаг оркестратора, а без него guard краснел «карточка не в работе».
 * Ошибку перевода не скрываем, но и не блокируем отправку: карточку можно перевести руками.
 */
function ensureCardInProgress(card) {
  try {
    const read = readBoardSourceSafe();
    if (!read.board) return { moved: false, reason: `доска не читается (${read.source}: ${read.path})` };
    const current = (read.board.cards ?? []).find((c) => c.id === card);
    if (!current) return { moved: false, reason: `карточки ${card} нет на доске` };
    if (current.columnId === IN_PROGRESS_COLUMN) return { moved: false, reason: '' };
    const result = withBoard((board) => {
      const c = (board.cards ?? []).find((x) => x.id === card);
      if (!c || c.columnId === IN_PROGRESS_COLUMN) return unchanged({ id: card, from: c?.columnId ?? current.columnId, to: IN_PROGRESS_COLUMN });
      const from = c.columnId;
      c.columnId = IN_PROGRESS_COLUMN;
      if (c.completedAt) c.completedAt = null;
      return { id: card, from, to: IN_PROGRESS_COLUMN };
    });
    return { moved: Boolean(result && result.from !== IN_PROGRESS_COLUMN), reason: '', from: result?.from };
  } catch (e) {
    return { moved: false, reason: String(e?.message || e) };
  }
}

/** CLI: тот же порядок, что у scripts/dispatch.mjs; argv - аргументы без имени процесса. */
export function main(argv = process.argv.slice(2)) {
  const arg = (n, d = '') => {
    const i = argv.indexOf('--' + n);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
  };
  const agent = arg('agent');
  const card = arg('card');
  const brief = arg('brief');
  const taskFile = arg('task');
  const manual = arg('manual', '');
  // k4400: lite-поток - без карточки, задание текстом; запись dispatch помечается lite:true.
  const lite = argv.includes('--lite');
  const taskText = arg('task-text');

  if (lite) {
    if (!card && taskText.trim().length < 20) {
      console.error('нужен --task-text "<текст задания>" (≥20 символов): dispatch без задания не отправляется');
      process.exit(2);
    }
    // k5809: карточка ведёт учёт и в lite - задание уже в брифе, карточка переводится в работу.
    if (card) {
      const progress = ensureCardInProgress(card);
      if (progress.moved) console.error(`карточка ${card}: ${progress.from} → In Progress (${IN_PROGRESS_COLUMN})`);
      else if (progress.reason) console.error(`карточка ${card} не переведена в In Progress: ${progress.reason}`);
    }
  } else if (!taskFile || !fs.existsSync(taskFile) || fs.readFileSync(taskFile, 'utf8').trim().length < 20) {
    console.error('нужен --task <файл> с текстом задания (≥20 символов): dispatch без задания не отправляется');
    process.exit(2);
  }
  if (!lite && !card) {
    console.error('нужен --card <id> (или --lite для простой не-UI задачи без карточки)');
    process.exit(2);
  }
  if (!lite) {
    let next = null;
    try { next = JSON.parse(fs.readFileSync('tmp/next-card.json', 'utf8')); } catch { /* нет снимка */ }
    let columnId = '';
    try {
      const board = readBoardSourceSafe().board;
      columnId = (board?.cards ?? []).find((c) => c.id === card)?.columnId ?? '';
    } catch { /* нет доски - решает очередь/--manual */ }
    const eligible = dispatchEligible({ next, card, manual, columnId });
    if (!eligible.ok) {
      console.error(eligible.reason + ': сначала node scripts/next-card.mjs, либо --manual "<почему взяли не её>"');
      process.exit(3);
    }
    const progress = ensureCardInProgress(card);
    if (progress.moved) console.error(`карточка ${card}: ${progress.from} → In Progress (${IN_PROGRESS_COLUMN})`);
    else if (progress.reason) console.error(`карточка ${card} не переведена в In Progress: ${progress.reason}`);
  }

  // k4579: замер открывается здесь же, если его забыли открыть: guard «In Progress без замера»
  // больше не превращается в простой. Нет agent-timer (тесты, старые worktree) - прежний путь.
  if (agent && card && fs.existsSync('scripts/agent-timer.mjs')) {
    let records = [];
    try { records = readMetricsRawJournal().records; } catch { /* журнала нет - старт нужен */ }
    if (timerStartNeeded({ records, agent, card })) {
      const model = arg('model');
      if (!model) console.error('предупреждение: --model не передан - в замере не будет модели, spawn-guard откажет');
      const wt = (arg('worktree') && arg('worktree') !== 'true') ? arg('worktree') : '';
      const role = arg('role') || (/^review/i.test(agent) ? 'reviewer' : 'coder');
      const args = timerStartArgs({ agent, card, model, brief, role, worktree: wt, branch: arg('branch') });
      try {
        execFileSync('node', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
        console.error(`замер открыт: ${role} ${agent} на ${card}`);
      } catch (e) {
        console.error('авто-замер не открылся: ' + String((e.stdout || '') + (e.stderr || e.message || '')).trim());
        process.exit(1);
      }
    }
  }

  let guardCode = 0;
  let guardOut;
  const guardArgs = ['scripts/spawn-guard.mjs', '--agent', agent, '--brief', brief];
  if (lite) {
    guardArgs.push('--lite');
    if (card) guardArgs.push('--card', card);
    if (arg('worktree')) guardArgs.push('--worktree', arg('worktree'));
  } else {
    guardArgs.push('--card', card);
  }
  try {
    guardOut = execFileSync('node', guardArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    guardCode = e.status || 1;
    guardOut = String((e.stdout || '') + (e.stderr || ''));
  }
  const decision = dispatchDecision({ guardCode, guardOut, card, agent });
  if (!decision.allowed) {
    console.error(decision.reason);
    process.exit(1);
  }
  // В lite текст задания уже внутри брифа (brief.mjs --lite), поэтому сообщение - только бриф.
  const task = lite ? '' : fs.readFileSync(taskFile, 'utf8');
  const briefText = brief && fs.existsSync(brief) ? fs.readFileSync(brief, 'utf8') : '';
  if (!briefText.trim()) {
    console.error('бриф пуст или не найден: ' + brief + ' — инжект не из чего собрать');
    process.exit(2);
  }
  if (!/^review/i.test(agent)) {
    try {
      const wt = (arg('worktree') && arg('worktree') !== 'true') ? arg('worktree') : (briefText.match(/Изоляция:\s*worktree\s+(\S+)/i)?.[1] || '');
      const lease = leaseArgs({ worktree: wt, agent, card, forceReason: arg('lease-force', '') });
      if (lease) execFileSync('node', lease, { encoding: 'utf8', stdio: 'pipe' });
    } catch (e) {
      console.error('lease worktree не захвачен: ' + String((e.stdout || '') + (e.stderr || e.message || '')).trim());
      process.exit(1);
    }
  }
  console.log(composeMessage({ inject: briefText, task }));
  fs.mkdirSync('tmp', { recursive: true });
  // новый запуск снимает старый ack: иначе правило k2529 маскируется прошлым запуском того же имени
  try { fs.rmSync(`tmp/spawned-${agent.replace(/[^\w.-]/g, '_')}.json`, { force: true }); } catch { /* нет ack */ }
  const record = { at: new Date().toISOString(), agent, brief, manual: manual || null };
  if (lite) {
    record.lite = true;
    if (taskText.trim()) record.taskText = taskText.trim();
    if (card) record.card = card;
  } else {
    record.card = card;
  }
  fs.writeFileSync('tmp/dispatch-' + agent + '.json', JSON.stringify(record) + '\n');
}
