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
 */

/** Строка-маркер контракта: по ней тест и guard отличают бриф кодера. */
export const CODER_CONTRACT_MARKER = 'ничего не коммить';

/** Что кодеру делать вместо обвязки - одна строка на бриф. */
export const CODER_NO_PROCESS_LINE =
  '- ничего не коммить, не мержить, не пушить, не писать журналы/метрики/ретро, не закрывать карточку: обвязку делает оркестратор.';

/** Что кодер присылает вместо отчёта стадий. */
export const CODER_REPORT_LINE =
  '- отчёт: файлы (файл:строка), числа тестов passed/failed, что «не проверял» - коротко, без записи журналов.';

/** Границы работы кодера. */
export const CODER_BOUNDARY_LINE = '- границы: работай только в своём worktree; чужие файлы не трогай.';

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
