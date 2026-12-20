/**
 * process-14.12: единый реестр настроек процесса — все значения разом, с источниками.
 *
 * Раньше каждая настройка жила в своём файле/константе, а guard местами держал
 * собственные хардкоды тех же чисел (лимит Done 15, флейки 5/20, stale 15…).
 * Теперь: значения — в scripts/process-budget.json / scripts/process-config.json (pool, workers) /
 * *-budget.json, константы — в владеющих либах,
 * а этот модуль собирает их одним списком: buildSettingsRows (чистая, для тестов
 * и дашборда) и collectSettings (чтение файлов, для CLI/guard-api/дашборда).
 * Текущие значения не меняет — только показывает то, что уже действует.
 */
import fs from 'node:fs';

import { loadProcessBudget, processBudgetFile, processBudgetLabel, processSettings } from './process-budget.mjs';
import { POOL_FILE, maxWorkersOf, parsePool, poolUnits } from './coder-pool.mjs';
import { gateConfig, loadProcessConfig, poolConfig, workerSettingsConfig } from '../../session-settings.mjs';
import { unpushedMainMinutesOf } from '../../push-gate.mjs';
import { DEADLINE_ROUNDS, HYPOTHESIS_STALE_AFTER, VERDICT_N } from './hypothesis-machine.mjs';
import { PRACTICES_MAX_ACTIVE, PRACTICES_MAX_KB } from './practices.mjs';
import { DEFAULT_PROCESS_WIP_LIMIT } from './process-card.mjs';
import { reviewSettingsOf } from './review-first.mjs';
import { DEFAULT_REVIEW_MIN_LINES } from './review-policy.mjs';
import { FLAKE_MAX, FLAKE_WINDOW } from './flakes-counter.mjs';
import { projectFs } from '../context.mjs';
import { productFile, productRel } from '../../runtime-paths.mjs';
// Значения бандла передаёт вызывающий (bundle-size.mjs — CLI-модуль верхнего уровня,
// либа его не импортирует: иначе фикстуры без bundle-size.mjs падают на импорте).

export const WORKER_SETTINGS_FILE = 'tmp/worker-settings.json';

/** Русская форма числа: 1 кодер, 2 кодера, 5 кодеров. */
const plural = (n, one, few, many) => {
  const m10 = n % 10; const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};

/**
 * k4576: заметка пула не хранится в конфиге руками, а выводится из pool.models -
 * смена модели или количества сразу меняет текст. Штука модели = 1 кодер + 1 ревьюер.
 */
export function poolNote(pool = null) {
  const units = poolUnits(pool ?? {});
  if (!units.length) return 'пул не объявлен: models пуст (store → pool.models)';
  const total = units.reduce((n, u) => n + u.count, 0);
  // size пула - это WIP по maxWorkers (k4662/k4670), а не число слотов.
  const wip = Number.isInteger(pool?.size) ? pool.size : total;
  const parts = units.map((u) => {
    const mw = maxWorkersOf(u);
    return `${u.count} × ${u.model} (${u.supportsImages ? 'картинки' : 'без картинок'}${mw !== u.count ? `, кодеров ${mw}` : ''})`;
  });
  const wipNote = wip !== total ? ` · WIP кодеров: ${wip}` : '';
  return `пул: ${parts.join(' + ')} = ${total} ${plural(total, 'кодер', 'кодера', 'кодеров')} и ${total} ${plural(total, 'ревьюер', 'ревьюера', 'ревьюеров')}${wipNote}`;
}

const GUARD_SETTING_META = [
  ['doneLimit', 'потолок карточек в Done (история, не очередь)'],
  ['staleMin', 'минут без движения — замер считается зависшим, слот свободен'],
  ['blockedMin', 'минут blocked в итерации — нужна причина по каждому'],
  ['treeDirtyMax', 'незакоммиченных файлов кода в рабочем дереве'],
  ['quarantineMaxDays', 'дней свежести записи в карантине флейков e2e'],
  ['finishedWithoutMetricMin', 'минут после финиша без строки метрики — журналы замерли'],
  ['flakesWindow', 'итераций в окне счётчика флейков'],
  ['flakesMax', 'открытых флейков (e2e/flakes.json) — новая работа блокируется (кроме починки флейков)'],
  ['rotationRounds', 'последних итераций в окне ротации гипотез'],
  ['reviewPeriod', 'каждые N итераций — большое ретро, вердикты и ревизия инжекта'],
  ['journalKeepIterations', 'сколько последних итераций журналы держат в живом файле (остальное — rotate-journal в архив)'],
  ['feedbackWindow', 'итераций без исхода у открытого совета агента — дальше гейт красный'],
  ['feedbackOpenMax', 'открытых советов агентов — больше блокирует итерацию'],
  ['practicesCandidateWindow', 'итераций, сколько кандидат практик может ждать подъёма; старше — guard красный'],
];

/**
 * Чистая сборка строк реестра. Входы — уже прочитанные значения источников;
 * выход: [{ group, key, value, source, description }].
 */
export function buildSettingsRows({
  budget = {}, budgetPresent = false,
  budgetLabel = 'process-budget.json', productLabel = (name) => name,
  poolInfo = null, workerSettings = null, workerSettingsPresent = false,
  poolSource = POOL_FILE, workerSource = WORKER_SETTINGS_FILE,
  gateSettings = null, gateSource = 'store → gates',
  liteWork = null, liteWorkSource = 'store → liteWork',
  reviewMinLines = null,
  lintBudgets = {}, depBudgets = {}, dupBudget = {}, coverageModules = {},
  jacocoMinimum = null, vitestLines = null, bundleBaseline = null, bundleLimitFactor = 1.05,
} = {}) {
  const rows = [];
  const push = (group, key, value, source, description) => rows.push({ group, key, value, source, description });
  const productSource = (name) => productLabel(name);
  const bs = budgetPresent ? budgetLabel : budgetLabel + ' (нет файла — дефолты process-budget.mjs)';

  const g = 'Процесс (guard)';
  push(g, 'injectKb', budget.injectKb ?? null, bs, 'потолок размера инжект-секции брифа, КБ');
  push(g, 'injectBlocks', budget.injectBlocks ?? null, bs, 'потолок блоков инжекта в брифе');
  push(g, 'injectHypotheses', budget.injectHypotheses ?? null, bs, 'потолок H-ID в строке инжекта');
  for (const [p, kb] of Object.entries(budget.journalKb ?? {})) {
    push(g, 'journalKb:' + p, kb, bs, 'потолок размера журнала, КБ (ротация по месяцам)');
  }
  const settings = processSettings(budget);
  for (const [key, description] of GUARD_SETTING_META) {
    push(g, key, settings[key], budgetPresent && key in budget ? bs : 'дефолт process-budget.mjs', description);
  }
  if (!(budgetPresent && budget.flakesWindow != null)) {
    push(g, 'flakesDefaultWindow', FLAKE_WINDOW, 'дефолт flakes-counter.mjs', 'окно счётчика, если process-budget.json не задаёт flakesWindow');
  }
  if (!(budgetPresent && budget.flakesMax != null)) {
    push(g, 'flakesDefaultMax', FLAKE_MAX, 'дефолт flakes-counter.mjs', 'лимит флейков, если process-budget.json не задаёт flakesMax');
  }

  const pg = 'Пул кодеров';
  const pool = poolInfo?.pool ?? null;
  if (pool) {
    const ps = poolInfo.declared ? poolSource : poolSource + ' (не объявлен — дефолт coder-pool.mjs)';
    push(pg, 'pool.size', pool.size, ps, 'сумма maxWorkers по моделям (предел задаёт владелец настройкой, потолка платформы нет)');
    push(pg, 'pool.reviewer', pool.reviewer, ps, 'ревьюеров: одна штука модели = 1 кодер + 1 ревьюер');
    push(pg, 'pool.maxWorkers', poolUnits(pool).reduce((n, u) => n + maxWorkersOf(u), 0), ps, 'сумма maxWorkers по моделям: потолок кодеров каждой модели (0 - модель только для ревью; дефолт = count)');
    push(pg, 'pool.branch', pool.branch || 'main', ps, 'ветка цикла: сюда мерж, пуш и CI');
    push(pg, 'pool.members', pool.members.join(', ') || '—', ps, 'слоты пула по именам');
    if (pool.modelsForm === 'units') {
      for (const u of poolUnits(pool)) {
        const mw = maxWorkersOf(u);
        push(pg, 'pool.models:' + u.model, '×' + u.count + (mw !== u.count ? ' · maxWorkers ' + mw : '') + (u.supportsImages ? ' · картинки' : ' · без картинок'), ps, 'штук модели: каждая штука = 1 кодер + 1 ревьюер, maxWorkers - предел одновременных кодеров');
      }
    } else {
      for (const [slot, model] of Object.entries(pool.models ?? {})) {
        push(pg, 'pool.models:' + slot, model, ps, 'модель слота: смесь пула считается по моделям, имя агента — только метка');
      }
    }
    push(pg, 'pool.note', poolNote(pool), 'генерируется из scripts/process-config.json → pool.models', 'состав пула словами: считается из моделей и количеств, руками в конфиге не хранится');
    if (pool.deliverySince) push(pg, 'pool.deliverySince', pool.deliverySince, ps, 'с этой даты Done-карточки проверяются политикой ревью (approve с коммитом); пуша и CI для Done не требуется');
    push(pg, 'pool.reviewRequiredForUi', pool.reviewRequiredForUi === false ? 'выкл' : 'вкл', ps, 'ревью обязательно для UI/вёрстки (по умолчанию вкл)');
    push(pg, 'pool.uiCardsOnlyForImageModels', pool.uiCardsOnlyForImageModels === false ? 'выкл' : 'вкл', ps, 'UI-карточки при кодинге и ревью - только моделям с картинками (если такие в пуле есть)');
    push(pg, 'pool.reviewMinPriority', pool.reviewMinPriority || 'high', ps, 'с этой критичности карточка обязательно идёт через ревьюера');
    push(pg, 'pool.reviewMinLines', reviewMinLines ?? DEFAULT_REVIEW_MIN_LINES, reviewMinLines != null ? ps : 'дефолт review-policy.mjs', 'мелкий не-UI фикс короче N строк ревью не требует (кроме гейтов/денег/миграций)');
    push(pg, 'pool.worktreePolicy', pool.worktreePolicy || '—', ps, 'изоляция правок кодеров');
    push(pg, 'pool.midSessionChange', pool.midSessionChange?.allowed ? 'можно с апрувом ' + (pool.midSessionChange.requiresApproval || 'owner') : 'нельзя', ps, 'смена состава пула посреди сессии');
  }

  const wg = 'Воркеры сессии';
  const ws = workerSettingsPresent ? workerSource : workerSource + ' (нет файла — дефолты либ)';
  push(wg, 'processWipLimit', Number(workerSettings?.processWipLimit) || DEFAULT_PROCESS_WIP_LIMIT, workerSettingsPresent ? ws : 'дефолт process-card.mjs', 'процессных карточек в работе — не больше этого');
  const review = reviewSettingsOf(workerSettings);
  push(wg, 'reviewWipLimit', review.limit, workerSettingsPresent ? ws : 'дефолт review-first.mjs', 'карточек в Review — сверх лимита новый код не стартует');
  push(wg, 'reviewFirst', review.enabled ? 'вкл' : 'выкл', ws, 'правило «сначала ревью»');

  const gg = 'Ворота процесса';
  push(gg, 'gates.unpushedMainMinutes', unpushedMainMinutesOf(gateSettings), gateSettings ? gateSource : gateSource + ' (не задан — дефолт push-gate.mjs)', 'guard красный, если pool.branch впереди origin дольше N минут или есть незапушенные approve-коммиты');

  const lg = 'Lite-поток';
  const lite = liteWork && typeof liteWork === 'object' ? liteWork : {};
  const liteSrc = liteWork ? liteWorkSource : liteWorkSource + ' (не задан)';
  const onOff = (v) => (v === true ? 'вкл' : 'выкл');
  push(lg, 'liteWork', `${onOff(lite.enabled)} · бриф ${lite.brief || 'minimal'} · ${lite.nonUiOnly === false ? 'UI разрешён' : 'только не-UI'} · ≤${lite.maxFiles ?? '?'} файлов / ≤${lite.maxLines ?? '?'} строк`, liteSrc, 'простая не-UI задача без карточки: минимальный бриф, без плана и ревью');
  push(lg, 'liteWork.enabled', onOff(lite.enabled), liteSrc, 'lite-поток включён (выкл = прежний путь с карточкой)');
  push(lg, 'liteWork.skipPlan', onOff(lite.skipPlan), liteSrc, 'lite идёт без плана и апрува');
  push(lg, 'liteWork.skipReview', onOff(lite.skipReview), liteSrc, 'lite не требует независимого ревью');
  push(lg, 'liteWork.brief', lite.brief || 'minimal', liteSrc, 'состав брифа: minimal — только задание, файлы, правила кодинга текстом');
  push(lg, 'liteWork.nonUiOnly', onOff(lite.nonUiOnly !== false), liteSrc, 'только не-UI задачи: UI-файлы в срезе запрещают lite');
  push(lg, 'liteWork.maxFiles', lite.maxFiles ?? null, liteSrc, 'потолок файлов среза');
  push(lg, 'liteWork.maxLines', lite.maxLines ?? null, liteSrc, 'потолок изменённых строк');

  const hg = 'Гипотезы';
  push(hg, 'verdictN', VERDICT_N, 'константа hypothesis-machine.mjs', 'наблюдений по H — дальше только вердикт (5-е запрещено)');
  push(hg, 'deadlineRounds', DEADLINE_ROUNDS, 'константа hypothesis-machine.mjs', 'раундов от последнего наблюдения до дедлайна вердикта');
  push(hg, 'staleAfter', HYPOTHESIS_STALE_AFTER, 'дефолт hypotheses.mjs --stale', 'итераций без наблюдения — гипотеза буксует');

  const prg = 'Практики';
  push(prg, 'practices.maxActive', PRACTICES_MAX_ACTIVE, 'константа practices.mjs', 'активных практик в docs/practices.md');
  push(prg, 'practices.maxKb', PRACTICES_MAX_KB, 'константа practices.mjs', 'размер docs/practices.md, КБ');

  for (const [k, lim] of Object.entries(lintBudgets ?? {})) {
    push('Качество: lint', 'lint:' + k, '<= ' + lim, productSource('lint-budget.json'), 'потолок ESLint-правила ' + k);
  }
  for (const [k, lim] of Object.entries(depBudgets ?? {})) {
    push('Качество: зависимости', 'dep:' + k, '<= ' + lim, productSource('dep-budget.json'), 'потолок архитектурного правила ' + k);
  }
  if (dupBudget?.percentage != null) {
    push('Качество: дубли', 'dup:percentage', '<= ' + dupBudget.percentage + '%', productSource('dup-budget.json'), 'потолок процента дублирования');
  }
  for (const [mod, base] of Object.entries(coverageModules ?? {})) {
    if (mod === 'backend') {
      push('Качество: покрытие бэка', 'coverage-back:baseline', '>= ' + base + '%', productSource('coverage-baseline.json'), 'baseline покрытия бэкенда (JaCoCo, ratchet)');
    } else {
      push('Качество: покрытие фронта', 'coverage-front:' + mod, '>= ' + base + '%', productSource('coverage-baseline.json'), 'порог покрытия модуля ' + mod);
    }
  }
  if (vitestLines != null) push('Качество: покрытие фронта', 'coverage-front:perFile', '>= ' + vitestLines + '%', 'vitest.config.ts', 'порог покрытия по файлу (Vitest)');
  if (jacocoMinimum != null) {
    const lineMin = Number(jacocoMinimum) <= 1 ? Math.round(Number(jacocoMinimum) * 1000) / 10 : Number(jacocoMinimum);
    push('Качество: покрытие бэка', 'coverage-back:LINE', '>= ' + lineMin + '%', 'backend/pom.xml', 'порог LINE у JaCoCo');
  }
  push('Качество: бандл', 'bundle:baseline', bundleBaseline == null ? 'не измерено' : bundleBaseline + ' КБ', 'константа bundle-size.mjs', 'baseline приложения; лимит = baseline × ' + bundleLimitFactor);

  return rows;
}

const readJson = (file) => {
  try { return JSON.parse(projectFs.readFileSync(file, 'utf8')); } catch { return null; }
};

/** JSON продуктового файла по имени: только из product.scriptsDir проекта root, в изоляции - null. */
const readProductJson = (name, root) => {
  const file = productFile(name, { root });
  return file ? readJson(file) : null;
};

/**
 * Загрузка всех источников настроек одним вызовом.
 * root - корень проекта для store (по умолчанию cwd процесса; панель передаёт корень своей БД).
 */
export function collectSettings({ root, baseBudget = null, bundleBaseline = null, bundleLimitFactor = 1.05 } = {}) {
  const budgetFile = processBudgetFile({ root });
  const budgetPresent = Boolean(budgetFile) && projectFs.existsSync(budgetFile);
  const budget = baseBudget ?? loadProcessBudget(budgetFile);
  const poolCfg = poolConfig({ root });
  const workerCfg = workerSettingsConfig({ root });
  const gateCfg = gateConfig({ root });
  const poolText = poolCfg.text;
  const workerText = workerCfg.text;
  const gateText = gateCfg.text;
  const workerSettingsPresent = workerText != null;
  const pomText = projectFs.existsSync('backend/pom.xml') ? projectFs.readFileSync('backend/pom.xml', 'utf8') : '';
  const vitestText = projectFs.existsSync('vitest.config.ts') ? projectFs.readFileSync('vitest.config.ts', 'utf8') : '';
  const jacocoMinimum = Number(pomText.match(/<minimum>([\d.]+)<\/minimum>/)?.[1] ?? NaN);
  const vitestLines = Number(vitestText.match(/thresholds:\s*\{[^}]*lines:\s*(\d+)/s)?.[1] ?? NaN);
  const processConfig = loadProcessConfig({ root });
  const liteWorkRaw = processConfig?.liteWork;
  const liteWork = liteWorkRaw && typeof liteWorkRaw === 'object' ? liteWorkRaw : null;
  const minLinesRaw = processConfig?.pool?.reviewMinLines;
  const reviewMinLines = minLinesRaw == null || !Number.isFinite(Number(minLinesRaw)) ? null : Number(minLinesRaw);
  return buildSettingsRows({
    budget,
    budgetPresent,
    budgetLabel: processBudgetLabel({ root }),
    productLabel: (name) => productRel(name, { root }) ?? name,
    poolInfo: parsePool(poolText),
    poolSource: poolCfg.source,
    workerSettings: workerSettingsPresent ? (() => { try { return JSON.parse(workerText); } catch { return null; } })() : null,
    workerSettingsPresent,
    workerSource: workerCfg.source,
    gateSettings: gateText != null ? (() => { try { return JSON.parse(gateText); } catch { return null; } })() : null,
    gateSource: gateCfg.source,
    liteWork,
    reviewMinLines,
    lintBudgets: readProductJson('lint-budget.json', root)?.budgets ?? {},
    depBudgets: readProductJson('dep-budget.json', root) ?? {},
    dupBudget: readProductJson('dup-budget.json', root) ?? {},
    coverageModules: readProductJson('coverage-baseline.json', root)?.modules ?? {},
    jacocoMinimum: Number.isFinite(jacocoMinimum) ? jacocoMinimum : null,
    vitestLines: Number.isFinite(vitestLines) && vitestLines ? vitestLines : null,
    bundleBaseline, bundleLimitFactor,
  });
}

/** Группировка строк по группам с сохранением порядка первого появления. */
export function groupSettings(rows = []) {
  const groups = new Map();
  for (const r of rows) {
    if (!groups.has(r.group)) groups.set(r.group, []);
    groups.get(r.group).push(r);
  }
  return [...groups.entries()].map(([group, items]) => ({ group, items }));
}

/** Значение одной настройки по ключу (для --key и API): строка или null. */
export function settingByKey(rows = [], key) {
  return (rows ?? []).find((r) => r.key === key) ?? null;
}
