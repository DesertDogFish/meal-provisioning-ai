/**
 * k4612 (#12): stage-записи замера без ручных команд.
 *
 * finish читает разбивку этапов из отчёта кодера (tmp/report-<card>.md или --stages-from)
 * и дописывает stage-записи в журнал замеров до закрытия замера - иначе iteration-close
 * отказывает: «этапы не сняты», а обходы (--stages-na, owner-ok) выключены мастер-выключателем.
 *
 * Форматы строк отчёта (понимаются все):
 *   study 4 мин            (без единицы - минуты: так пишут отчёты)
 *   - implement: 120 сек
 *   | tests | 3 |
 *   node scripts/agent-timer.mjs stage --agent coder-1 --name gates --sec 90
 */

export const STAGE_NAMES = ['bootstrap', 'study', 'data', 'implement', 'tests', 'gates', 'interactive', 'report', 'blocked', 'other'];

/** k5933: этапы, которые не считаются работой среза (k5929): ожидание и авто-other. */
export const NON_WORK_STAGES = Object.freeze(['blocked', 'bootstrap', 'other']);

/**
 * k5933: есть ли в этапах замера хотя бы один именованный рабочий этап.
 * Принимает массив [{name, sec}] и объект минут {name: min}; нулевые/отрицательные
 * и не-рабочие этапы не в счёт. Замер без именованных этапов - work_unknown/без разбивки.
 */
export function hasNamedWorkStages(stages) {
  const entries = Array.isArray(stages)
    ? stages.map((stage) => [String(stage?.name ?? ''), Number(stage?.sec)]).filter(([name, value]) => name && Number.isFinite(value))
    : (stages && typeof stages === 'object'
      ? Object.entries(stages).map(([name, value]) => [String(name), Number(value)])
      : []);
  return entries.some(([name, value]) => value > 0 && !NON_WORK_STAGES.includes(name));
}

/** Единицы в секундах: без единицы - минуты, --sec в командной форме - секунды. */
const UNIT_SEC = { '': 60, 'м': 60, 'мин': 60, 'минута': 60, 'минут': 60, 'min': 60, 'm': 60, 'с': 1, 'сек': 1, 'sec': 1, 's': 1 };

/** k4650 (#22): сутки - разумный верхний предел этапа: больше обычно означает миллисекунды или двойное смещение. */
export const MAX_STAGE_SEC = 24 * 60 * 60;

/**
 * k4650 (#22): секунды этапа - строго положительное число не больше суток.
 * Отрицательные приходили из PowerShell: `[datetime]'…Z'` даёт локальное время и двойное
 * смещение, и замер молча получал study = -10320 с. Возвращает { ok: true, sec } или
 * { ok: false, error }; решение (exit или throw) остаётся за вызывающим.
 */
export function validateStageSec(value) {
  const sec = Number(value);
  const utcHint = 'из PowerShell бери UTC: [DateTimeOffset]::Parse(...).ToUnixTimeSeconds()';
  if (!Number.isFinite(sec) || sec <= 0) return { ok: false, error: `sec должен быть положительным числом; ${utcHint}` };
  if (sec > MAX_STAGE_SEC) return { ok: false, error: `sec ${sec} больше ${MAX_STAGE_SEC} (24 ч) - проверь единицы (секунды, не миллисекунды); ${utcHint}` };
  return { ok: true, sec };
}

/**
 * Разбор разбивки этапов из текста отчёта.
 * Возвращает { stages: [{name, sec}], problems }: повтор этапа складывается (finish хранит
 * stage_min последним значением), нулевые и мусорные строки попадают в problems, а не в замер.
 */
export function parseStageBreakdown(text) {
  const byName = new Map();
  const problems = [];
  const names = STAGE_NAMES.join('|');
  const lineRe = new RegExp(`^\\s*(?:[-*|]\\s*)?(${names})\\b\\s*[:|=\\u2014-]?\\s*(\\d+(?:[.,]\\d+)?)\\s*(мин[а-я]*|м|сек[а-я]*|с|min|sec|m|s)?`, 'i');
  const commandRe = new RegExp(`--name\\s+(${names})\\b[^\\n]*?--sec\\s+(\\d+)`, 'i');
  for (const [i, raw] of String(text ?? '').split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const command = line.match(commandRe);
    const m = command ? null : line.match(lineRe);
    if (!command && !m) continue;
    const name = (command ? command[1] : m[1]).toLowerCase();
    const value = Number((command ? command[2] : m[2]).replace(',', '.'));
    const unit = command ? 'sec' : (m[3] || '').toLowerCase();
    const rest = line.slice((command ? command[0] : m[0]).length).trim();
    // «tests 64 passed» - это счёт тестов, а не минуты: без единицы времени берём только чистую строку.
    if (!unit && /[a-zа-я]/i.test(rest)) continue;
    const sec = Math.round(value * (UNIT_SEC[unit] ?? 60));
    if (!sec) {
      problems.push(`строка ${i + 1}: «${line}» - 0 секунд, этап пропущен`);
      continue;
    }
    if (!validateStageSec(sec).ok) {
      problems.push(`строка ${i + 1}: «${line}» - ${sec} с больше 24 ч, этап пропущен`);
      continue;
    }
    const prev = byName.get(name) || 0;
    if (prev) problems.push(`строка ${i + 1}: этап ${name} повторяется - секунды складываются`);
    byName.set(name, prev + sec);
  }
  return { stages: [...byName].map(([name, sec]) => ({ name, sec })), problems };
}

/**
 * Записи stage в формате журнала: один ts на всю разбивку, mode - объявленные в брифе режимы.
 * k4650 (#22): невалидные секунды - исключение до записи, а не строка с отрицательным sec.
 */
export function stageRecords({ stages = [], agent = '', mode = [], note = '', ts = new Date().toISOString() } = {}) {
  return stages.map(({ name, sec }) => {
    const check = validateStageSec(sec);
    if (!check.ok) throw new Error(`этап ${name}: ${check.error}`);
    return {
      kind: 'stage',
      ts,
      agent,
      name,
      sec: check.sec,
      ...(note ? { note } : {}),
      ...(mode.length ? { mode } : {}),
    };
  });
}

/**
 * k4612 (#17): журналы итерации, которые коммитятся сразу после записей - их пишет iteration-close.
 * Продуктовый инжект-шаблон добавляет вызывающий: его путь знает только product.scriptsDir.
 */
export const JOURNAL_FILES = ['tasks/metrics-log.md', 'tasks/retro-log.md', 'tasks/improvement-cycle.md'];

/**
 * Решение о коммите журналов: в основной ветке их коммитит оркестратор (правило «не коммить в main»),
 * в ветке кодера - сам iteration-close, чтобы worktree не читал устаревшую копию.
 */
export function journalCommitPlan({ changed = [], branch = '', poolBranch = '', journalFiles = JOURNAL_FILES } = {}) {
  const files = [...new Set((changed ?? []).map(String).filter((f) => journalFiles.includes(f)))];
  if (!files.length) return { commit: false, reason: 'изменённых журналов нет', files: [] };
  if (branch && poolBranch && branch === poolBranch) {
    return { commit: false, reason: `ветка ${branch} основная - журналы коммитит оркестратор`, files };
  }
  return { commit: true, reason: '', files };
}

/** Сообщение коммита журналов: Conventional Commits со scope карточки. */
export function journalCommitMessage({ card, iteration }) {
  return `chore(${card}): журналы итерации ${iteration}`;
}
