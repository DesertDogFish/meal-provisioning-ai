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

import fs from 'node:fs';
import { readBoardCard } from '../guard/lib/board-source.mjs';
import { taskFileFromNote } from '../guard/rules/task-status.mjs';
import { execFileSync, execSync } from 'node:child_process';
import { BLOCKED_REASONS, BLOCKED_REASON_HINTS } from '../process/blocked-reasons.mjs';
import { parseModes, renderEnvironmentBlock, renderModeBlock } from '../process/brief-env.mjs';
import { checkFront } from '../process/port-ready.mjs';
import { COMMON_CONTRACT, MODE_RULES, renderRulesReportLine, renderSliceRulesBlock } from '../process/slice-rules.mjs';
import { parseAllowedFiles } from '../process/staged-scope.mjs';
import { loadProcessConfig } from '../session-settings.mjs';
import { calibrateCoefficients, estimateMinutes, parseCardEstimate } from '../guard/lib/estimate-calibration.mjs';
import { loadProcessBudget, processSettings } from '../guard/lib/process-budget.mjs';
import { parseRawRecords } from '../guard/lib/metrics-raw.mjs';
import { calibrationRecordsFromStore } from '../estimate.mjs';
import { parsePractices, selectPractices } from '../guard/lib/practices.mjs';
import { renderTheoryTemplate } from '../guard/lib/theories.mjs';
import { VERDICT_N } from '../guard/lib/hypothesis-machine.mjs';
import { isOpen, loadRegistry } from '../guard/lib/hypothesis-registry.mjs';
import { ROLES, composeBrief, getInsertions, getSoul } from '../role-soul.mjs';
import { resolveDbPath } from '../store/db.mjs';
import { openStore } from '../store/index.mjs';
import { checkTaskPaths, formatTaskPathProblems } from '../process/task-paths.mjs';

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
// Node-скрипты запускаем без shell: на Windows execSync идёт через cmd.exe, и таймаут
// убивал cmd, оставляя node жить (сирота держал процесс и каталог). execFileSync убивает сам node.
const shNode = (args, timeout = SH_TIMEOUT) => {
  try {
    return { ok: true, out: execFileSync(process.execPath, args, { encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'ignore'] }).trim() };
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
  const commitLine = branch && branch !== poolBranch
    ? `Не коммить в main: коммит в ветку ${branch} через slice.mjs commit.`
    : 'Не коммить в main: коммит в ветку кодера (не main) через slice.mjs commit.';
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
const skills = new Set(['skills/principles.md', 'skills/kanban-workflow.md']);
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

// гипотеза цикла: та, что ФАКТИЧЕСКИ ДВИЖЕТСЯ, а не первая по порядку реестра.
// Историческая ошибка: бралась первая открытая (H18, стоявшая 11 итераций), и агенты
// записывали наблюдения по гипотезе, которую никто не проверяет — данные копились не туда.
// Источник правды — scripts/hypotheses.mjs (он же считает n и «возраст» наблюдений).
let hypothesis = null;
let hypothesisWhy = '';
try {
  const hq = shNode(['scripts/hypotheses.mjs', '--json']);
  if (!hq.ok) throw new Error(hq.err || 'hypotheses.mjs не ответил');
  const h = JSON.parse(hq.out);
  const currentIter = h.lastIter || 0;
  // NEED — порог вердикта из hypothesis-machine (тот же, что в guard.mjs).
  const NEED = VERDICT_N;
  // ПРАВИЛО РАУНДА: каждый раунд проверяет НОВУЮ гипотезу, а не добивает одну и ту же.
  // Иначе H18 набирает наблюдения и получает вердикт, а остальные стоят непроверенными.
  // Нужны ещё наблюдения только тем, кто их уже набирает ПО ЗАКОНУ N (n<4). Среди них берём
  // ту, что дольше всех не проверялась (меньший lastObs), при равенстве — меньшее n:
  // так «недонабранная» получает шанс, а не остаётся хвостом навсегда.
  const openList = (h.open || []).filter((o) => ['движется', 'буксует', 'нет данных', 'новая'].includes(o.state));
  const incomplete = openList.filter((o) => (o.n || 0) < NEED);
  const pool = incomplete.length ? incomplete : openList;
  // Приоритет: давно не проверялась → меньше наблюдений → меньший номер.
  const pick = pool
    .map((o) => ({ ...o, last: o.lastObs ?? -1 }))
    .sort((a, b) => a.last - b.last || (a.n || 0) - (b.n || 0) || String(a.id).localeCompare(String(b.id)))[0];
  if (pick) {
    hypothesis = pick.id;
    const skipped = pool.filter((o) => o.id !== pick.id);
    hypothesisWhy = pick.lastObs === currentIter
      ? `новая в этом раунде: n=${pick.n}, но последнее наблюдение — текущая итерация ${currentIter} (ровесник); передай --hypothesis, чтобы выбрать иначе`
      : `новая в этом раунде: не проверялась ${pick.lastObs === -1 ? 'ни разу' : `с итерации ${pick.lastObs}`}, n=${pick.n}` +
        (skipped.length ? `; отложены (свежее проверены): ${skipped.map((s) => s.id).join(', ')}` : '');
  } else if ((h.stuck || []).length) {
    hypothesis = h.stuck[0];
    hypothesisWhy = 'ВНИМАНИЕ: движущихся нет, взята буксует — её давно никто не проверяет';
  } else if ((h.dead || []).length) {
    hypothesis = h.dead[0];
    hypothesisWhy = 'ВНИМАНИЕ: все открытые мёртвые — сначала дай им наблюдение';
  }
} catch {
  /* hypotheses.mjs недоступен — падаем на явный выбор ниже */
}
// явное указание оркестратора сильнее автоматики — но номер обязан существовать в реестре
// и быть ОТКРЫТЫМ: H84 (подтверждённая) больше не проезжает, как и H68 (номер до регистрации).
const explicit = arg('hypothesis');
if (explicit) {
  const row = loadRegistry().registry.find((r) => r.id === explicit);
  if (!row) {
    console.error(`гипотеза ${explicit} нет в реестре tasks/improvement-cycle.md — сначала зарегистрируй: node scripts/hypotheses.mjs add --text "…" --prediction "…"`);
    process.exit(3);
  }
  const statusText = String(row.status ?? '').trim();
  // isOpen — единая лексика открытых (проверяется / в проверке / ожидает-ci); «новая» — только что заведённая H.
  if (!isOpen(statusText) && !/^новая/i.test(statusText)) {
    console.error(`${explicit} не открыта (статус ${statusText || 'не указан'}) - выбери открытую или не передавай флаг, автоматика возьмёт движущуюся`);
    console.error('  посмотри: node scripts/hypotheses.mjs');
    process.exit(3);
  }
  hypothesis = explicit;
  hypothesisWhy = 'указана явно (--hypothesis)';
}
if (!hypothesis) {
  console.error('нет движущейся гипотезы и не передан --hypothesis: бриф без гипотезы цикла не собирается');
  console.error('  посмотри: node scripts/hypotheses.mjs');
  process.exit(3);
}

const inject = fs.readFileSync('scripts/inject-template.md', 'utf8');
const markers = [...inject.split('\n').filter((l) => /^\[[a-zа-я-]+\]/.test(l))];

/** Роль для Соула: явный --role сильнее, иначе по имени агента (coder-2n → coder). */
function soulRoleOf(agentName, explicitRole) {
  const explicit = String(explicitRole || '').trim().toLowerCase();
  if (ROLES.includes(explicit)) return explicit;
  const name = String(agentName || '').trim().toLowerCase();
  const match = [['coder', 'coder'], ['review', 'reviewer'], ['test', 'tester'], ['lead', 'orchestrator'], ['orch', 'orchestrator']]
    .find(([prefix]) => name.startsWith(prefix));
  return match ? match[1] : '';
}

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
 * Записи калибровки: store - источник правды, metrics-raw.jsonl - фолбэк, пока store не дал
 * ни одной пригодной записи (переходный период) или недоступен. Store нет - сразу файл.
 */
function calibrationRecords() {
  const dbFile = resolveDbPath();
  if (fs.existsSync(dbFile)) {
    let store;
    try {
      store = openStore({ file: dbFile });
      const records = calibrationRecordsFromStore(store);
      if (records.length) return records;
    } catch (e) {
      console.error(`калибровка: store не прочитан (${dbFile}): ${e?.message ?? e}`);
    } finally {
      store?.close();
    }
  }
  const raw = 'tasks/metrics-raw.jsonl';
  return parseRawRecords(fs.existsSync(raw) ? fs.readFileSync(raw, 'utf8') : '');
}

// Порядок в брифе задаёт composeBrief: Соул → вставки → инжект. Пустой Соул
// возвращает ровно прежний блок инжекта - вывод брифа не меняется.
const rolePrompt = readRolePrompt(soulRoleOf(agent, role));
const injectBlock = composeBrief({
  soul: rolePrompt.soul,
  insertions: rolePrompt.insertions,
  inject: `## Правила (обязательный инжект)\n${markers.map((m) => m.trim()).join('\n')}`,
});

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
  const ruleLines = inject.split('\n').filter((l) => /^\[[a-zа-я-]+\]/.test(l));
  console.log([
    'Инжект (--inject-only):',
    'Гипотеза цикла: ' + hypothesis,
    'Правила:',
    ...ruleLines.map((l) => '  ' + l),
    'Практики (docs/practices.md, выборка под карточку):',
    ...practiceLines.map((l) => '  ' + l),
    'Проверки: skills/testing.md (копируй команды, не изобретай)',
    'Не коммить в main: срез - в свою ветку кодера (node scripts/slice.mjs commit).',
  ].join('\n'));
  process.exit(0);
}

const taskFile = resolveTaskFile(card.note) || 'tasks/<файл>.md';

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
const frontVerdict = await checkFront();
const envBlock = renderEnvironmentBlock({ front: frontVerdict });
const cardEstimate = parseCardEstimate(card);
const calibratedLine = (() => {
  if (!cardEstimate) return '- оценка: не задана в полях complexity/estimateMinutes и в note карточки (spawn-guard не пропустит старт без оценки)';
  try {
    const records = calibrationRecords();
    const adj = estimateMinutes(cardEstimate.complexity, calibrateCoefficients(records, { window: processSettings(loadProcessBudget()).calibrationWindow }));
    return adj == null
      ? `- оценка: C${cardEstimate.complexity} · база ${cardEstimate.min} мин; калиброванного прогноза нет (нет истории)`
      : `- оценка: C${cardEstimate.complexity} · база ${cardEstimate.min} мин; скорректированный прогноз ${adj} мин (C×k по истории)`;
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
const brief = `сгенерировано brief.mjs
# Бриф: ${agent} (карточка ${cardId})${minimal ? ' · минимальный' : ''}

## Задание
${card.title}

Файл задачи: ${taskFile}

Правило: флейк не перезапускается «просто так» - причина и число повторов пишутся в e2e/flakes.json.
${card.note ? '\n' + card.note.split('\n').slice(1).join('\n').trim() : ''}

Гипотеза цикла: ${hypothesis}${hypothesisWhy ? ` (${hypothesisWhy})` : ''}

## Снимок фактов на ${nowIso} (снят машиной, не бери из текста выше)
- последний коммит кода: ${lastCommit}
- дерево: ${treeVerdict}
${calibratedLine}
${taskPathLine}

${envBlock}

${modeBlock}

${sliceBlock}

${injectBlock}

## Практики (docs/practices.md, выборка под карточку)
${practiceLines.join('\n')}

${minimal ? '' : `## Прочитать скилы (обязательно для этой карточки)\n${[...skills].map((s) => `- ${s}`).join('\n')}`}

${aegis.size ? '\n## Aegis-практики (если скилы доступны)\n' + [...aegis].map((a) => '- ' + a).join('\n') + '\n' : ''}
## Проверки
- стенд: \`node scripts/backend.mjs status\` (:8080); при ожидании читать \`node scripts/backend.mjs logs --tail 50\` и не ждать дольше 2 минут без лога
- фронт :5173: лог дев-сервера — вывод джобы \`Start frontend dev server\` (снять через job_output), отдельного файла нет
- код: \`npm run test\`, \`npm run typecheck:all\`, \`npx eslint\` по изменённым файлам
- typecheck своего среза: \`node scripts/typecheck-scope.mjs\` (не краснеть из-за чужих файлов; \`--all\` — весь проект)
- гейты паритета: \`node scripts/parity/full-diff.mjs --screen <slug>\` (фикстура 50 для экранов похода)
- интерактив по сценарию задачи (обязателен, если карточка меняет поведение UI)
- в конце: \`node scripts/polygon.mjs --reset\` → «эталон: ДА»

## Блокеры (этап blocked)
- ждёшь, перезапускаешь или разбираешься с окружением → запиши простой с причиной и минутами:
  \`node scripts/agent-timer.mjs stage --agent ${agent} --name blocked --reason <категория> --sec <секунды> --note "<что именно>"\`
- просто работал → ничего не пиши: blocked только про вынужденный простой.
- категории: ${blockedCategories}

## Отчёт
- что изменено (файл:строка), числа прогонов, что «не применимо»/«не проверял»
- теория для проверки (обязательный блок, стандарт ниже):
${renderTheoryTemplate().split('\n').map((l) => '  ' + l).join('\n')}
- ${renderRulesReportLine(modeValue)}
- этапы с минутами: \`node scripts/agent-timer.mjs stage --agent ${agent} --name <этап> --mode ${modeArg} --sec <секунды>\`

Не коммить в main: срез коммитится в свою ветку кодера (node scripts/slice.mjs commit); мерж/пуш - оркестратор.
`;

fs.writeFileSync(out, brief);
console.log(`бриф собран: ${out}`);
console.log(`скилов: ${skills.size} · маркеров инжекта: ${markers.length} · гипотеза ${hypothesis}`);
console.log('проверка: node scripts/spawn-guard.mjs --agent ' + agent + ' --card ' + cardId + ' --brief ' + out);
}
