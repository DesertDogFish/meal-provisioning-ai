// Флоу карточки: план → апрув → реализация → отчёт → тесты → готово.
//
//   node scripts/flow.mjs start   --card k1717 --agent coder-x      # запрос плана (печатает текст для агента)
//   node scripts/flow.mjs plan    --card k1717 --file tmp/plan.md   # план сдан (проверяется на полноту)
//   node scripts/flow.mjs approve --card k1717                     # апрув плана (печатает запрос на реализацию)
//   node scripts/flow.mjs report  --card k1717 --file tmp/report.md # отчёт реализации (печатает запрос на тесты)
//   node scripts/flow.mjs tests   --card k1717 --file tmp/tests.md  # отчёт по тестам → готово
//   node scripts/flow.mjs status  --card k1717
//   … любая команда этапа с --force-reason "почему"                  # обход порядка: причина в журнал
//
// Зачем скрипт: порядок шагов и требования к плану/тестам не должны зависеть от памяти оркестратора.
// Порядок этапов проверяет машина состояний (k5272): повтор и прыжок через этап отклоняются.
// Состояние лежит в tmp/flow/<card>.json ГЛАВНОГО checkout (не коммитится: это рабочий журнал,
// а не документ): один журнал на все worktree, иначе вердикт зависит от того, откуда запустили.

import fs from 'node:fs';
import path from 'node:path';

import { readBoardSourceSafe } from './lib/board-source.mjs';
import { modeOfCard } from './lib/flow-mode.mjs';
import { mergeFlowState, parseReviews, phaseRank, reconstructFlowState } from './lib/flow-state.mjs';
import { mainCheckoutRoot } from './lib/session-files.mjs';

// Доска - актуальный источник (store), как у brief/dispatch/guard: архивный .dsh-kanban.json
// в рантайме не читается (AGENTS.md «Доска живёт в store»).
const boardRead = readBoardSourceSafe();
const board = boardRead.board;
// Уровень карточки решается только по store: пустая доска-bootstrap - это «неизвестно»,
// а не «low» (раньше нечитаемая доска тоже давала консервативный high в cardHigh).
const boardError = boardRead.source === 'store'
  ? ''
  : [boardRead.storeError, ...(boardRead.problems ?? [])].filter(Boolean).join('; ') || `доска не из store (${boardRead.source}: ${boardRead.path})`;
const boardCard = (id) => (board?.cards ?? []).find((c) => c && c.id === id) ?? null;

/**
 * Режим работы по карточке (решение владельца 11.12.2026):
 *   lite  — P3/однофайловая косметика (радиус, отступ, формат текста, название теста): без плана;
 *   quick — очевидный баг, который воспроизводится тестом: без плана, «воспроизвёл → фикс → GREEN»;
 *   full  — крупное/рискованное (деньги, миграции, данные владельца, несколько файлов, гейт паритета).
 */
function modeOf(cardId) {
  return modeOfCard(boardCard(cardId));
}

const argv = process.argv.slice(2);
if (['start', 'plan', 'approve', 'report', 'tests', 'review'].includes(argv[0]) && !argv.includes('--card')) {
  console.error('нужен --card <id>');
  process.exit(2);
}
const cmd = argv[0] || 'status';
const arg = (n, d = '') => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};

const card = arg('card');
if (!card) {
  console.error('нужно --card <id>');
  process.exit(2);
}
// Журнал флоу - собственность оркестратора: главный checkout, а не tmp/flow текущего worktree.
const DIR = path.join(mainCheckoutRoot(process.cwd()), 'tmp', 'flow');
// тип карточки: у бага тест пишется вместе с фиксом (red→green), отдельной фазы тестов нет
const cardType = (() => {
  const c = boardCard(card);
  const label = String(c?.label || '').toLowerCase();
  const text = ((c?.title || '') + ' ' + (c?.note || '')).toLowerCase();
  return label.includes('bug') || /баг|дефект|не снимается|не работает|теряется|врёт/.test(text) ? 'bug' : 'feature';
})();
// store хранит приоритет как P0..P3 (миграция: high→P0, medium→P1, low→P2): medium+ = P0/P1.
const HIGH_PRIORITIES = new Set(['p0', 'p1']);
const cardHigh = (() => {
  if (boardError) return true;
  return HIGH_PRIORITIES.has(String(boardCard(card)?.priority || '').toLowerCase());
})();
const FILE = path.join(DIR, card + '.json');
fs.mkdirSync(DIR, { recursive: true });

const readState = () => {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return null;
  }
};
const writeState = (s) => fs.writeFileSync(FILE, JSON.stringify(s, null, 2) + '\n');
const now = () => new Date().toISOString();
const fail = (msg) => {
  console.error('НЕЛЬЗЯ: ' + msg);
  process.exit(1);
};
const readFile = (f) => {
  if (!f) fail('нужен --file с планом/отчётом: скрипт проверяет содержание, а не «прислал планом»');
  if (!fs.existsSync(f)) fail('нет файла ' + f);
  const text = fs.readFileSync(f, 'utf8');
  if (text.trim().length < 80) fail('файл ' + f + ' слишком короткий для плана/отчёта');
  return text;
};

/**
 * process-14.12: план — не «файл на 80 символов». Проверяем содержание и при апруве
 * перечитываем файл: иначе план можно подменить/удалить между plan и approve.
 */
function validatePlan(file) {
  const text = readFile(file);
  const required = [
    [/(?:^|\n)\s*(?:#{1,6}\s*)?(?:\*\*)?0[.)\-:]?\s*(?:\*\*)?[^\n]*(?:вердикт|уже сделано|сделано)/i, 'пункт 0 «вердикт: уже сделано?»'],
    [/файл/i, 'какие файлы изменишь'],
    [/шаг|план|порядок/i, 'шаги реализации'],
    [/риск/i, 'риски'],
    [/проверк|гейт|typecheck|eslint/i, 'какие команды проверок'],
    [/проблем|наблюда|где в коде|причин/i, 'в чём проблема и где в коде'],
    [/до\s*после|сценар|результат|убедишься/i, 'как убедишься, что проблема решена'],
  ];
  const missing = required.filter(([re]) => !re.test(text)).map(([, m]) => m);
  if (missing.length) fail('в плане нет: ' + missing.join(', '));
  return text;
}

const PLAN_RULES = `Требования к плану (пришли его файлом и жди апрува, код НЕ пиши).
В плане ты думаешь ТОЛЬКО о проблеме и её решении. Про тесты не пиши вообще: их ты получишь отдельным
запросом после реализации.
0. Вердикт: УЖЕ СДЕЛАНО? Сначала сверь задачу с кодом и тестами (git log -S по ключевому символу, прогон существующих тестов): если работа уже влита - план нулевой (записать результаты в файл задачи и закрыть), а не переписывать влитое.
1. В чём проблема: что наблюдается, где в коде (файл:строка), почему так происходит.
2. Что изменишь: точные файлы и что в каждом.
3. Шаги решения по порядку, с наблюдаемым результатом после каждого (что станет видно/работать иначе).
4. Риски: что может сломаться (данные, миграция, гонка, чужие экраны) и как ты это увидишь.
5. Как убедишься, что проблема решена: конкретные сценарии, числа, до/после (без написания тестов).
Требования к коду (они же останутся в силе, когда я дам апрув):
- skills/coding-rules.md R1-R12: слои и границы, один владелец источника правды, без дублей логики, any запрещён, циклов импортов нет.
- Пиши инкрементально, не трогай чужие незакоммиченные файлы, не коммить.
- Данные: только полигон 37; походы владельца 1 и 2 — чтение.`;

const CODE_RULES = `Апрув плана получен. Реализуй ПЛАН, не расширяя его. Сначала прочитай skills/coding-rules.md (R1-R12).
Правила кодинга (обязательны, в отчёте подтверди их или назови отклонения с причиной):
1. Один владелец источника правды: не дублируй правило (если mergePolicy уже есть — используй его, не пиши второй).
2. Слои и границы как в проекте: UI не лезет в БД, sync не импортирует UI (циклы запрещены).
3. Типы без any (allowlist не расширяй), без as-кастов для обхода ошибок.
4. Функция/файл не разрастаются сверх лимитов R8; выноси хелперы.
5. Инкрементально сохраняй файлы; не трогай чужие незакоммиченные файлы. Перед сдачей в Review закоммить срез в СВОЮ ветку (не main/pool.branch): node scripts/slice.mjs commit --card <id> --agent <имя>. Пуш и мерж - оркестратор.
6. Перед гейтами проверь стенд (:5173 и :8080), иначе красный гейт врёт о коде.
Отчёт: файл:строка по каждому изменению, числа прогонов (тесты/гейты), «не применимо»/«не проверял» с причиной.`;

const TEST_RULES = `Реализация принята.
(Это не баг: у карточки-бага тест пишется вместе с фиксом, отдельной фазы тестов нет.) Теперь ТЕСТЫ (сначала прочитай skills/testing.md и skills/test-task.md) (только тесты, код не переписывай, кроме случаев, когда тест открыл баг — тогда red→green).
Правила тестов (обязательны):
2. Проверяй ПОВЕДЕНИЕ/DOM и инварианты, а не состояние хука и не константы.
3. Фабрики и именованные константы вместо магических id/чисел; никаких «голых» строк в тесте.
4. Обязательные кейсы для этой задачи: границы (пусто/одно/много), гонка/повторное действие, миграция старой базы, чужие данные не тронуты.
5. Тесты не должны писать в походы владельца: только полигон 37 или свой временный поход, который удаляется в finally.
6. Прогоны с числами: точечные файлы, полный npm run test, typecheck:all. В конце полигон в эталон.`;

let state = readState();

// Журнал общий: относительный путь в нём - от главного checkout, новые записи - абсолютные.
const journalFile = (f) => (f ? path.resolve(mainCheckoutRoot(process.cwd()), f) : f);
const taskText = () => {
  const m = String(boardCard(card)?.note || '').match(/tasks\/((?:done\/[0-9-]+\/)?[A-Za-z0-9_.-]+\.md)/);
  if (!m) return '';
  try {
    return fs.readFileSync('tasks/' + m[1], 'utf8');
  } catch {
    return '';
  }
};
const reviewsText = () => {
  try {
    return fs.readFileSync('tasks/reviews.jsonl', 'utf8');
  } catch {
    return '';
  }
};
// Кэш - не источник: если артефакты ему противоречат, команда говорит об этом до записи, а не молча.
const durableRaw = reconstructFlowState({ card, boardCard: boardCard(card), reviews: parseReviews(reviewsText()), taskText: taskText() });
const durableNow = mergeFlowState(durableRaw, state);
// P-5 (k4553): кэш - производное от артефактов, поэтому перед командой он синхронизируется.
// start/plan не трогаем: durable plan_approved неотличим от «план ещё пишется»
// (mergeFlowState, flow-state.mjs:117-118), и синхронизация запретила бы сдачу плана.
// Синхронизация - только вперёд и только по неоднозначным фазам In Progress:
// review/done решает кэш точнее (approve может не сходиться по коммиту), start/plan - как выше.
const AUTO_SYNC_PHASES = new Set(['plan_approved', 'implemented']);
const forward = phaseRank(durableRaw.phase) > phaseRank(state?.phase);
if (forward && AUTO_SYNC_PHASES.has(durableRaw.phase) && !['start', 'plan'].includes(cmd)) {
  const before = state?.phase ?? 'нет';
  state = { ...(state ?? {}), card, phase: durableRaw.phase, updatedAt: now() };
  writeState(state);
  console.error(`кэш синхронизирован: ${before} → ${durableRaw.phase} (артефакты: ${(durableRaw.evidence ?? []).join(', ') || durableRaw.phase})`);
} else if (durableNow.cacheStale) {
  console.error(`КЭШ ОТСТАЛ: кэш=${state?.phase ?? 'нет'}, артефакты=${durableNow.phase}; фаза карточки - из артефактов, синхронизировать вручную: node scripts/flow.mjs status --sync (${FILE})`);
}

/**
 * k5272: явная машина состояний флоу:
 *   none → started → plan → approved → reported → tested (→ review → done).
 * Этапы идут строго по порядку; номер этапа - часть отказа. Повтор этапа запрещён всегда,
 * прыжок через этап - только с --force-reason, и причина пишется в этот же журнал (FILE),
 * а не в новый файл.
 */
const STAGE_ORDER = ['start', 'plan', 'approve', 'report', 'tests', 'review'];
const STAGE_META = {
  start: { label: 'старт', usage: 'start --card ' + card + ' --agent <имя>' },
  plan: { label: 'план', usage: 'plan --card ' + card + ' --file <план>' },
  approve: { label: 'апрув плана', usage: 'approve --card ' + card },
  report: { label: 'отчёт реализации', usage: 'report --card ' + card + ' --file <отчёт>' },
  tests: { label: 'тесты', usage: 'tests --card ' + card + ' --file <отчёт по тестам>' },
  review: { label: 'ревью', usage: 'review --card ' + card + ' --commit <sha>' },
};
// фаза журнала → достигнутый этап; неизвестная фаза = «флоу не начат»
const PHASE_STAGE = {
  plan_requested: 0, reproduce: 0, code_only: 0,
  plan_submitted: 1,
  plan_approved: 2,
  implemented: 3,
  review: 4,
  done: 5,
};
const cardMode = () => state?.mode || modeOf(card);
const reachedStage = () => (state && Number.isInteger(PHASE_STAGE[state.phase]) ? PHASE_STAGE[state.phase] : -1);
const stageName = (i) => `${STAGE_META[STAGE_ORDER[i]].label} (этап ${i + 1} из ${STAGE_ORDER.length})`;

/** Ворота порядка: отказ на повтор и на прыжок; --force-reason разрешает прыжок и пишется в журнал. */
function stageGate(stage) {
  const target = STAGE_ORDER.indexOf(stage);
  const reached = reachedStage();
  if (reached >= target) {
    fail(`этап уже пройден: ${stageName(target)} - флоу уже в фазе ${state.phase}`);
  }
  // lite/quick/micro обходятся без плана и апрува (решение владельца): отчёт сразу после старта.
  const skipsPlan = ['lite', 'quick', 'micro'].includes(cardMode()) && reached <= 0;
  const required = stage === 'report' && skipsPlan ? 0 : target - 1;
  if (required <= reached) return;
  const reason = String(arg('force-reason') || '').trim();
  if (!reason) {
    fail(`прыжок через этап: ${stageName(target)} - сначала ${stageName(required)}: node scripts/flow.mjs ${STAGE_META[STAGE_ORDER[required]].usage}`);
  }
  state = { ...(state ?? { card }), forced: [...(state?.forced ?? []), { at: now(), stage, from: state?.phase ?? 'none', reason }] };
  writeState(state);
  console.error(`ОБХОД: ${stageName(target)} без ${stageName(required)} - причина "${reason}" записана в ${FILE}`);
}

if (cmd === 'start') {
  stageGate('start');
  const agent = arg('agent', 'coder');
  const mode = cardMode();
  if (mode === 'lite' || mode === 'quick' || mode === 'micro') {
    // без плана: micro - код с файлом задачи/замером/ретро, quick - RED→GREEN, lite - код
    writeState({ card, agent, phase: mode === 'quick' ? 'reproduce' : 'code_only', mode, updatedAt: now() });
    if (mode === 'micro') {
      console.log(`# MICRO-РЕЖИМ · карточка ${card} · 1-2 файла: план и апрув не нужны`);
      console.log('Обязательно: файл задачи + замер (agent-timer) + одна строка ретро при закрытии. Тесты и guard сохраняются.');
    } else if (mode === 'lite') {
      console.log(`# ЛЁГКИЙ РЕЖИМ · карточка ${card} · план не нужен (P3/однофайловая)`);
      console.log('Сделай правку сразу, дешёвые проверки: typecheck + один гейт затронутого экрана + замер до/после. Отчёт — файлом, с числами «было → стало».');
    } else {
      console.log(`# БЫСТРЫЙ РЕЖИМ · карточка ${card} · это баг: план не нужен`);
      console.log('Сначала ВОСПРОИЗВЕДИ баг падающим тестом (RED), потом фикс до GREEN. Покажи оба прогона в отчёте.');
    }
    console.log(`\nКод: ${CODE_RULES}`);
    console.log(`\nКогда готово: node scripts/flow.mjs report --card ${card} --file <отчёт>`);
    process.exit(0);
  }
  writeState({ card, agent, phase: 'plan_requested', mode, updatedAt: now() });
  console.log(`# Запрос плана · карточка ${card} · агент ${agent} · режим ${mode}\n`);
  console.log(PLAN_RULES);
  console.log(`\nКогда план готов: сохрани его в файл и пришли путь. Следующая команда: node scripts/flow.mjs plan --card ${card} --file <файл>`);
} else if (cmd === 'plan') {
  // план не обязателен в quick-режиме (баг идёт RED → GREEN), но если агент его прислал — принимаем
  stageGate('plan');
  const file = arg('file');
  validatePlan(file);
  writeState({ ...state, phase: 'plan_submitted', planFile: path.resolve(file), updatedAt: now() });
  console.log(`план ${file} принят к рассмотрению. Апрув: node scripts/flow.mjs approve --card ${card}`);
} else if (cmd === 'approve') {
  stageGate('approve');
  if (state.planFile) validatePlan(journalFile(state.planFile));
  writeState({ ...state, phase: 'plan_approved', approvedAt: now(), updatedAt: now() });
  console.log(`# Апрув плана · карточка ${card} · можно кодить\n`);
  console.log(CODE_RULES);
  console.log(`\nКогда реализация готова: node scripts/flow.mjs report --card ${card} --file <отчёт>`);
} else if (cmd === 'report') {
  stageGate('report');
  const file = arg('file');
  const text = readFile(file);
  const numbers = (text.match(/\b\d+\b/g) || []).length;
  if (numbers < 3) fail('в отчёте нет чисел прогонов (тесты/гейты) — не принимаю');
  if (/не применимо|не проверял/i.test(text) === false && /гейт/i.test(text)) {
    console.log('замечание: в отчёте нет строки «не применимо»/«не проверял» — уточни в тестах');
  }
  writeState({ ...state, phase: 'implemented', reportFile: path.resolve(file), updatedAt: now() });
  if (cardType === 'bug') {
    const hasRedGreen = /red|падал|failed/i.test(text) && /green|прош[её]л|passed/i.test(text);
    if (!hasRedGreen) {
      console.log('замечание: для бага в отчёте не видно red→green (падал до, прошёл после) — уточни в тестах');
    }
    writeState({ ...state, phase: 'done', reportFile: path.resolve(file), testsInsideFix: true, finishedAt: now(), updatedAt: now() });
    console.log(`# ГОТОВО (баг): фикс и тест сданы вместе · карточка ${card}`);
    console.log('Отдельная фаза тестов для бага не нужна: баг закрывается тестом в самой реализации.');
    console.log('Дальше: доложить владельцу и закоммитить принятое.');
  } else {
    console.log(`# Отчёт реализации принят · запрос ТЕСТОВ · карточка ${card}\n`);
    console.log(TEST_RULES);
    console.log(`\nКогда тесты готовы: node scripts/flow.mjs tests --card ${card} --file <отчёт по тестам>`);
  }
} else if (cmd === 'tests') {
  if (cardType === 'bug') fail('у карточки-бага нет фазы тестов: тест сдаётся вместе с фиксом (red→green)');
  if (boardError) fail('доска не читается, уровень карточки неизвестен: ' + boardError);
  stageGate('tests');
  const file = arg('file');
  const text = readFile(file);
  const checks = [
    [/pass|прош|зелен|ok/i, 'результат прогонов'],
    [/\d+/, 'числа прогонов'],
  ];
  const missing = checks.filter(([re]) => !re.test(text)).map(([, m]) => m);
  if (missing.length) fail('в отчёте по тестам нет: ' + missing.join(', '));
  if (cardHigh) {
    writeState({ ...state, phase: 'review', testsFile: path.resolve(file), reviewCommit: arg('commit') || state.reviewCommit || null, updatedAt: now() });
    console.log(`# Тесты приняты · карточка ${card} medium+: нужен независимый ревьюер\n`);
    console.log(`Снимок для ревью: node scripts/review-checkout.mjs create --card ${card} --commit ${state.reviewCommit || '<sha>'} --reviewer <кто> --from <worktree кодера>`);
    console.log(`Вердикт пишет ревьюер: node scripts/review-record.mjs --card ${card} --reviewer <кто> --verdict approve|block --notes "..." --commit <sha> [--review-dir <снимок>]`);
    console.log(`Когда approve записан: node scripts/flow.mjs review --card ${card}`);
  } else {
    writeState({ ...state, phase: 'done', testsFile: path.resolve(file), finishedAt: now(), updatedAt: now() });
    console.log(`# ГОТОВО: карточка ${card} прошла план → реализацию → тесты.\nДальше: доложить владельцу и закоммитить принятое.`);
  }
} else if (cmd === 'review') {
  stageGate('review');
  const want = arg('commit') || state.reviewCommit;
  if (!want) fail('нет commit ревьюемого среза: передай --commit <sha> или сдай тесты с --commit');
  let approved = false;
  try {
    for (const line of fs.readFileSync('tasks/reviews.jsonl', 'utf8').split('\n')) {
      const t = line.trim();
      if (!t) continue;
      try { const r = JSON.parse(t); if (r.verdict === 'approve' && r.card === card && r.commit === want) approved = true; } catch { /* битая строка не ломает проверку */ }
    }
  } catch { /* нет лога ревью */ }
  if (!approved) fail('нет approve-записи независимого ревью: node scripts/review-record.mjs --card ' + card + ' --reviewer <кто> --verdict approve --commit <sha>');
  writeState({ ...state, phase: 'done', reviewedAt: now(), finishedAt: now(), updatedAt: now() });
  console.log(`# ГОТОВО: карточка ${card} прошла план → реализацию → тесты → ревью.\nДальше: доложить владельцу и закоммитить принятое.`);
} else if (cmd === 'status') {
  // Без кэша фаза реконструируется; с кэшем он уточняет, но не откатывает durable-веху.
  // --sync: явная запись кэша из артефактов (когда автосинхронизация неуместна).
  if (argv.includes('--sync')) {
    const before = state?.phase ?? 'нет';
    writeState({ ...(state ?? {}), card, phase: durableRaw.phase, updatedAt: now() });
    console.log(`кэш синхронизирован: ${before} → ${durableRaw.phase}`);
  }
  console.log(JSON.stringify(durableNow, null, 2));
} else {
  console.log('использование: start | plan | approve | report | tests | review | status (см. шапку файла)');
}
