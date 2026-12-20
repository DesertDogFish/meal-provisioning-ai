// k5807: генератор брифа переехал в пакет; scripts/brief.mjs - тонкий реэкспорт.
// Генератор брифа сабагента: собирает обязательный инжект + скилы под тип карточки.
//
//   node scripts/brief.mjs --card k1651 --agent coder-x [--role coder|reviewer] [--out tmp/brief-coder-x.md] [--inject-only]
//
// --inject-only: только компактный блок инжекта, без git-снимка (чисто файловая операция).
//
// Зачем: правила и лучшие практики лежат в skills/*.md, но агент их не читает, если их нет
// в брифе. Список «что приложить» раньше держался в моей голове и выпадал. Теперь он выводится
// из типа карточки и проверяется spawn-guard.
//
// Тип определяется по метке карточки и по названию/файлу задачи.
// k5966: бриф кодера - короткий «только код»: карточка, границы, тесты среза и отчёт;
// процессные шаги (коммит/мерж/guard/журналы) остаются оркестратору и бандлу.

import fs from 'node:fs';
import { readBoardCard } from '../guard/lib/board-source.mjs';
import { taskFileFromNote } from '../guard/rules/task-status.mjs';
import { execSync } from 'node:child_process';
import { BLOCKED_REASONS, BLOCKED_REASON_HINTS } from '../process/blocked-reasons.mjs';
import { parseModes, renderEnvironmentBlock, renderModeBlock } from '../process/brief-env.mjs';
import { checkFront } from '../process/port-ready.mjs';
import { COMMON_CONTRACT, MODE_RULES, renderRulesReportLine, renderSliceRulesBlock } from '../process/slice-rules.mjs';
import { parseAllowedFiles } from '../process/staged-scope.mjs';
import {
  CODER_BOUNDARY_LINE, CODER_NO_PROCESS_LINE, CODER_REPORT_LINE, briefSize, cardBriefDigest,
  renderCoderTestLines, sliceTestCommands,
} from '../process/coder-brief.mjs';
import { craftRoleOf, renderRoleCraftLines } from '../process/role-craft.mjs';
import { loadProcessConfig } from '../session-settings.mjs';
import { DEFAULT_WINDOW, calibrateCoefficients, calibrationWindowOf, parseCardEstimate, predictFor } from '../guard/lib/estimate-calibration.mjs';
import { calibrationRecordsFromStore } from '../estimate.mjs';
import { parsePractices, selectPractices } from '../guard/lib/practices.mjs';
import { composeBrief, getInsertions, getSoul, soulRoleOf } from '../role-soul.mjs';
import { loadInjectSource } from './inject-source.mjs';

import { resolveDbPath } from '../store/db.mjs';
import { openStore } from '../store/index.mjs';
import { checkTaskPaths, formatTaskPathProblems } from '../process/task-paths.mjs';
import { isCliEntry } from '../cli-entry.mjs';

let argv = [];
const arg = (n, d = '') => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};

/**
 * Путь файла задачи из note карточки. Закрытые файлы переносятся в tasks/done/<месяц>/, а note
 * может ещё указывать на старый tasks/<файл>.md: ищем файл в архиве по имени, свежий месяц первым.
 * Нет нигде - возвращаем исходный путь, чтобы вызывающий сказал «файла нет на диске» честно.
 */
function resolveTaskFile(note) {
  const ref = taskFileFromNote(note);
  if (!ref || fs.existsSync(ref)) return ref;
  const [, base, ...rest] = ref.split('/');
  if (rest.length) return ref;
  try {
    const month = fs.readdirSync('tasks/done').sort().reverse().find((m) => fs.existsSync(`tasks/done/${m}/${base}`));
    if (month) return `tasks/done/${month}/${base}`;
  } catch { /* tasks/done нет - путь остаётся исходным */ }
  return ref;
}

/** CLI брифа: тот же порядок, что у scripts/brief.mjs; argv - аргументы без имени процесса. */
export async function main(cliArgs = process.argv.slice(2)) {
argv = cliArgs;
const cardId = arg('card');
const agent = arg('agent', 'subagent');
const role = arg('role', '').toLowerCase();
const out = arg('out', `tmp/brief-${agent}.md`);
const injectOnly = argv.includes('--inject-only');
const lite = argv.includes('--lite');
// Любая внешняя команда в брифе (git, node-скрипты) ограничена по времени:
// зависший процесс не должен держать генератор.
const SH_TIMEOUT = 10000;
const timeoutErr = (e, timeout) => {
  const timedOut = Boolean(e && (e.killed || e.signal === 'SIGTERM' || e.code === 'ETIMEDOUT'));
  return timedOut ? `таймаут ${timeout} мс` : (e && e.code) || 'ошибка';
};
const sh = (cmd, timeout = SH_TIMEOUT) => {
  try {
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- dev-скрипт: команды - git/node из констант, timeout задан
    return { ok: true, out: execSync(cmd, { encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'ignore'] }).trim() };
  } catch (e) {
    return { ok: false, out: '', err: timeoutErr(e, timeout) };
  }
};
// k4400: lite-поток для простых не-UI задач - бриф без карточки, доски, гипотез,
// инжекта и практик. Состав ровно один: задание, файлы, правила кодинга текстом.
if (lite) {
  const liteCfg = loadProcessConfig()?.liteWork;
  if (liteCfg?.enabled !== true) {
    console.error('liteWork выключен: включи liteWork.enabled в store (setting_change) или используй обычный бриф с карточкой');
    process.exit(3);
  }
  // k5809: карточка даёт задание и файлы, но бриф остаётся лайтовым и карточку не называет.
  let liteCard = null;
  let taskFileText = '';
  if (cardId) {
    const { card } = readBoardCard(cardId);
    if (!card) {
      console.error(`карточки ${cardId} нет в доске`);
      process.exit(2);
    }
    liteCard = card;
    const taskRel = resolveTaskFile(card.note) || '';
    if (taskRel && fs.existsSync(taskRel)) taskFileText = fs.readFileSync(taskRel, 'utf8');
    else if (taskRel) console.error(`предупреждение: файла задачи нет на диске (${taskRel}) - бриф по note карточки`);
  }
  const hideCard = (text) => cardId
    ? text.replace(new RegExp('\\b' + cardId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'g'), '…')
    : text;
  const cardText = liteCard
    ? [liteCard.title, String(liteCard.note ?? '').replace(/^Задача:.*$/m, '').trim()].filter(Boolean).join('\n\n')
    : '';
  const taskText = hideCard(arg('task-text').trim() || cardText);
  if (taskText.length < 20) {
    console.error('нужен --task-text "<текст задания>" (≥20 символов) или карточка с описанием (--card)');
    process.exit(2);
  }
  const files = arg('files').split(',').map((f) => f.trim()).filter(Boolean);
  if (!files.length) files.push(...parseAllowedFiles(taskFileText));
  if (!files.length) {
    console.error('нужен --files "a.mjs,b.mjs" - файлы среза через запятую (или файл задачи карточки со строкой «файлы:»)');
    process.exit(2);
  }
  const linesRaw = arg('lines');
  if (linesRaw !== '' && (!Number.isInteger(Number(linesRaw)) || Number(linesRaw) < 0)) {
    console.error('--lines должен быть неотрицательным целым числом строк');
    process.exit(2);
  }
  const lines = linesRaw === '' ? 'не указано' : String(Number(linesRaw));
  const poolBranch = loadProcessConfig()?.pool?.branch || 'main';
  const currentBranch = sh('git branch --show-current');
  const branch = arg('branch') || (currentBranch.ok ? currentBranch.out : '');
  // k5966: кодер только код - коммит/мерж/журналы делает оркестратор, бриф не толкает его к обвязке.
  const commitLine = 'Ничего не коммить: пришли отчёт (файлы, тесты) - коммит, мерж и журналы делает оркестратор.';
  const branchLine = branch && branch !== poolBranch ? `Ветка среза: ${branch} (не main).` : '';
  const ruleLines = [...COMMON_CONTRACT, ...MODE_RULES.code].map((r) => `- ${r.id}. ${r.text}`).join('\n');
  const liteBrief = [
    'сгенерировано brief.mjs',
    `# Бриф: ${agent} · lite${cardId ? '' : ' (без карточки)'}`,
    '',
    '## Задание',
    taskText,
    '',
    '## Файлы среза',
    `Файлы среза: ${files.length} · строк: ${lines}`,
    ...files.map((f) => '- ' + f),
    '',
    '## Правила кодинга',
    ruleLines,
    '',
    '- границы: чужие файлы не трогай.',
    ...(branchLine ? [branchLine] : []),
    commitLine,
    '',
  ].join('\n');
  fs.writeFileSync(out, liteBrief);
  console.log(`lite-бриф собран: ${out} (${cardId ? `карточка ${cardId}, ` : ''}файлов ${files.length}, строк ${lines}; без гипотез и практик)`);
  process.exit(0);
}

if (!cardId) {
  console.error('нужно --card <id>');
  process.exit(2);
}

const { card, source: cardSource, path: cardSourcePath } = readBoardCard(cardId);
if (!card) {
  console.error(`карточки ${cardId} нет в доске (${cardSource}: ${cardSourcePath})`);
  process.exit(2);
}

const text = `${card.title} ${card.note || ''}`.toLowerCase();
const label = (card.label || '').toLowerCase();

/** Скилы, которые обязательны для этого типа карточки. */
// coding-rules, testing и test-task сюда НЕ входят: они выдаются в фазах кода и тестов
const isReviewer = /^review/i.test(role) || /^review/i.test(agent);
// k5966: кодер - отдельный короткий бриф «только код»; у ревьюера/тестировщика остаётся прежний.
const isCoder = !isReviewer && (role === 'coder' || (!role && /^coder/i.test(agent)));
// k5969: ремесло роли из бандла; неизвестная роль (probe/subagent) - без блока.
const craftRole = craftRoleOf(role) || craftRoleOf(agent);
const craftLines = renderRoleCraftLines(craftRole);
const skills = new Set(['skills/principles.md']);
if (!isCoder) skills.add('skills/kanban-workflow.md');
if (label.includes('mock-port') || /перенос|макет|паритет/.test(text)) {
  if (isReviewer) skills.add('skills/port-review.md');
  skills.add('skills/port-mock.md');
  skills.add('skills/design-parity.md');
}
if (label.includes('bug') || /баг|дефект|не работает|теряется|врёт/.test(text)) skills.add('skills/fix-bug.md');
if (/миграц|схема бд|flyway|таблиц/.test(text)) skills.add('skills/migrations.md');
if (/док|докум|readme|архитектур/.test(text)) skills.add('skills/docs-sync.md');
if (/поход|каталог|деньг|цена|чек|mock|auth|полигон/.test(text)) skills.add('skills/domain-rules.md');
// Aegis-практики: внешние скилы метод-пака, подсказка по типу карточки.
const aegis = new Set();
if (label.includes('bug') || /баг|дефект|не работает|теряется|врёт|падает/.test(text)) aegis.add('systematic-debugging');
if (/план|декомпоз|срез|экранов|несколько поведений/.test(text)) aegis.add('writing-plans');
if (/guard|spawn-guard|гейт|ревью|review/.test(text)) aegis.add('requesting-code-review');
if (/поток|субагент|пул|worktree|параллел/.test(text)) aegis.add('subagent-driven-development');
// Кодеру из Aegis остаётся только техническая отладка: планы/ревью/оркестрация - не его работа.
if (isCoder) for (const processSkill of ['writing-plans', 'requesting-code-review', 'subagent-driven-development']) aegis.delete(processSkill);

// k5902: роль/Соул/вставки/инжект - из store; файловый шаблон только fallback в inject-source.
const soulRole = soulRoleOf(agent, role);
const taskFile = resolveTaskFile(card.note) || 'tasks/<файл>.md';
const taskTextForInject = taskFile.startsWith('tasks/') && !taskFile.includes('<') && fs.existsSync(taskFile)
  ? fs.readFileSync(taskFile, 'utf8')
  : '';
const injectSource = loadInjectSource({
  role: soulRole,
  cardId,
  card,
  taskText: taskTextForInject,
  note: card.note || '',
});

// k5966: команда тестов среза - явный --tests, строка «Тесты/Проверки:» карточки/задачи
// или минимальный прогон по файлам среза; ничего не нашли - честное «не заданы».
const testCommands = sliceTestCommands({
  explicit: arg('tests'),
  taskText: taskTextForInject,
  card,
  files: parseAllowedFiles(taskTextForInject + '\n' + (card.note ?? '')),
});


/**
 * Соул владельца и вставки оркестратора из хранилища. БД ещё нет (свежий checkout) -
 * пусто: бриф не должен падать из-за настроек, которых не существует.
 */
function readRolePrompt(roleName) {
  if (!roleName) return { soul: '', insertions: [] };
  const file = resolveDbPath();
  if (!fs.existsSync(file)) return { soul: '', insertions: [] };
  let store;
  try {
    store = openStore({ file });
    return { soul: getSoul(store, roleName), insertions: getInsertions(store, roleName) };
  } catch (e) {
    console.error(`Соул роли ${roleName} не прочитан (${file}): ${e?.message ?? e}`);
    return { soul: '', insertions: [] };
  } finally {
    store?.close();
  }
}

/**
 * Записи и окно калибровки: store - источник правды и единственный владелец настройки окна
 * (experiments.calibrationWindow, по умолчанию 180). Файл metrics-raw.jsonl рантайм не
 * читает (k5887): это рендер/экспорт, хвост переносится в store командой agent-timer import.
 */
function calibrationInput() {
  const dbFile = resolveDbPath();
  if (!fs.existsSync(dbFile)) return { records: [], window: DEFAULT_WINDOW };
  let store;
  try {
    store = openStore({ file: dbFile });
    return {
      records: calibrationRecordsFromStore(store),
      window: calibrationWindowOf(store, DEFAULT_WINDOW),
    };
  } catch (e) {
    console.error(`калибровка: store не прочитан (${dbFile}): ${e?.message ?? e}`);
    return { records: [], window: DEFAULT_WINDOW };
  } finally {
    store?.close();
  }
}

// Порядок в брифе задаёт composeBrief: Соул → вставки → инжект. Пустой Соул
// возвращает ровно прежний блок инжекта - вывод брифа не меняется.
const rolePrompt = readRolePrompt(soulRole);
const injectBlock = composeBrief({
  soul: rolePrompt.soul,
  insertions: rolePrompt.insertions,
  inject: `## Правила (обязательный инжект)\n${injectSource.text}`,
});
const observationsBlock = injectSource.observations?.length
  ? `\n\n## Наблюдения карточки (сигналы/замеры)\n${injectSource.observations.join('\n')}`
  : '';

const practiceLines = (() => {
  try {
    if (!fs.existsSync('docs/practices.md')) return ['- (docs/practices.md нет — практик не инжектится)'];
    const text = [card.title, card.note].filter(Boolean).join(' ');
    const tags = ['process'];
    if (/backend|бэкенд|spring|java|api\b/i.test(text)) tags.push('backend');
    if (/фронт|frontend|ui\b|экран|react|css|вёрст/i.test(text)) tags.push('frontend');
    if (/тест|баг|bug|фикс|fix/i.test(text)) tags.push('tests');
    const picked = selectPractices(parsePractices(fs.readFileSync('docs/practices.md', 'utf8')).active, tags, 10);
    return picked.length ? picked.map((p) => `- [${p.tag}] ${p.text}`) : ['- (активных практик под карточку не нашлось)'];
  } catch { return ['- (docs/practices.md не разобран — открой файл сам)']; }
})();

if (injectOnly) {
  const ruleLines = injectSource.text.split('\n').filter((l) => /^\[/.test(l));
  console.log([
    'Инжект (--inject-only):',
    'Правила:',
    ...ruleLines.map((l) => '  ' + l),
    ...(injectSource.observations?.length ? ['Наблюдения карточки:', ...injectSource.observations.map((l) => '  ' + l)] : []),
    'Практики (docs/practices.md, выборка под карточку):',
    ...practiceLines.map((l) => '  ' + l),
    ...(isCoder
      ? [...renderCoderTestLines(testCommands), CODER_NO_PROCESS_LINE]
      : ['Проверки: skills/testing.md (копируй команды, не изобретай)', 'Не коммить в main: срез - в свою ветку кодера (node scripts/slice.mjs commit).']),
  ].join('\n'));
  process.exit(0);
}

// k4892: пути из «файлы:» задачи сверяются с диском до запуска потока - опечатку
// (dsh-orchestrator/ вместо skills/dsh-orchestrator/) видно в брифе, а не у кодера.
const taskPathLine = (() => {
  const taskRel = taskFile.startsWith('tasks/') && !taskFile.includes('<') ? taskFile : '';
  if (!taskRel) return '- пути «файлы:»: не проверялись (у карточки нет пути к файлу задачи)';
  if (!fs.existsSync(taskRel)) return `- пути «файлы:»: файла задачи нет на диске (${taskRel})`;
  try {
    const { checked, problems } = checkTaskPaths(fs.readFileSync(taskRel, 'utf8'));
    if (!problems.length) return `- пути «файлы:»: ${checked.length} на месте`;
    return [`- пути «файлы:»: НЕ на диске ${problems.length} из ${checked.length}:`, ...formatTaskPathProblems(problems, { taskFile: taskRel }).map((l) => '  ' + l)].join('\n');
  } catch (e) {
    return `- пути «файлы:»: не проверены (${e?.message ?? e})`;
  }
})();

// ---- снимок фактов на момент сборки брифа (H16/H20): воркер не должен выяснять это сам.
// Историческая ошибка: бриф утверждал «3 файла / 329 KB», реально было «8 / 358», и воркер
// потратил лишний прогон coverage на выяснение. Снимок снимается машиной здесь и сейчас.
// Важно: если снимок снять НЕ УДАЛОСЬ (EPERM песочницы, нет git), пишем «не определено»,
// а не правдоподобное «чистое дерево» — иначе бриф будет врать убедительнее, чем молчать.
const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 16);
const commitQ = sh('git log -1 --format="%h %s" -- src backend e2e');
const lastCommit = !commitQ.ok ? `не определено (${commitQ.err}: shell не смог вызвать git)` : commitQ.out || 'нет коммитов кода';
// k5966: кодера не гоняем по процессным пробам (стенд/порт) - ему нужен только код.
const frontVerdict = isCoder ? null : await checkFront();
const envBlock = isCoder ? '' : renderEnvironmentBlock({ front: frontVerdict });
const cardEstimate = parseCardEstimate(card);
const calibratedLine = (() => {
  if (!cardEstimate) return '- оценка: не задана в полях complexity/estimateMinutes карточки' + (isCoder ? '' : ' (spawn-guard не пропустит старт без оценки)');
  try {
    const input = calibrationInput();
    const calibration = calibrateCoefficients(input.records, { window: input.window });
    const prediction = predictFor(cardEstimate.complexity, {
      model: card.model || null,
      kind: card.type || null,
      role: isReviewer ? 'reviewer' : 'coder',
      lite: card.lite ?? (Array.isArray(card.modes) && card.modes.includes('lite') ? true : null),
    }, calibration);
    if (prediction.minutes == null) {
      return `- оценка: C${cardEstimate.complexity} · база ${cardEstimate.min} мин; прогноз: нет истории (${prediction.source ?? 'мало данных'}) — интервала нет, база как есть`;
    }
    return `- оценка: C${cardEstimate.complexity} · база ${cardEstimate.min} мин; P50 ${prediction.minutes} мин · P80 ${prediction.p80} мин · 80%-й интервал [${prediction.p10}; ${prediction.p90}] мин · k=${prediction.k} · доверие: ${prediction.trust} · n=${prediction.n} · группа: ${prediction.group ?? '—'}`
      + `\n- правило прогноза: если работа подходит к P80 (${prediction.p80} мин) — остановись, переоцени остаток и сообщи оркестратору, а не «дотягивай» молча; C5 оценивается спайком и дочерними C1–C4.`;
  } catch {
    return `- оценка: C${cardEstimate.complexity} · база ${cardEstimate.min} мин; калибровка недоступна`;
  }
})();
const modeValue = arg('mode', '');
const modeUnknown = parseModes(modeValue).unknown;
if (modeUnknown.length) console.error('предупреждение: неизвестные режимы ' + modeUnknown.join(', ') + ' - считаю code');
const modeBlock = renderModeBlock(modeValue);
const modeArg = parseModes(modeValue).modes.join(',');
const sliceBlock = renderSliceRulesBlock(modeValue);
const dirtyQ = sh('git status --porcelain=v1');
let treeVerdict;
if (!dirtyQ.ok) {
  treeVerdict = `состояние не определено (${dirtyQ.err}) — проверь сам: git status --porcelain`;
} else {
  // «??» — неотслеживаемый файл: у агента в работе это самый частый статус. Без него
  // бриф писал «чистое дерево», хотя рядом лежали свежие правки другого потока.
  const dirtyCode = dirtyQ.out.split('\n').filter((l) => /^ ?[AMDRU?].*(src|backend|e2e|scripts)\//.test(l)).length;
  const dirtyTasks = dirtyQ.out.split('\n').filter((l) => /tasks\//.test(l)).length;
  treeVerdict = dirtyCode === 0
    ? 'чистое дерево'
    : `ГРЯЗНОЕ дерево: ${dirtyCode} файлов кода и ${dirtyTasks} файлов tasks/ не закоммичено — если это не твои правки, дерево принадлежит другому агенту, не трогай их и пиши только в свои файлы`;
}

const minimal = argv.includes('--minimal');
// Категории простоев: список приходит из одной точки правды (scripts/blocked-reasons.mjs),
// чтобы бриф и валидация agent-timer не разъезжались.
const blockedCategories = BLOCKED_REASONS.map((r) => `\`${r}\` (${BLOCKED_REASON_HINTS[r]})`).join(', ');
// k5966: хвост брифа кодера - тесты среза и отчёт, без процессной обвязки.
// k5967: одна строка на смысл, без повтора правил отчёта из режимов.
const coderTail = isCoder
  ? [
      CODER_BOUNDARY_LINE,
      '## Тесты среза',
      ...renderCoderTestLines(testCommands),
      '',
      '## Отчёт',
      CODER_REPORT_LINE,
      CODER_NO_PROCESS_LINE,
    ].join('\n')
  : [
      '## Проверки',
      '- стенд: `node scripts/backend.mjs status` (:8080); при ожидании читать `node scripts/backend.mjs logs --tail 50` и не ждать дольше 2 минут без лога',
      '- фронт :5173: лог дев-сервера — вывод джобы `Start frontend dev server` (снять через job_output), отдельного файла нет',
      '- код: `npm run test`, `npm run typecheck:all`, `npx eslint` по изменённым файлам',
      '- typecheck своего среза: `node scripts/typecheck-scope.mjs` (не краснеть из-за чужих файлов; `--all` — весь проект)',
      '- гейты паритета: `node scripts/parity/full-diff.mjs --screen <slug>` (фикстура 50 для экранов похода)',
      '- интерактив по сценарию задачи (обязателен, если карточка меняет поведение UI)',
      '- в конце: `node scripts/polygon.mjs --reset` → «эталон: ДА»',
      '',
      '## Блокеры (этап blocked)',
      '- ждёшь, перезапускаешь или разбираешься с окружением → запиши простой с причиной и минутами:',
      `  \`node scripts/agent-timer.mjs stage --agent ${agent} --name blocked --reason <категория> --sec <секунды> --note "<что именно>"\``,
      '- просто работал → ничего не пиши: blocked только про вынужденный простой.',
      '- категории: ' + blockedCategories,
      '',
      '## Отчёт',
      '- что изменено (файл:строка), числа прогонов, что «не применимо»/«не проверял»',
      '- ' + renderRulesReportLine(modeValue),
      `- этапы с минутами: именованные этапы (study/implement/tests/gates/interactive/report) пишутся автоматически из session-событий (hooks); явно — \`stage_report\` (card, stage, sec) или \`node scripts/agent-timer.mjs stage --agent ${agent} --name <этап> --mode ${modeArg} --sec <секунды>\` — только если автоматических этапов нет или нужно уточнить (не дублируй их); замер только с \`other\` — work_unknown и в калибровку k не входит`,
      '',
      'Не коммить в main: срез коммитится в свою ветку кодера (node scripts/slice.mjs commit); мерж/пуш - оркестратор.',
    ].join('\n');

// k5967: кодер получает сжатую выжимку карточки вместо note целиком и без процессных
// блоков (снимок фактов, калибровка, пути задачи, Aegis, правила режимов): их ведёт
// оркестратор. Ревьюер и тестировщик получают прежний полный бриф.
const coderTask = isCoder
  ? cardBriefDigest({ card, id: cardId, title: card.title, note: card.note || '' }).body
  : '';
const taskBlock = isCoder
  ? coderTask
  : [
      card.title,
      '',
      `Файл задачи: ${taskFile}`,
      '',
      'Правило: флейк не перезапускается «просто так» - причина и число повторов пишутся в e2e/flakes.json.',
      card.note ? '\n' + card.note.split('\n').slice(1).join('\n').trim() : '',
    ].join('\n');

const brief = `сгенерировано brief.mjs
# Бриф: ${agent} (карточка ${cardId})${minimal ? ' · минимальный' : ''}

## Задание
${taskBlock}
${isCoder ? '' : `
## Снимок фактов на ${nowIso} (снят машиной, не бери из текста выше)
- последний коммит кода: ${lastCommit}
- дерево: ${treeVerdict}
${calibratedLine}
${taskPathLine}

${envBlock}

${modeBlock}

${sliceBlock}`}

${injectBlock}${isCoder ? '' : observationsBlock}

## Практики (docs/practices.md, выборка под карточку)
${practiceLines.join('\n')}
${craftLines.length ? '\n' + craftLines.join('\n') : ''}

${minimal ? '' : `## ${isCoder ? 'Проектные скилы (по нужде: процесс бандл не пересказывает)' : 'Прочитать скилы (обязательно для этой карточки)'}\n${[...skills].map((s) => `- ${s}`).join('\n')}`}
${isCoder ? '' : `
${aegis.size ? '\n## Aegis-практики (если скилы доступны)\n' + [...aegis].map((a) => '- ' + a).join('\n') + '\n' : ''}`}
${coderTail}
`;

fs.writeFileSync(out, brief);
const size = briefSize(brief);
console.log(`бриф собран: ${out} · ${size.chars} символов · ${size.lines} строк · ~${size.approxTokens} токенов`);
console.log(`скилов: ${skills.size} · маркеров инжекта: ${injectSource.markers.length} · инжект: ${injectSource.source}`);

console.log('проверка: node scripts/spawn-guard.mjs --agent ' + agent + ' --card ' + cardId + ' --brief ' + out);
}

if (isCliEntry(import.meta.url)) await main();
