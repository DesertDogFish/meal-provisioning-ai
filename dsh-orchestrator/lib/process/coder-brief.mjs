/**
 * k5966: контракт брифа кодера - кодер только код.
 *
 * Цель владельца (19.12): работник делает свою работу (код), обвязку делает бандл или
 * оркестратор. Кодер читает карточку, правит файлы, гоняет целевые тесты и присылает
 * короткий отчёт; коммит, мерж, пуш, guard, метрики/ретро, закрытие карточки и обновление
 * доски - обязанности оркестратора и бандла.
 *
 * Модуль один для всех генераторов брифа (flow-launch, brief.mjs, lite): строки контракта,
 * подбор команды тестов среза и проверка «процессных шагов в брифе кодера нет» - чтобы
 * правило не разъезжалось по копиям.
 *
 * k5967: выжимка карточки и размер брифа. Замер на k5967 (один и тот же хвост брифа):
 * было 2094 символа / 19 строк / ~698 токенов, стало 1022 / 16 / ~341 - в 2.05 раза
 * короче; 30 свежих карточек store - 1.61 раза в сумме (короткие note не режутся, у них
 * фиксированный хвост). Токены - оценка CHARS_PER_TOKEN: точного токенайзера в бандле нет.
 */

import { parseAllowedFiles } from './staged-scope.mjs';

/** Строка-маркер контракта: по ней тест и guard отличают бриф кодера. */
export const CODER_CONTRACT_MARKER = 'ничего не коммить';

/** Что кодеру делать вместо обвязки - одна строка на бриф (k5967: короче без потери смысла). */
export const CODER_NO_PROCESS_LINE =
  '- ничего не коммить, не мержить, не пушить, не вести журналы/метрики/доску: обвязку делает оркестратор.';

/** Что кодер присылает вместо отчёта стадий. */
export const CODER_REPORT_LINE =
  '- отчёт: файлы (файл:строка), тесты passed/failed, что не проверял - коротко, в ответе оркестратору.';

/** Границы работы кодера. */
export const CODER_BOUNDARY_LINE = '- границы: только свой worktree; чужие файлы не трогай.';

/**
 * Процессные шаги, которых в брифе кодера быть не должно: id, регэксп и кому шаг принадлежит.
 * Регэкспы целятся в команды/имена инструментов, а не в слова: строка контракта сама говорит
 * «не писать метрики/ретро» и не должна считаться нарушением.
 */
export const CODER_PROCESS_STEPS = Object.freeze([
  { id: 'slice-commit', re: /\bslice_commit\b|slice\.mjs\s+commit|scripts[\\/]slice\.mjs/i, hint: 'коммит среза - оркестратор' },
  { id: 'slice-merge', re: /\bslice_merge\b|slice\.mjs\s+(?:merge|finish|done)|integrate\.mjs/i, hint: 'мерж среза - оркестратор' },
  { id: 'git-push', re: /\bgit_push\b|\bgit\s+push\b/i, hint: 'пуш - оркестратор' },
  { id: 'git-commit', re: /\bgit\s+(?:commit|add)\b|--no-verify/i, hint: 'коммит - оркестратор' },
  { id: 'iteration-close', re: /iteration-close|iteration_close/i, hint: 'закрытие итерации - бандл/оркестратор' },
  { id: 'metrics', re: /metric\.mjs|metric_show|metrics-log\.md|retro-log\.md|metrics-raw\.jsonl/i, hint: 'метрики и ретро - бандл/оркестратор' },
  { id: 'guard', re: /guard\.mjs|guard_check|spawn-guard|--pre-commit|pre-commit/i, hint: 'guard - гейт оркестратора, не кодера' },
  { id: 'agent-timer', re: /agent-timer|stage_report/i, hint: 'замер этапов пишет бандл из событий сессии' },
  { id: 'board-writes', re: /\bcard_move\b|\bcard_status\b|\bcard_comment\b|\bflow_event\b|review_verdict|test_verdict/i, hint: 'записи доски - оркестратор' },
  { id: 'review-record', re: /review-record|reviews\.jsonl/i, hint: 'запись ревью - оркестратор' },
]);

/** Строки с этими метками считаются явной командой тестов среза, если в них есть команда. */
const EXPLICIT_TEST_LINE = /^\s*(?:Тесты(?:\s+среза)?|Проверки(?:\s+среза)?|Команда тестов)\s*:\s*(.+)$/gim;

/** Признак команды: исполняемый раннер, а не прозаическая фраза после «Проверки:». */
const COMMANDISH = /\b(?:npm|npx|node|mvn|cmd\.exe|docker|pytest|vitest|playwright|gradle|dotnet|go|cargo|make)\b/i;

/** Файловые группы среза -> минимальная команда их тестов (плейсхолдеры вместо имён). */
const FILE_COMMANDS = Object.freeze([
  { re: /^backend[\\/]|\.java$/i, command: "cd backend && mvn -B -o test -DforkCount=0 -Dtest='<затронутые классы>' -DfailIfNoSpecifiedTests=false" },
  { re: /^e2e\/|\.spec\.ts$/i, command: 'npm run test:e2e -- <спека>' },
  { re: /^src\/|^public\//i, command: 'npm run test -- <затронутые тесты>' },
  { re: /^dsh-orchestrator\//i, command: 'npm --prefix dsh-orchestrator test -- <тесты>' },
]);

const trimCommand = (value) => String(value ?? '').trim().replace(/^[\s`]+|[\s`.;,]+$/g, '').trim();
const uniq = (list) => [...new Set(list.filter(Boolean))];

/** Явные команды из строки/массива (--tests, testCommands): каждая непустая строка - команда. */
export function normalizeTestCommands(value) {
  if (value == null) return [];
  const parts = Array.isArray(value) ? value : String(value).split(/\r?\n/);
  return uniq(parts.map(trimCommand));
}

/** Команды из текста карточки: строки «Тесты/Проверки/Команда тестов: …», код-спаны важнее прозы. */
function explicitCommands(text) {
  const source = String(text ?? '');
  const out = [];
  for (const match of source.matchAll(EXPLICIT_TEST_LINE)) {
    const value = match[1].trim();
    const spans = [...value.matchAll(/`([^`]+)`/g)].map((span) => span[1]);
    if (spans.length) out.push(...spans);
    else if (COMMANDISH.test(value)) out.push(value);
  }
  return uniq(out.map(trimCommand));
}

/**
 * Команда(ы) тестов среза для брифа кодера.
 * Порядок: явный аргумент -> строки «Тесты/Проверки:» карточки или файла задачи ->
 * минимальная команда по файлам среза. Ничего не нашли - пусто: бриф честно скажет
 * «не заданы», а не выдумает чужой прогон.
 *
 * @param {{explicit?: string|string[], taskText?: string, card?: object|null, files?: string[]}} params
 * @returns {string[]}
 */
export function sliceTestCommands({ explicit = null, taskText = '', card = null, files = [] } = {}) {
  const given = normalizeTestCommands(explicit);
  if (given.length) return given;
  const text = [card?.note, card?.description, taskText].filter(Boolean).join('\n');
  const fromText = explicitCommands(text);
  if (fromText.length) return fromText;
  const list = (Array.isArray(files) ? files : []).map((file) => String(file ?? '').trim()).filter(Boolean);
  return uniq(FILE_COMMANDS.filter((group) => list.some((file) => group.re.test(file))).map((group) => group.command));
}

/** Строки «тесты среза» для брифа: команды или честное «не заданы». */
export function renderCoderTestLines(commands = []) {
  const list = normalizeTestCommands(commands);
  if (!list.length) return ['- тесты среза: не заданы в карточке - прогони целевые тесты изменённых файлов и укажи команду в отчёте'];
  return list.map((command) => '- тесты среза: ' + command);
}

/** Найти процессные шаги в тексте брифа: [{id, hint, line, text}] по каждому совпадению. */
export function processStepsInBrief(text = '') {
  const lines = String(text ?? '').split(/\r?\n/);
  const hits = [];
  for (const step of CODER_PROCESS_STEPS) {
    lines.forEach((line, index) => {
      if (step.re.test(line)) hits.push({ id: step.id, hint: step.hint, line: index + 1, text: line.trim() });
    });
  }
  return hits;
}

/**
 * Проблемы брифа кодера: обязательные блоки на месте и ни одного процессного шага.
 * Пустой массив - бриф соответствует контракту «кодер только код».
 *
 * @param {string} text текст брифа
 * @param {{requireTestCommand?: boolean}} options
 * @returns {string[]}
 */
export function coderBriefProblems(text, { requireTestCommand = true } = {}) {
  const source = String(text ?? '');
  const problems = [];
  if (!/^##\s+(?:Задание|Карточка)(?:\s|$)/m.test(source)) problems.push('в брифе кодера нет блока «## Задание» или «## Карточка»');
  if (!/чужие файлы/i.test(source)) problems.push('в брифе кодера нет границы «чужие файлы не трогай»');
  if (requireTestCommand && !/тесты среза:/i.test(source)) problems.push('в брифе кодера нет строки «тесты среза:»');
  if (!new RegExp(CODER_CONTRACT_MARKER, 'i').test(source)) problems.push('в брифе кодера нет контракта «ничего не коммить»');
  if (!/отчёт/i.test(source)) problems.push('в брифе кодера нет строки про отчёт');
  for (const hit of processStepsInBrief(source)) {
    problems.push('процессный шаг ' + hit.id + ' (' + hit.hint + ') в строке ' + hit.line + ': «' + hit.text + '»');
  }
  return problems;
}

// ---------------------------------------------------------------------------
// k5967: сжатая выжимка карточки и размер брифа.
// ---------------------------------------------------------------------------

/** Порог, ниже которого note уже выжимка: короткую карточку не режем вслепую. */
export const CARD_DIGEST_MIN_CHARS = 400;

/** Потолок fallback-выжимки для неразмеченной карточки: огромный note не должен раздувать бриф. */
export const CARD_DIGEST_MAX_CHARS = 4000;

/** Оценка токенов по символам: кириллица плотнее латиницы, 3 символа на токен - оценка сверху. */
export const CHARS_PER_TOKEN = 3;

/**
 * Размер текста брифа: символы, байты UTF-8, строки, слова и оценка токенов.
 * Точного токенайзера в бандле нет, поэтому токены - оценка (CHARS_PER_TOKEN).
 */
export function briefSize(text) {
  const value = String(text ?? '');
  return {
    chars: value.length,
    bytes: Buffer.byteLength(value, 'utf8'),
    lines: value ? value.split('\n').length : 0,
    words: value ? value.split(/\s+/).filter(Boolean).length : 0,
    approxTokens: Math.ceil(value.length / CHARS_PER_TOKEN),
  };
}

/** Путь с каталогами и расширением: lib/services/flow-launch.mjs, backend/src/main/java/A.java. */
const FILE_PATH = /(?<![\w:/.-])((?:[\w.@+-]+\/)+[\w.@+-]+\.[a-z][a-z0-9]{0,9})(?![\w/])/gi;

/** Голое имя файла в код-спане: \`dates.test.ts\`. */
const TICKED_FILE = /`([\w.@+-]+\.[a-z][a-z0-9]{0,9})`/gi;

/** Не файлы среза: служебные каталоги, архив задач и lock-файлы. */
const NOT_SLICE_FILE = /^(?:node_modules|\.git|tmp|tasks)\/|^(?:package-lock\.json|pnpm-lock\.yaml)$/i;

/**
 * Файлы, о которых говорит текст карточки: явные «файлы:» плюс пути и имена в код-спанах.
 * Это список для строки «файлы среза» брифа и для подбора команды тестов; URL и служебные
 * каталоги отбрасываются, порядок - как в тексте, дубли убраны.
 */
export function mentionedFiles(text, { limit = 8 } = {}) {
  const source = String(text ?? '');
  const candidates = [...parseAllowedFiles(source)];
  for (const match of source.matchAll(FILE_PATH)) candidates.push(match[1]);
  for (const match of source.matchAll(TICKED_FILE)) candidates.push(match[1]);
  const seen = new Set();
  const files = [];
  for (const candidate of candidates) {
    const file = String(candidate).replace(/^\.\//, '').replace(/[.,;:]+$/, '');
    if (!file || NOT_SLICE_FILE.test(file) || seen.has(file)) continue;
    seen.add(file);
    files.push(file);
    if (files.length >= limit) break;
  }
  return files;
}

/** Метки разделов, которые бриф кодера оставляет целиком: задание и его приёмка. */
const KEEP_SECTION = /^(?:цел|критери|ограничени|границ|запрет|правил|файл|тест|проверк|требован|dod|definition of done|итог|не\s|нельзя)/i;

/** Метки контекста и плана: целиком кодеру не нужны - полная карточка открывается card_show. */
const DROP_SECTION = /^(?:факт|проблем|идея|причин|принцип|состав|сделано|декомпозиц|задач|оценк|контекст|истори|гипотез|решени|план|что сделать)/i;

/** Известные метки разделов: по ним note режется на секции (незнакомое - обычный текст). */
const SECTION_LABELS = Object.freeze([
  'Definition of Done', 'Что не делать', 'Ограничения', 'Декомпозиция', 'Требования',
  'Проверки', 'Границы', 'Критерий', 'Запрещено', 'Не трогать', 'Не делать', 'Запреты',
  'Правила', 'Решение', 'Причина', 'Принцип', 'Состав', 'Сделано', 'Задачи', 'Оценка',
  'Гипотеза', 'Контекст', 'История', 'Проблема', 'Нельзя', 'Факты', 'Файлы', 'Тесты',
  'Цель', 'Идея', 'План', 'Что сделать', 'DoD', 'Итог', 'Факт',
]);

const escapeRe = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LABEL_ALT = SECTION_LABELS.map(escapeRe).sort((a, b) => b.length - a.length).join('|');

/** Хвост метки до двоеточия: «(владелец, 19.12)», «приёмки», «среза» - до трёх слов. */
const LABEL_SUFFIX = '(?:\\s*(?:\\([^)\\n]*\\)|[\\wА-Яа-яЁё-]+)){0,3}';

/**
 * Перенос перед меткой внутри строки: «… 30 мин. Критерий: …» -> две строки.
 * Только капитализированная метка с необязательными скобками: иначе «4) тесты на …:»
 * из прозы разрежет секцию на ложную. Слова-хвосты («приёмки») - только в начале строки.
 */
const INLINE_LABEL = new RegExp('([^\\n])([ \\t]+)(?=(?:' + LABEL_ALT + ')(?:\\s*\\([^)\\n]*\\))?\\s*:)', 'g');

/** Строка-начало секции: метка, хвост до двоеточия, тело. */
const SECTION_LINE = new RegExp('^\\s*(' + LABEL_ALT + ')(' + LABEL_SUFFIX + ')?\\s*:\\s*(.*)$', 'i');

/** Хвост «Оценка C2 · 45 мин» - метаданные, а не часть критерия. */
const ESTIMATE_TAIL = /\s*Оценка\s+C\d[^\n]*$/i;

/** note без ярлыка на файл задачи («Задача: tasks/x.md») и с нормальными переводами строк. */
function normalizeCardNote(note) {
  return String(note ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/^\s*Задача\s*:\s*\S+\.md\s*$/gim, '')
    .trim();
}

/** note -> секции [{label, paren, body}]; строки «Задача: tasks/x.md» выкидываются как ярлык. */
function cardSections(note) {
  const source = normalizeCardNote(note);
  if (!source) return [];
  const sections = [];
  for (const raw of source.replace(INLINE_LABEL, '$1\n').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const match = line.match(SECTION_LINE);
    if (match) {
      sections.push({ label: match[1], paren: (match[2] ?? '').trim(), body: match[3].trim() });
    } else if (sections.length) {
      const last = sections[sections.length - 1];
      last.body = last.body ? last.body + '\n' + line : line;
    } else {
      sections.push({ label: '', paren: '', body: line });
    }
  }
  return sections;
}

/**
 * k5967: сжатая выжимка карточки для брифа кодера.
 *
 * Целиком остаются цель, критерий, ограничения/границы, файлы, тесты и проверки - это
 * задание и его приёмка. Контекст (факты, проблема, идея, причина, принцип), план (задачи,
 * декомпозиция, решение) и оценка убираются: полная карточка открывается card_show, а
 * кодеру нужен контракт, а не история решения. Короткий note не режется (он уже выжимка),
 * а note без опознанных секций возвращается как есть - терять задание вслепую нельзя.
 *
 * @param {{card?: object|null, id?: string, title?: string, note?: string, maxChars?: number}} params
 * @returns {{heading: string, body: string, text: string, dropped: string[]}}
 */
export function cardBriefDigest({ card = null, id = '', title = '', note = '', maxChars = CARD_DIGEST_MAX_CHARS } = {}) {
  const cardId = String(id || card?.id || '').trim();
  const cardTitle = String(title || card?.title || '').trim();
  const source = normalizeCardNote(note ?? card?.note ?? '');
  const heading = '## Задание' + (cardId ? ' (' + cardId + ')' : '');
  const clip = (value) => {
    const text = String(value ?? '');
    if (!(maxChars > 0) || text.length <= maxChars) return text;
    return text.slice(0, maxChars - 1).trimEnd() + '…';
  };
  if (!source) {
    const body = cardTitle;
    return { heading, body, text: [heading, body].filter(Boolean).join('\n'), dropped: [] };
  }
  if (source.length <= CARD_DIGEST_MIN_CHARS) {
    // Короткая карточка - уже выжимка: заголовок плюс note целиком, без потерь.
    const body = [cardTitle, clip(source)].filter(Boolean).join('\n\n');
    return { heading, body, text: heading + '\n' + body, dropped: [] };
  }
  const kept = [];
  const dropped = [];
  let hasGoal = false;
  for (const section of cardSections(source)) {
    if (!section.label) {
      if (section.body) kept.push(section.body);
      continue;
    }
    if (!KEEP_SECTION.test(section.label) && DROP_SECTION.test(section.label)) {
      dropped.push(section.label);
      continue;
    }
    if (/^цел/i.test(section.label)) hasGoal = true;
    kept.push(section.label + (section.paren ? ' ' + section.paren : '') + ': ' + section.body);
  }
  let body = kept.map((part) => part.replace(ESTIMATE_TAIL, '').trim()).filter(Boolean).join('\n\n');
  if (!body) {
    body = clip(source);
  } else {
    if (!hasGoal && cardTitle) body = cardTitle + '\n\n' + body;
    if (dropped.length) {
      body += '\n\nПолное описание - в карточке ' + (cardId || 'доски') + ' (card_show): сжато '
        + uniq(dropped.map((label) => label.toLowerCase())).join(', ') + '.';
    }
  }
  return { heading, body, text: heading + '\n' + body, dropped: uniq(dropped) };
}

