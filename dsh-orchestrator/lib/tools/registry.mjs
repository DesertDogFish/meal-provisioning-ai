/**
 * k5766: сборка инструментов оркестратора в нативные DSH tools (A-срез).
 *
 * Фабрики lib/tools возвращают доменные функции, а DSH ждёт определение
 * {name, description, parameters, output, execute}. Здесь один адаптер на всех:
 * канонический результат - объект, ожидаемый отказ - значение, актор - из exec,
 * store - один на корень проекта (главный checkout для worktree).
 */
import path from 'node:path';

import { createManualProvider } from '../git-provider/manual.mjs';
import { ProviderError } from '../git-provider/provider.mjs';
import { mainCheckoutRoot } from '../session-files.mjs';
import { seedFlowSettings } from '../flow-engine/flow-defaults.mjs';
import { openStore } from '../store/index.mjs';
import { buildTickReport } from '../tick-report.mjs';
import { AttachmentError, createAttachmentTools } from './attachments.mjs';
import { BoardIoError, createBoardIoTools } from './board-io.mjs';
import { BriefToolError, createBriefTools } from './briefs.mjs';
import { CardToolError, createCardTools } from './cards.mjs';
import { CiToolError, createCiTools } from './ci.mjs';
import { ConfigToolError, createConfigTools } from './config.mjs';
import { EXPERIMENT_STATUSES, ExperimentToolError, createExperimentTools } from './experiments.mjs';
import { MAX_STAGE_SEC, STAGE_NAMES, createFlowTools } from './flow.mjs';
import { JournalToolError, createJournalTools } from './journals.mjs';
import { ReviewToolError, createReviewTools } from './reviews.mjs';
import { MaintenanceToolError, createMaintenanceTools } from './maintenance.mjs';
import { MetricToolError, createMetricTools } from './metrics.mjs';
import { ModelToolError, createModelTools } from './models.mjs';
import { NotificationToolError, createNotificationTools } from './notifications.mjs';
import { PoolToolError, createPoolTools } from './pool.mjs';
import { createReleaseAdapters } from './release-adapters.mjs';
import { createReleaseRuntime } from './release-runtime.mjs';
import { ReleaseToolError } from './releases.mjs';
import { SettingToolError, createSettingTools } from './settings.mjs';
import { SoulToolError, createSoulTools } from './soul.mjs';
import { SpawnToolError, createSpawnTools } from './spawn.mjs';
import { GuardToolError, createGuardTools } from './guard.mjs';
import { HookToolError, createHookTools } from './hooks.mjs';
import { ImprovementToolError, createImprovementTools } from './improvements.mjs';
import { WorktreeToolError, createWorktreeTools } from './worktree.mjs';
import { GitToolError, createGitTools } from './git.mjs';
import { createFinalizeTools } from './finalize.mjs';

import { GUARD_SECTIONS } from '../guard/index.mjs';

/** Отказ уровня реестра: нет workspace, сервис не смонтирован, плагин выгружен. */
export class RegistryToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'RegistryToolError';
    this.code = code;
  }
}

/** Канонический результат DSH-инструмента всегда объект: массив карточек заворачивается в {ok, result}. */
const OUTPUT_SCHEMA = Object.freeze({ type: 'object' });

/**
 * Актор вызова (§16.1) по exec-контексту DSH.
 *
 * Факты runtime: exec.agent необязателен (dsh-tools/src/contracts.ts:186-188), у агента есть
 * session (dsh-agent/src/runtime-types.ts:190-197), у сессии - header (dsh-session/src/index.ts:574),
 * в заголовке parentSession (dsh-session/src/types.ts:112), origin 'subagent' (:122) и delegationDepth (:128).
 * Deny by default: lead получает только явный верхний уровень; всё неоднозначное - agent.
 *
 * k5971: header.id - это id СЕССИИ (UUID), а lease/store знают имя агента. nameOf
 * (ctx.subagents.namesOf) отдаёт настоящее имя; без него остаётся прежний фолбэк
 * на header.id - тесты и хосты без дерева субагентов не ломаются.
 *
 * @param {{agent?: {id?: string, session?: {id?: string, header?: object}}}} [exec] контекст вызова DSH.
 * @param {((agent: object) => string|null|undefined)} [nameOf] резолвер имени агента по exec.agent.
 * @returns {{actor: 'user'|'lead'|'agent', agent: string|null}} актор и имя агента-исполнителя.
 */
export function actorKind(exec, nameOf = null) {
  const session = exec?.agent?.session;
  if (!session) return { actor: 'user', agent: null };
  const header = session.header ?? {};
  const isChild = header.origin === 'subagent'
    || header.parentSession !== undefined
    || (Number.isInteger(header.delegationDepth) && header.delegationDepth > 0);
  if (isChild) {
    const fallback = String(header.id ?? session.id ?? exec.agent.id);
    let resolved = null;
    if (typeof nameOf === 'function') {
      try { resolved = nameOf(exec.agent); } catch { resolved = null; }
    }
    const name = typeof resolved === 'string' && resolved.trim() ? resolved.trim() : fallback;
    return { actor: 'agent', agent: name };
  }
  return { actor: 'lead', agent: null };
}

/**
 * Store на workspace с кэшем по корню проекта и закрытием при выгрузке плагина.
 *
 * @param {{open?: (options: {root: string}) => object, checkoutRoot?: (cwd: string) => string,
 *   seed?: (store: object) => object}} [adapters]
 *   open - открытие store (подмена в тестах), checkoutRoot - правило главного checkout,
 *   seed - миграция дефолтов при первом открытии store (k5990: flow.types/flow.presets).
 */
export function createWorkspaceScope({
  open = openStore, checkoutRoot = mainCheckoutRoot, seed = seedFlowSettings,
} = {}) {
  const roots = new Map();
  const stores = new Map();
  let disposed = false;
  let lastRoot = null;

  /** Корень проекта из cwd сессии: worktree сводится к главному checkout, иначе появится вторая БД. */
  const rootOf = (exec) => {
    const cwd = exec?.agent?.session?.header?.cwd;
    if (typeof cwd !== 'string' || cwd.trim() === '') {
      throw new RegistryToolError('NO_WORKSPACE', 'инструмент требует agent-сессии с рабочим каталогом (exec.agent.session.header.cwd)');
    }
    const key = path.resolve(cwd);
    if (!roots.has(key)) roots.set(key, path.resolve(checkoutRoot(key)));
    lastRoot = roots.get(key);
    return lastRoot;
  };

  /** Повторный вызов отдаёт тот же дескриптор: второй store на тот же файл не открывается. */
  const storeFor = (root) => {
    if (disposed) throw new RegistryToolError('CONFIG', 'реестр инструментов выгружен: store закрыт');
    if (!stores.has(root)) {
      const store = open({ root });
      // k5990: дефолты флоу доезжают до store один раз при открытии; значения владельца не перетираются.
      if (typeof seed === 'function') seed(store);
      stores.set(root, store);
    }
    return stores.get(root);
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const store of stores.values()) store.close();
    stores.clear();
    roots.clear();
    lastRoot = null;
  };

  return {
    rootOf, storeFor, dispose,
    get lastRoot() { return lastRoot; },
    get size() { return stores.size; },
  };
}

/**
 * Каталог моделей профиля DSH для pool_show/pool_change (§13.7).
 * Пустой каталог - это не «моделей нет», а «не удалось узнать»: отказ CONFIG честнее ложного unregistered.
 *
 * @param {object} llm сервис ctx.llm (listProviders, listModels).
 * @returns {Promise<string[]>} модели строками provider/id.
 */
export async function loadModelCatalog(llm) {
  if (!llm || typeof llm.listProviders !== 'function' || typeof llm.listModels !== 'function') {
    throw new RegistryToolError('CONFIG', 'сервис llm недоступен: каталог моделей профиля не прочитан (pool_show/pool_change требуют профиль DSH с сервисом llm)');
  }
  const models = [];
  for (const provider of llm.listProviders() ?? []) {
    if (typeof provider?.id !== 'string' || !provider.id) continue;
    const list = (await llm.listModels(provider.id)) ?? [];
    for (const model of list) {
      if (typeof model?.id === 'string' && model.id) models.push((model.provider || provider.id) + '/' + model.id);
    }
  }
  if (!models.length) {
    throw new RegistryToolError('CONFIG', 'каталог моделей профиля пуст (llm без кредов?): статус пула не определяется, а не «unregistered»');
  }
  return models;
}

/**
 * Ленивый каталог для пула: llm разрешается на каждом вызове инструмента, а не при загрузке плагина.
 * ctx.get('llm') в корне профиля может быть undefined, а позже отдать сервис - поэтому не кэшируем.
 *
 * @param {() => object | undefined} resolveLlm вернуть сервис llm или undefined.
 * @returns {() => Promise<string[]>} каталог моделей строками provider/id.
 */
export function createModelCatalog(resolveLlm) {
  if (typeof resolveLlm !== 'function') throw new TypeError('createModelCatalog.resolveLlm: функция обязательна');
  return () => loadModelCatalog(resolveLlm());
}

const MAX_TEXT = 240;
const MAX_ITEMS = 20;
const MAX_KEYS = 30;

/** Короткая строка значения: длинный текст не раздувает ответ инструмента. */
function clip(text, max = MAX_TEXT) {
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

function scalar(value) {
  if (value === null || value === undefined) return 'null';
  return typeof value === 'string' ? clip(value) : String(value);
}

const BRIEF_KEYS = Object.freeze(['id', 'title', 'name', 'key', 'model', 'column', 'status', 'count', 'busy', 'free']);

/** Одна строка об объекте: значимые поля вместо всего JSON. */
function briefItem(item) {
  if (item === null || typeof item !== 'object') return scalar(item);
  const parts = [];
  for (const key of BRIEF_KEYS) {
    const value = item[key];
    if (value !== undefined && value !== null && typeof value !== 'object') parts.push(key + '=' + scalar(value));
  }
  return parts.length ? parts.join(' ') : '{' + Object.keys(item).slice(0, 6).join(',') + '}';
}

/** Компактный текст значения: массивы - построчно, объекты - ключ: значение, глубина обрезается. */
function summarize(value, indent = '') {
  if (value === null || value === undefined || typeof value !== 'object') return scalar(value);
  if (Array.isArray(value)) {
    if (!value.length) return '[]';
    const lines = value.slice(0, MAX_ITEMS)
      .map((item) => indent + '· ' + (item !== null && typeof item === 'object' ? briefItem(item) : scalar(item)));
    if (value.length > MAX_ITEMS) lines.push(indent + '… ещё ' + (value.length - MAX_ITEMS));
    return value.length + ':\n' + lines.join('\n');
  }
  const entries = Object.entries(value);
  if (!entries.length) return '{}';
  const lines = entries.slice(0, MAX_KEYS).map(([key, item]) => {
    const text = item !== null && typeof item === 'object' ? summarize(item, indent + '  ') : scalar(item);
    return indent + key + ': ' + text;
  });
  if (entries.length > MAX_KEYS) lines.push(indent + '… ещё ' + (entries.length - MAX_KEYS) + ' полей');
  return lines.join('\n');
}

const line = (card) => [card.id, card.column ? '[' + card.column + ']' : '', card.title]
  .filter(Boolean).join(' ');

/** card_show: главное + размеры вложенных списков, без полного объекта. */
function renderCardShow(_args, card) {
  const head = line(card)
    + (card.status ? ' · ' + card.status : '')
    + (card.agent ? ' · agent=' + card.agent : '')
    + (card.complexity ? ' · C' + card.complexity : '');
  const counts = ['comments', 'children', 'events']
    .filter((key) => Array.isArray(card[key]))
    .map((key) => key + '=' + card[key].length);
  return [head, ...(counts.length ? [counts.join(' · ')] : [])].join('\n');
}

/** brief_set / brief_show: шапка версии и полный текст брифа (текст не режется). */
function renderBriefRow(_args, row) {
  if (!row || typeof row !== 'object') return summarize(row);
  const head = 'brief ' + (row.card ?? '?') + ' v' + (row.version ?? '?')
    + (row.agent ? ' · agent=' + row.agent : '')
    + (row.hash ? ' · hash=' + String(row.hash).slice(0, 12) : '')
    + (row.createdAt ? ' · ' + row.createdAt : '');
  return head + '\n' + String(row.text ?? '');
}

/** brief_list: по строке на версию (новые первыми), текст доступен через brief_show. */
function renderBriefList(_args, value) {
  if (!value || typeof value !== 'object') return summarize(value);
  const rows = Array.isArray(value.briefs) ? value.briefs : [];
  if (!rows.length) return 'brief ' + (value.card ?? '?') + ': версий нет';
  return ['brief ' + value.card + ': версий ' + rows.length,
    ...rows.map((row) => '· v' + row.version + (row.agent ? ' · agent=' + row.agent : '')
      + (row.hash ? ' · hash=' + String(row.hash).slice(0, 12) : '')
      + (row.createdAt ? ' · ' + row.createdAt : '') + ' · ' + (row.text ?? '').split('\n')[0].slice(0, 80))].join('\n');
}

function renderSettingShow(_args, value) {
  if (value && typeof value === 'object' && 'key' in value) {
    if (value.secret) return value.key + ' = ' + (value.set ? '<set>' : '<not set>');
    return value.key + ' = ' + summarize(value.value);
  }
  return summarize(value);
}

function renderConfigShow(_args, value) {
  if (!value || typeof value !== 'object') return summarize(value);
  const keys = Array.isArray(value.keys) ? value.keys : [];
  const lines = [
    'config: ключей ' + keys.length + ' · store ' + (value.file ?? '—'),
    'источники: ' + Object.entries(value.sources ?? {}).map(([section, source]) => section + '=' + source).join(' · '),
  ];
  for (const entry of keys.slice(0, MAX_KEYS)) {
    const shown = entry.value !== null && typeof entry.value === 'object' ? JSON.stringify(entry.value) : scalar(entry.value);
    lines.push('· ' + entry.key + ' = ' + shown + ' [' + entry.source + ']');
  }
  if (keys.length > MAX_KEYS) lines.push('… ещё ' + (keys.length - MAX_KEYS));
  for (const problem of value.problems ?? []) lines.push('! ' + (problem.path || 'config') + ': ' + problem.message);
  return lines.join('\n');
}

function renderConfigImport(_args, value) {
  if (!value || typeof value !== 'object') return summarize(value);
  const changed = Array.isArray(value.applied) ? value.applied : [];
  const unchanged = Array.isArray(value.unchanged) ? value.unchanged : [];
  const head = value.dryRun
    ? 'config import dry-run: к применению ' + changed.length + ', без изменений ' + unchanged.length + ' (нужен confirm:true)'
    : 'config import: применено ' + changed.length + ', без изменений ' + unchanged.length;
  const lines = [head, 'from ' + (value.from ?? '?') + ' · ключей ' + (value.keys ?? 0)];
  for (const change of changed.slice(0, MAX_KEYS)) {
    lines.push('· ' + change.key + ': ' + JSON.stringify(change.old) + ' -> ' + JSON.stringify(change.new));
  }
  if (changed.length > MAX_KEYS) lines.push('… ещё ' + (changed.length - MAX_KEYS));
  return lines.join('\n');
}

function renderConfigExport(_args, value) {
  if (!value || typeof value !== 'object') return summarize(value);
  if (!value.target) return 'config export: ключей ' + (value.keys ?? 0) + '\n' + JSON.stringify(value.config ?? {}, null, 2);
  return 'config export: ключей ' + (value.keys ?? 0) + ' -> ' + value.target
    + (value.dryRun ? ' (dry-run, не записано)' : '');
}

function renderPoolShow(_args, rows) {
  if (!Array.isArray(rows)) return summarize(rows);
  return rows.map((row) => row.model + ' ' + row.count + '/' + row.maxWorkers
    + ' busy=' + row.busy + ' free=' + row.free
    + (row.supportsImages ? ' images' : '') + ' ' + row.status
    + (row.availability?.available === false
      ? ' · cooldown до ' + (row.availability.until ?? '?') + ' (' + (row.availability.windowKind ?? 'custom') + ', ' + (row.availability.reason || 'limit') + ', осталось ' + (row.availability.remainingSec ?? '?') + ' с)'
      : '')).join('\n');
}

/** board_export: сводка счётчиков; сам дамп остаётся в canonical value, а не в тексте. */
function renderBoardExport(_args, value) {
  const lines = ['exported ' + (value.exportedAt ?? '?') + (value.path ? ' -> ' + value.path : ' (dump в ответе)')];
  for (const [name, count] of Object.entries(value.counts ?? {})) {
    lines.push('· ' + name + ': ' + (count !== null && typeof count === 'object' ? summarize(count) : scalar(count)));
  }
  if (value.dump) lines.push('dump: ' + Object.keys(value.dump).join(', ') + ' (полный JSON — в canonical value)');
  return lines.join('\n');
}

/** board_import: отчёт сверки N→N по таблицам. */
function renderBoardImport(_args, value) {
  const lines = [value.message ?? (value.dryRun ? 'dry-run' : 'импорт выполнен')];
  if (value.path) lines.push('path: ' + value.path);
  for (const [name, table] of Object.entries(value.report?.tables ?? {})) {
    lines.push('· ' + name + ': file=' + table.file + ' inserted=' + table.inserted + ' skipped=' + table.skipped
      + ' after=' + table.after + ' match=' + table.match);
  }
  return lines.join('\n');
}

/** flow_event: переход, блокировка или отказ с причиной и непройденными проверками этапа. */
function renderFlowEvent(_args, value) {
  if (!value || typeof value !== 'object') return summarize(value);
  if (value.ok !== false && value.blocked) {
    return 'flow · этап ' + value.state + ' · blocked: ' + value.reason + ' · status_change ' + value.eventId;
  }
  if (value.ok !== false) return 'flow ' + value.from + ' → ' + value.to + ' · transition ' + value.eventId;
  const failed = (value.checks ?? []).filter((check) => !check.ok);
  return ['ОТКАЗ ' + (value.reason ?? 'без причины') + (value.state ? ' · этап ' + value.state : ''),
    ...failed.map((check) => '· ' + check.id + (check.detail ? ': ' + check.detail : ''))].join('\n');
}

/** guard_check: вердикт одной строкой и первые проблемы - полный список в canonical value. */
function renderGuardCheck(_args, value) {
  if (!value || typeof value !== 'object') return summarize(value);
  const head = value.ok
    ? 'guard: чисто · проверок пройдено ' + value.passedChecks.length
    : 'guard: проблем ' + value.problems.length + ' · проверок пройдено ' + value.passedChecks.length;
  const shown = (value.problems ?? []).slice(0, 5).map((problem) => '· [' + (problem.section ?? 'process') + '] ' + problem.text);
  if ((value.problems ?? []).length > shown.length) shown.push('… ещё ' + ((value.problems ?? []).length - shown.length));
  return [head, ...shown].join('\n');
}

/** improvement_list: одна строка на кандидата - id, сигнал, путь, статус, окно, эффект. */
function renderImprovementList(_args, value) {
  const rows = Array.isArray(value?.candidates) ? value.candidates : [];
  const counts = value?.counts && typeof value.counts === 'object'
    ? Object.entries(value.counts).map(([status, n]) => status + '=' + n).join(' ')
    : '';
  if (!rows.length) return 'кандидатов улучшения нет' + (counts ? ' (' + counts + ')' : '');
  return rows.map((row) => '#' + row.id + ' ' + row.signal
    + ' · ' + (row.path ? row.path + (row.pathRef ? ':' + row.pathRef : '') : 'без пути')
    + ' · ' + row.status
    + (row.windowTo ? ' · окно до ' + row.windowTo : '')
    + (row.effect?.decision ? ' · эффект ' + row.effect.decision : '')
    + (row.epitaph ? ' · эпитафия: ' + row.epitaph : '')).join('\n') + (counts ? '\n(' + counts + ')' : '');
}

function leaseText(lease) {
  if (!lease) return 'lease=none';
  return 'lease=' + (lease.owner || '?') + '/' + (lease.card || '-') + (lease.live ? ' live' : ' stale');
}

/** worktree_list: путь, ветка и lease каждого дерева. */
function renderWorktreeList(_args, value) {
  if (!value || typeof value !== 'object') return summarize(value);
  const list = Array.isArray(value.worktrees) ? value.worktrees : [];
  if (!list.length) return 'worktrees: 0';
  const lines = ['worktrees: ' + list.length];
  for (const item of list) {
    lines.push('· ' + (item.main ? '[main] ' : '') + item.path
      + ' · branch=' + (item.branch ?? '(detached)') + ' · ' + leaseText(item.lease));
  }
  if (value.orphanLeases?.length) lines.push('orphan leases: ' + value.orphanLeases.length);
  return lines.join('\n');
}

/** worktree_add: готовое дерево - путь, ветка, lease, строка изоляции. */
function renderWorktreeAdd(_args, value) {
  if (!value || typeof value !== 'object' || !value.path) return summarize(value);
  const lines = [
    'worktree ' + (value.created ? 'ready' : 'exists') + ': ' + value.path,
    'branch=' + value.branch + ' · agent=' + value.agent + ' · ' + leaseText(value.lease),
  ];
  if (value.isolationLine) lines.push(value.isolationLine);
  for (const warning of value.warnings ?? []) lines.push('! ' + warning);
  return lines.join('\n');
}

/** worktree_sync: путь, upstream, отставание до/после, парковка untracked. */
function renderWorktreeSync(_args, value) {
  if (!value || typeof value !== 'object' || !value.path) return summarize(value);
  const lines = [
    'worktree ' + value.path + ' · branch=' + value.branch,
    'upstream=' + value.upstream + ' · behind ' + value.before + ' -> ' + value.after
      + (value.merged ? ' · merged' : ' · already up to date'),
  ];
  if (value.parked?.length) lines.push('parked: ' + value.parked.length);
  if (value.keptUntracked) lines.push('kept untracked: ' + value.keptUntracked);
  for (const warning of value.warnings ?? []) lines.push('! ' + warning);
  return lines.join('\n');
}

/** worktree_remove: удалённое дерево, ветка и освобождённый lease. */
function renderWorktreeRemove(_args, value) {
  if (!value || typeof value !== 'object' || !value.path) return summarize(value);
  return 'worktree removed: ' + value.path
    + ' · branch=' + value.branch + ' ' + (value.branchDeleted ? 'deleted' : 'kept')
    + ' · lease ' + (value.leaseReleased ? 'released' : 'none');

}

/** git_status: путь, ветка/upstream, ahead/behind и первые изменения. */
function renderGitStatus(_args, value) {
  if (!value || typeof value !== 'object') return summarize(value);
  const changes = Array.isArray(value.changes) ? value.changes : [];
  const head = (value.branch ?? 'detached')
    + (value.upstream ? ' · upstream ' + value.upstream : '')
    + (value.ahead === null || value.ahead === undefined ? '' : ' · ahead ' + value.ahead)
    + (value.behind === null || value.behind === undefined ? '' : ' · behind ' + value.behind)
    + ' · ' + (value.clean ? 'чисто' : 'изменений ' + changes.length);
  const lines = [value.path, head];
  for (const entry of changes.slice(0, 10)) lines.push('· ' + entry.code + ' ' + entry.path);
  if (changes.length > 10) lines.push('… ещё ' + (changes.length - 10));
  return lines.join('\n');
}

/** git_diff: диапазон, короткий стат, файлы и признаки обрезки патча. */
function renderGitDiff(_args, value) {
  if (!value || typeof value !== 'object') return summarize(value);
  const files = Array.isArray(value.files) ? value.files : [];
  return [
    value.range + ' · файлов ' + files.length + (value.shortstat ? ' · ' + value.shortstat : ''),
    ...files.slice(0, 10).map((file) => '· ' + file.status + ' ' + file.path),
    ...(files.length > 10 ? ['… ещё ' + (files.length - 10)] : []),
    ...(value.truncated ? ['патч обрезан: ' + value.patchLines + ' строк'] : []),
  ].join('\n');
}

/** slice_commit: sha, ветка, файлы и shortstat. */
function renderSliceCommit(_args, value) {
  if (!value || typeof value !== 'object') return summarize(value);
  const files = Array.isArray(value.files) ? value.files : [];
  return [
    'commit ' + String(value.sha ?? '').slice(0, 10) + ' · ' + (value.branch ?? '?')
      + ' · файлов ' + files.length + (value.card ? ' · ' + value.card : ''),
    ...files.slice(0, 10).map((file) => '· ' + file),
    ...(value.shortstat ? [value.shortstat] : []),
  ].join('\n');
}

/** slice_merge: уже влито - одна строка; иначе ветки, sha, файлы и время. */
function renderSliceMerge(_args, value) {
  if (!value || typeof value !== 'object') return summarize(value);
  if (value.upToDate) return value.message;
  return 'merge ' + value.branch + ' -> ' + value.target
    + ' · ' + String(value.commitRef ?? '').slice(0, 10)
    + ' · файлов ' + value.files + ' · ' + value.durationSec + ' c';
}

/** git_push: ветка, remote, sha и итог (dry-run/уже отправлено/отправлено). */
function renderGitPush(_args, value) {
  if (!value || typeof value !== 'object') return summarize(value);
  return 'push ' + value.branch + ' -> ' + value.remote + ' · ' + String(value.sha ?? '').slice(0, 10)
    + (value.dryRun ? ' · dry-run' : value.upToDate ? ' · уже отправлено' : ' · отправлено');
}

/** agent_handover: кто→кому, worktree, файлы, замер и остановка сессии. */
function renderAgentHandover(_args, value) {
  if (!value || typeof value !== 'object') return summarize(value);
  const lines = [
    'handover ' + (value.fromAgent ?? '?') + ' → ' + (value.toAgent ?? '?')
      + ' · карточка ' + (value.cardId ?? '?')
      + ' · worktree ' + (value.worktree ?? '—'),
    'замер: ' + (value.measurementId ?? '—')
      + ' · закрыто старых: ' + ((value.closedMeasurementIds ?? []).length)
      + ' · файлов: ' + ((value.files ?? []).length)
      + ' · lease: ' + (value.lease?.owner ?? '—'),
  ];
  if (value.handoverFile) lines.push('handover-файл: ' + value.handoverFile);
  if (value.wipCommit) lines.push('WIP-коммит: ' + String(value.wipCommit).slice(0, 10));
  lines.push('сессия старого агента: ' + (value.sessionStopped ? 'остановлена' : (value.sessionStopError ? 'ошибка - ' + value.sessionStopError : (value.sessionStopNote ?? 'не остановлена'))));
  for (const warning of value.warnings ?? []) lines.push('! ' + warning);
  return lines.join('\n');
}

/** recover_agents: сколько планов/возобновлено/handover/ошибок и строки по карточкам. */
function renderRecoverAgents(_args, value) {
  if (!value || typeof value !== 'object') return summarize(value);
  const counts = value.counts ?? {};
  const lines = [
    'recover' + (value.dryRun ? ' (dry-run)' : '') + ': планов ' + (counts.plans ?? (value.plans ?? []).length)
      + ' · возобновлено ' + (counts.resumed ?? 0) + ' · handover ' + (counts.handedOver ?? 0)
      + ' · ошибок ' + (counts.failed ?? 0),
  ];
  for (const item of (value.results ?? []).slice(0, 20)) {
    if (item.dryRun) {
      lines.push('· план ' + item.cardId + ' ' + item.agent + ': ' + item.action + (item.sessionId ? ' · сессия ' + item.sessionId : ''));
    } else if (item.resumed) {
      lines.push('· resumed ' + item.cardId + ' ' + item.agent + (item.messageId ? ' · ' + item.messageId : ''));
    } else if (item.ok) {
      lines.push('· handover ' + item.cardId + ' ' + item.agent + ' → ' + (item.toAgent ?? '?')
        + (item.started?.agent ? ' → ' + item.started.agent : ''));
    } else {
      lines.push('· ошибка ' + item.cardId + ' ' + item.agent + ': ' + (item.error ?? '?'));
    }
  }
  return lines.join('\n');
}

/** agent_stop: имя агента и принят ли interrupt. */
function renderAgentStop(_args, value) {
  if (!value || typeof value !== 'object') return summarize(value);
  return 'agent_stop ' + (value.agent ?? '?') + ': ' + (value.stopped ? 'остановлен' : 'не остановлен')
    + (value.sessionId ? ' · сессия ' + value.sessionId : '');
}

const RENDER_BY_NAME = Object.freeze({
  brief_set: renderBriefRow,
  brief_show: renderBriefRow,
  brief_list: renderBriefList,
  agent_handover: renderAgentHandover,
  agent_stop: renderAgentStop,
  recover_agents: renderRecoverAgents,
  guard_check: renderGuardCheck,
  improvement_list: renderImprovementList,
  card_show: renderCardShow,
  flow_event: renderFlowEvent,
  setting_show: renderSettingShow,
  config_show: renderConfigShow,
  config_import: renderConfigImport,
  config_export: renderConfigExport,
  pool_show: renderPoolShow,
  board_export: renderBoardExport,
  board_import: renderBoardImport,
  worktree_list: renderWorktreeList,
  worktree_add: renderWorktreeAdd,
  worktree_sync: renderWorktreeSync,
  worktree_remove: renderWorktreeRemove,
  git_status: renderGitStatus,
  git_diff: renderGitDiff,
  slice_commit: renderSliceCommit,
  slice_merge: renderSliceMerge,
  git_push: renderGitPush,
});

/**
 * Адаптер одного DSH-инструмента: конверт результата, отображение и разбор отказов.
 *
 * @param {object} spec
 *   name - каноническое имя; description - что делает; parameters - JSON Schema аргументов;
 *   invoke(args, exec) - вызов lib; render(args, value) - компактный текст (по умолчанию summarize).
 */
export function defineTool({ name, description, parameters, invoke, render = (_args, value) => summarize(value) }) {
  if (typeof name !== 'string' || !name) throw new TypeError('defineTool.name: непустая строка обязательна');
  if (typeof description !== 'string' || !description) throw new TypeError('defineTool.description: непустая строка обязательна');
  if (typeof invoke !== 'function') throw new TypeError('defineTool.invoke: функция обязательна');
  return Object.freeze({
    name,
    description,
    parameters,
    output: {
      schema: OUTPUT_SCHEMA,
      render: (args, value) => [{
        type: 'text',
        text: value?.ok === false
          ? 'ОШИБКА ' + (value.code ?? 'FAILED') + ': ' + (value.message ?? 'без описания')
          : render(args, value?.result),
      }],
    },
    async execute(args, exec) {
      exec?.signal?.throwIfAborted?.();
      try {
        const result = await invoke(args ?? {}, exec);
        exec?.signal?.throwIfAborted?.();
        return { ok: true, result: result ?? null };
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        if (error instanceof BriefToolError || error instanceof CardToolError || error instanceof SettingToolError
          || error instanceof ConfigToolError
          || error instanceof PoolToolError || error instanceof AttachmentError
          || error instanceof BoardIoError || error instanceof SoulToolError
          || error instanceof MetricToolError || error instanceof ModelToolError
          || error instanceof SpawnToolError
          || error instanceof ReleaseToolError || error instanceof ProviderError
          || error instanceof CiToolError || error instanceof ExperimentToolError
          || error instanceof MaintenanceToolError || error instanceof NotificationToolError
          || error instanceof JournalToolError || error instanceof ReviewToolError
          || error instanceof RegistryToolError || error instanceof GuardToolError
          || error instanceof HookToolError || error instanceof ImprovementToolError
          || error instanceof WorktreeToolError || error instanceof GitToolError) {

          return { ok: false, code: error.code, message: error.message };
        }
        if (error instanceof TypeError) return { ok: false, code: 'INVALID_ARGUMENT', message: error.message };
        throw error;
      }
    },
  });
}

const objectSchema = (properties = {}, required = []) => ({
  type: 'object',
  additionalProperties: true,
  properties,
  ...(required.length ? { required } : {}),
});
const text = (description) => ({ type: 'string', description });
const integer = (description, minimum) => ({ type: 'integer', description, ...(minimum === undefined ? {} : { minimum }) });
const boolean = (description) => ({ type: 'boolean', description });
const json = (description) => ({ description });
const list = (description, items) => ({ type: 'array', description, items });

const CARD_PATCH = 'Patch fields: title, type, priority, note, parent, orderNo, tags, complexity, estimateMinutes, agent, release, prev, status, statusReason. Side status only: status done is rejected (DONE_VIA_FLOW) - close via flow_event or card_move to Done.';

/** Канонический список A-среза (Приложение K): имя -> аргументы -> вызов lib. */
const SPECS = Object.freeze([
  {
    name: 'card_find',
    description: 'Find cards on the project board by text and filters; returns a brief list.',
    parameters: objectSchema({
      query: text('Text matched against card id, title and note.'),
      column: text('Column id (todo) or title (Todo).'),
      status: text('Card status: running, suspended, blocked, waiting, done, failed.'),
      agent: text('Current agent name.'),
      model: text('Model of the current agent.'),
      type: text('Card type (feat, bug, ...).'),
      parent: text('Parent card id (epic).'),
      tag: text('Tag.'),
      release: text('Release id.'),
      limit: integer('Maximum cards to return (default 50).', 1),
    }),
    call: (api, args) => api.cards.find(args),
  },
  {
    name: 'card_show',
    description: 'Show one card with its comments, children and recent events.',
    parameters: objectSchema({ id: text('Card id, e.g. k5766.') }, ['id']),
    call: (api, args) => api.cards.get(args.id),
  },
  {
    name: 'card_create',
    description: 'Create a card in a board column (first column by default). Outside the first (intake) column an estimate is required: complexity and estimateMinutes together.',
    parameters: objectSchema({
      title: text('Card title.'),
      column: text('Column id or title; defaults to the first column.'),
      type: text('Card type.'),
      priority: text('Priority: P0, P1, P2, P3.'),
      note: text('Card description in Markdown.'),
      parent: text('Parent card id.'),
      orderNo: integer('Order inside the parent epic.', 1),
      complexity: integer('Estimate complexity C1-C5; pass together with estimateMinutes.', 1),
      estimateMinutes: integer('Estimate in minutes; pass together with complexity.', 1),
    }, ['title']),
    call: (api, args) => api.cards.create(args),
  },
  {
    name: 'card_change',
    description: 'Change card fields by patch; confirm is required for release_block. Done is set only by flow_event or card_move to Done.',
    parameters: objectSchema({
      id: text('Card id.'),
      patch: { type: 'object', additionalProperties: true, description: CARD_PATCH },
      confirm: boolean('Confirm a dangerous change (release_block).'),
    }, ['id', 'patch']),
    call: (api, args) => api.cards.update(args.id, args.patch, { confirm: args.confirm === true }),
  },
  {
    name: 'card_comment',
    description: 'Add a comment to a card; requiresAck marks it for agent acknowledgement.',
    parameters: objectSchema({
      id: text('Card id.'),
      text: text('Comment text.'),
      requiresAck: boolean('The comment needs an agent acknowledgement.'),
    }, ['id', 'text']),
    call: (api, args) => api.cards.comment(args.id, args.text, { requiresAck: args.requiresAck === true }),
  },
  {
    name: 'card_ack',
    description: 'Acknowledge a card comment as the calling agent.',
    parameters: objectSchema({
      id: text('Card id.'),
      commentId: text('Comment id.'),
      agent: text('Agent name to record; defaults to the caller.'),
    }, ['id', 'commentId']),
    call: (api, args) => api.cards.ack(args.id, args.commentId, args.agent === undefined ? {} : { agent: args.agent }),
  },
  {
    name: 'card_move',
    description: 'Move a card to another column; moving to Done needs confirm; returning a card to Triage needs a card comment with the reason after its last start or move. overridePrev records a manual override of the prev wait (user/lead only).',
    parameters: objectSchema({
      id: text('Card id.'),
      column: text('Target column id or title.'),
      reason: text('Why the card moves.'),
      confirm: boolean('Confirm a move to Done.'),
      overridePrev: boolean('Record manual_override of the prev wait (user/lead only): the card may start while prev is not in pre_release.'),
    }, ['id', 'column', 'reason']),
    call: (api, args) => api.cards.move(args.id, args.column, args.reason, { confirm: args.confirm === true, overridePrev: args.overridePrev }),
  },
  {
    name: 'card_status',
    description: 'Set a card side status (running, suspended, blocked, waiting, failed). Done is set only by flow_event or card_move to Done.',
    parameters: objectSchema({
      id: text('Card id.'),
      status: text('New status.'),
      reason: text('Status reason: manual, release_block, prev, stop.'),
      confirm: boolean('Confirm release_block.'),
    }, ['id', 'status']),
    call: (api, args) => api.cards.status(args.id, args.status, args.reason ?? null, { confirm: args.confirm === true }),
  },
  {
    name: 'brief_set',
    description: 'Save a new version of a card brief; version and hash are assigned by the store.',
    parameters: objectSchema({
      card: text('Card id.'),
      text: text('Brief text.'),
      agent: text('Target agent name; defaults to the calling agent.'),
    }, ['card', 'text']),
    call: (api, args) => api.briefs.briefSet(args),
  },
  {
    name: 'brief_show',
    description: 'Show the current (latest) version of a card brief.',
    parameters: objectSchema({ card: text('Card id.') }, ['card']),
    call: (api, args) => api.briefs.briefShow(args),
  },
  {
    name: 'brief_list',
    description: 'List all versions of a card brief, newest first.',
    parameters: objectSchema({ card: text('Card id.') }, ['card']),
    call: (api, args) => api.briefs.briefList(args),
  },
  {
    name: 'setting_show',
    description: 'Show one setting by key, or every setting as a tree; secrets are only marked set or not set.',
    parameters: objectSchema({ key: text('Setting key, e.g. board.mode; omit for all.') }),
    call: (api, args) => api.settings.settingShow(args.key === undefined ? {} : { key: args.key }),
  },
  {
    name: 'setting_change',
    description: 'Change one setting; the lead needs ownerInstruction, an agent is refused or downgraded to a proposal.',
    parameters: objectSchema({
      key: text('Setting key from registry O.6.'),
      value: json('New value, validated against the setting registry.'),
      ownerInstruction: text('Quote or paraphrase of the owner command.'),
    }, ['key', 'value']),
    call: (api, args) => api.settings.settingChange(args),
  },
  {
    name: 'setting_propose',
    description: 'Propose a setting value without changing it; any actor may, the owner decides.',
    parameters: objectSchema({
      key: text('Setting key from registry O.6.'),
      value: json('Proposed value, validated against the setting registry.'),
      reason: text('Why the value is proposed (optional).'),
    }, ['key', 'value']),
    call: (api, args) => api.settings.settingPropose(args),
  },
  {
    name: 'config_show',
    description: 'Show the effective process config with per-key sources (store or package defaults) and schema problems.',
    parameters: objectSchema(),
    call: (api) => api.config.configShow(),
  },
  {
    name: 'config_import',
    description: 'Import process config from a JSON file into the store; dry-run by default, writes only with confirm.',
    parameters: objectSchema({
      from: text('Path of the JSON file to import (relative to the project root or absolute).'),
      confirm: boolean('Write the import (default false = dry-run).'),
    }, ['from']),
    call: (api, args) => api.config.configImport({ from: args.from, confirm: args.confirm === true }),
  },
  {
    name: 'config_export',
    description: 'Export process settings from the store as a process config JSON; returns it or writes it to a file.',
    parameters: objectSchema({
      to: text('Write the export to this file; omit to return it in the answer.'),
      dryRun: boolean('Do not write the file (default false).'),
    }),
    call: (api, args) => api.config.configExport({ to: args.to ?? null, dryRun: args.dryRun === true }),
  },
  {
    name: 'pool_show',
    description: 'Show the model pool: count, maxWorkers, busy and free slots, registration status.',
    parameters: objectSchema(),
    call: async (api) => (await api.pool()).poolShow(),
  },
  {
    name: 'pool_change',
    description: 'Change one pool model (count or maxWorkers); the lead needs ownerInstruction.',
    parameters: objectSchema({
      model: text('Model route provider/id.'),
      count: integer('Declared pool count.', 0),
      maxWorkers: integer('Coder ceiling for the model.', 0),
      ownerInstruction: text('Quote or paraphrase of the owner command.'),
    }, ['model']),
    call: async (api, args) => (await api.pool()).poolChange(args),
  },
  {
    name: 'pool_probe',
    description: 'Probe unavailable pool model(s) with a real minimal LLM request (tiny max_tokens, minimal context, no tools): success clears cooldown and resets the ladder, failure updates the window. Pass model (provider/id) for one model; omit to probe every currently unavailable pool model. Owner or orchestrator only.',
    parameters: objectSchema({
      model: text('Pool model route provider/id; omit to probe all currently unavailable pool models.'),
    }),
    call: async (api, args) => (await api.pool()).poolProbe(args),
  },
  {
    name: 'model_catalog',
    description: 'Read-only catalog of the profile models grouped by provider; provider filters the list.',
    parameters: objectSchema({
      provider: text('Provider id to filter (e.g. sub); an unknown provider returns an empty list.'),
    }),
    call: (api, args) => api.models.modelCatalog(args),
  },
  {
    name: 'card_attach',
    description: 'Attach an image file to a card; the file is copied into the project .dsh/attachments.',
    parameters: objectSchema({
      id: text('Card id.'),
      path: text('Path of the source image (png, jpeg, webp, gif).'),
    }, ['id', 'path']),
    call: (api, args) => api.attachments.attach({ id: args.id, path: args.path }),
  },
  {
    name: 'card_detach',
    description: 'Remove an attachment from a card by attachment id.',
    parameters: objectSchema({
      id: text('Card id.'),
      attachmentId: text('Attachment id.'),
    }, ['id', 'attachmentId']),
    call: (api, args) => api.attachments.detach({ id: args.id, attachmentId: args.attachmentId }),
  },
  {
    name: 'epic_children',
    description: 'Create child cards of an epic with ordered positions.',
    parameters: objectSchema({
      parent: text('Parent card id.'),
      children: list('Children to create.', objectSchema({
        title: text('Child title.'),
        orderNo: integer('Order inside the epic.', 1),
        complexity: integer('Estimate complexity C1-C5; pass together with estimateMinutes.', 1),
        estimateMinutes: integer('Estimate in minutes; pass together with complexity.', 1),
      }, ['title'])),
    }, ['parent', 'children']),
    call: (api, args) => api.cards.epicChildren(args.parent, args.children),
  },
  {
    name: 'epic_stack',
    description: 'List children of an epic in order.',
    parameters: objectSchema({ parent: text('Parent card id.') }, ['parent']),
    call: (api, args) => api.cards.epicStack(args.parent),
  },
  {
    name: 'epic_reorder',
    description: 'Reorder the children of an epic: ids is the full new order.',
    parameters: objectSchema({
      parent: text('Parent card id.'),
      ids: list('Child ids in the new order (a full permutation of the epic children).', { type: 'string' }),
    }, ['parent', 'ids']),
    call: (api, args) => api.cards.epicReorder({ parent: args.parent, ids: args.ids }),
  },
  {
    name: 'board_export',
    description: 'Export the board store as a JSON dump; returns the dump or writes it to path.',
    parameters: objectSchema({
      path: text('Write the dump to this file; omit to return it in the answer.'),
      eventsDays: integer('Events window in days (default 30).', 1),
      eventsLimit: integer('Events limit (default 5000).', 1),
      measurementsLimit: integer('Measurements limit (default 5000).', 1),
    }),
    call: (api, args) => api.board.boardExport(args),
  },
  {
    name: 'board_import',
    description: 'Import a board dump; dry-run by default, writes only with confirm.',
    parameters: objectSchema({
      path: text('Path of the dump file.'),
      confirm: boolean('Write the import (default false = dry-run).'),
    }, ['path']),
    call: (api, args) => api.board.boardImport({ path: args.path, confirm: args.confirm === true }),
  },
  {
    name: 'flow_event',
    description: 'Apply one flow event to a card: moves it along the preset (Todo→In Progress→Review→Done; events start/accept/return) or marks it blocked with a reason; records the transition and done. overridePrev records a manual override of the prev wait (user/lead only).',
    parameters: objectSchema({
      card: text('Card id.'),
      event: text('Event name from the stage transitions; block marks the card blocked without moving the stage.'),
      decision: boolean('Owner-stage decision: true accepts, false returns.'),
      reason: text('Why the card is blocked (block event); defaults to block.'),
      overridePrev: boolean('Record manual_override of the prev wait (user/lead only): the card may start while prev is not in pre_release.'),
    }, ['card', 'event']),
    call: (api, args) => api.flow.flowEvent(args),
  },
  {
    name: 'stage_report',
    description: 'Report a stage of the work: writes a stage event and the stage of the open agent measurement.',
    parameters: objectSchema({
      card: text('Card id.'),
      stage: text('Stage name: ' + STAGE_NAMES.join(', ') + '.'),
      sec: integer('Stage duration in seconds (1..' + MAX_STAGE_SEC + '); exactly one of sec/timestamps.', 1),
      timestamps: {
        type: 'object',
        additionalProperties: false,
        description: 'Stage {start, end} as ISO-8601 instead of sec.',
        properties: { start: { type: 'string' }, end: { type: 'string' } },
        required: ['start', 'end'],
      },
      summary: text('What was done at the stage.'),
    }, ['card', 'stage']),
    call: (api, args) => api.flow.stageReport(args),
  },
  {
    name: 'review_verdict',
    description: 'Record a review verdict for a card: approve accepts, block returns the slice to the author.',
    parameters: objectSchema({
      card: text('Card id.'),
      verdict: text('approve or block.'),
      numbers: json('Check numbers, e.g. {passed: 4, failed: 0}.'),
      remarksCount: integer('Review remarks count for a block (returns) verdict.', 0),
      notes: text('Short explanation of the verdict.'),
      agent: text('Verdict author: defaults to the session agent for subagents, else the caller role; lead/user may name the reviewer explicitly.'),
      reviewer: text('Alias of agent for review_verdict (reviewer name in tasks/reviews.jsonl).'),
    }, ['card', 'verdict']),
    call: (api, args) => api.flow.reviewVerdict(args),
  },
  {
    name: 'review_fix',
    description: 'Correct or remove one review verdict by event id: the store row is changed or deleted, a review_row_changed audit event keeps before/after, other verdicts stay untouched.',
    parameters: objectSchema({
      card: text('Card id the verdict belongs to.'),
      eventId: integer('Event id of the review_verdict row (see dsh-orchestrator reviews list --json).', 1),
      commitRef: text('Existing commit sha to write into the verdict instead of the empty or wrong one.'),
      remove: boolean('Remove the verdict instead of correcting it.'),
    }, ['card', 'eventId']),
    call: (api, args) => api.reviews.reviewFix(args),
  },
  {
    name: 'test_verdict',
    description: 'Record a test verdict for a card: approve means the tests passed, block returns the slice to the author.',
    parameters: objectSchema({
      card: text('Card id.'),
      verdict: text('approve or block.'),
      numbers: json('Test numbers, e.g. {passed: 24, failed: 0}.'),
      notes: text('Short explanation of the verdict.'),
      agent: text('Verdict author: defaults to the session agent for subagents, else the caller role; lead/user may name the tester explicitly.'),
      reviewer: text('Alias of agent for test_verdict.'),
    }, ['card', 'verdict']),
    call: (api, args) => api.flow.testVerdict(args),
  },
  {
    name: 'soul_show',
    description: 'Show the role Soul text, the orchestrator insertions and the version history.',
    parameters: objectSchema({ role: text('Role: coder, reviewer, tester or orchestrator.') }, ['role']),
    call: (api, args) => api.soul.soulShow(args),
  },
  {
    name: 'soul_insert',
    description: 'Insert an orchestrator note into a role Soul; the orchestrator role needs ownerInstruction.',
    parameters: objectSchema({
      role: text('Role: coder, reviewer, tester or orchestrator.'),
      text: text('Insertion text.'),
      ownerInstruction: text('Quote or paraphrase of the owner command (orchestrator role only).'),
    }, ['role', 'text']),
    call: (api, args) => api.soul.soulInsert(args),
  },
  {
    name: 'soul_remove',
    description: 'Remove one orchestrator insertion from a role Soul by index; the orchestrator role needs ownerInstruction.',
    parameters: objectSchema({
      role: text('Role: coder, reviewer, tester or orchestrator.'),
      index: integer('Insertion index (0-based).', 0),
      ownerInstruction: text('Quote or paraphrase of the owner command (orchestrator role only).'),
    }, ['role', 'index']),
    call: (api, args) => api.soul.soulRemove(args),
  },
  {
    name: 'soul_set',
    description: 'Set the role Soul text; only the owner (actor user) may, and every write is a new version.',
    parameters: objectSchema({
      role: text('Role: coder, reviewer, tester or orchestrator.'),
      text: text('New Soul text.'),
    }, ['role', 'text']),
    call: (api, args) => api.soul.soulSet(args),
  },
  {
    name: 'soul_restore',
    description: 'Restore a role Soul from a version; only the owner (actor user) may, and the restore is a new version.',
    parameters: objectSchema({
      role: text('Role: coder, reviewer, tester or orchestrator.'),
      version: integer('Version to restore (1-based).', 1),
    }, ['role', 'version']),
    call: (api, args) => api.soul.soulRestore(args),
  },
  {
    name: 'metric_show',
    description: 'Show metric aggregates over a time window: cards by column and status, events by kind, measurements count and total minutes.',
    parameters: objectSchema({
      from: text('Window start, ISO-8601 (default: 30 days before to).'),
      to: text('Window end, ISO-8601 (default: now).'),
      metrics: list('Aggregate names to compute (default: all).', { type: 'string' }),
    }),
    call: (api, args) => api.metrics.metricShow(args),
  },
  {
    name: 'journal_rotate',
    description: 'Rotate one process journal into the archive: plan by default, apply writes (orchestrator/owner only).',
    parameters: objectSchema({
      file: text('Journal file (default: retro journal from the workspace config).'),
      keep: integer('Iterations/rows to keep in the live file (default: process budget).', 1),
      apply: boolean('Write the archive and shorten the live file; omit for the plan.'),
    }),
    call: (api, args) => api.journals.journalRotate(args),
  },
  {
    name: 'iteration_close',
    description: 'Record an iteration metric and retro, run the closing guard and roll the records back when it is red for anything but iteration debt.',
    parameters: objectSchema({
      card: text('Card id.'),
      retro: text('Mini-retro: what was learned.'),
      iteration: integer('Iteration number; default: next from the retro journal.', 1),
      files: text('Changed files (number).'),
      lines: text('Changed lines (goes into the note).'),
      flakes: text('Flaky tests, e.g. "1 из 4".'),
      tree: text('Dirty tree files.'),
      outcome: text('Outcome, e.g. PASS.'),
      note: text('Extra note.'),
      model: text('Model route.'),
      kind: text('Task kind.'),
    }, ['card', 'retro', 'files']),
    call: (api, args) => api.journals.iterationClose(args),
  },
  {
    name: 'journal_fix',
    description: 'Fix or remove one journal row by id: the store row changes, a journal_row_changed event is written and the markdown journals are re-rendered from the store.',
    parameters: objectSchema({
      journal: text('Journal: iterations (metrics, default) or retros (retro log).'),
      id: integer('Row id in the journal store (see journals list --json).', 1),
      remove: boolean('Remove the row instead of updating it.'),
      set: json('Fields to change: iterations card/date/tCode/... ; retros iteration/card/lesson/ts.'),
    }, ['id']),
    call: (api, args) => api.journals.journalFix(args),
  },
  {
    name: 'tick_report',
    description: 'Render the orchestrator tick report: work in progress, last iteration, calibration, hypotheses, next card and pool.',
    parameters: objectSchema({
      now: text('Report time, ISO-8601 (default: now).'),
    }),
    call: (api, args) => api.tick.tickReport(args),
  },
  {
    name: 'log_tail',
    description: 'Page the event journal: forward from a cursor, the latest page, or older than an id; filter by kind, card or actor.',
    parameters: objectSchema({
      kind: text('Event kind, exact match.'),
      card: text('Card id, exact match.'),
      actor: text('Event actor, exact match (user/lead/agent/system).'),
      since: integer('Cursor: id of the last applied event, pages forward (default 0).', 0),
      before: integer('Page older than this event id (exclusive).', 1),
      latest: boolean('Return the latest page of the journal instead of the first.'),
      limit: integer('Page size (default 100).', 1),
    }),
    call: (api, args) => api.metrics.logTail(args),
  },
  {
    name: 'spawn_request',
    description: 'Request a flow for a card stage: the spawn service decides assigned (agent, model, slot) or idle with a reason; on assigned it launches the flow itself - allocates worktree+lease, opens the measurement, builds the brief from the card/Soul/insertions/store inject rules and starts the subagent (or returns launch.subagent with ready name/cwd/prompt when the host API is unavailable). Do not assemble the brief, worktree, timer or prompt manually.',
    parameters: objectSchema({
      card: text('Card id; omit to ask the service without a card.'),
      role: text('Stage role: coder, reviewer or tester (default coder).'),
    }),
    call: (api, args) => api.spawn.spawnRequest(args),
  },
  {
    name: 'agent_status',
    description: 'Show the live status of agents (running, idle, stale, dead) with pings and failures; includes live session subagents even when absent from the store registry; filter by agent or card.',
    parameters: objectSchema({
      agent: text('Agent name; defaults to the calling agent.'),
      card: text('Card id to narrow the agents of one card.'),
    }),
    call: (api, args) => api.spawn.agentStatus(args),
  },
  {
    name: 'agent_ping',
    description: 'Build a ping message for an agent and deliver it to a live session subagent when available; delivery to store-only agents is up to the host.',
    parameters: objectSchema({ agent: text('Agent name.') }, ['agent']),
    call: (api, args) => api.spawn.agentPing(args),
  },
  {
    name: 'agent_stop',
    description: 'Stop the current work of a live agent session through the DSH subagents interrupt API (ctx.subagents.interrupt, authority user); an accepted interrupt closes the open measurement of the agent, releases the card (waiting, no current agent) and retires the stopped agent, so a repeat spawn starts a new flow.',
    parameters: objectSchema({
      agent: text('Live agent name.'),
      reason: text('Optional reason recorded in the agent_stop event.'),
    }, ['agent']),
    call: (api, args) => api.spawn.agentStop(args),
  },
  {
    name: 'agent_handover',
    description: 'Hand over a card from its current (stalled) agent to a new agent in the SAME worktree: lease passes to the new agent, open measurements are closed and continued with estimate/complexity preserved, uncommitted files stay, tmp/handover-<card>.md lists files/diff, the old session is interrupted when liveAgents.stop is available.',
    parameters: objectSchema({
      card: text('Card id to hand over.'),
      agent: text('Optional new agent name (default: next suffix after the old agent).'),
      reason: text('Why the card is handed over (recorded in event and handover file).'),
      worktree: text('Explicit worktree path (default: the old agent lease worktree).'),
      wipCommit: boolean('Make a WIP commit of worktree changes before handover (default false).'),
      stopSession: boolean('Interrupt the old live session through DSH subagents interrupt (default true).'),
    }, ['card']),
    call: (api, args) => api.spawn.agentHandover(args),
  },
  {
    name: 'recover_agents',
    description: 'Recover agents after a DSH crash/restart: find In Progress cards with an open measurement and an inactive agent session, resume the SAME session with a short "continue" message (no new agent or brief), restore lease heartbeat, and fall back to handover in the same worktree when the session is unavailable. Records agent_resume/agent_handover events; dryRun only returns the plan.',
    parameters: objectSchema({
      dryRun: boolean('Only plan recovery (no messages, handover or events).'),
      card: text('Narrow recovery to one card id.'),
    }),
    call: (api, args) => api.spawn.recoverAgents(args),
  },
  {
    name: 'worktree_list',
    description: 'List git worktrees with path, branch and lease; an agent sees only its own worktree.',
    parameters: objectSchema({
      agent: text('Only worktrees owned by this agent (lead/user); an agent actor always sees only its own.'),
    }),
    call: (api, args) => api.worktree.worktreeList(args),
  },
  {
    name: 'worktree_add',
    description: 'Create or reuse a git worktree (path, branch, node_modules/.env) and acquire its lease; refuses a live lease of another owner.',
    parameters: objectSchema({
      agent: text('Owner agent name; defaults to the caller for an agent actor.'),
      name: text('Worktree name/slug; defaults to the agent name.'),
      card: text('Card id recorded on the lease.'),
      branch: text('Branch to create or reuse; defaults to the worktree name.'),
      path: text('Explicit worktree path; default is <parent of repo>/wt-<name>.'),
      baseDir: text('Parent directory for the default path (mutually exclusive with path).'),
      baseBranch: text('Base branch for a new branch; default pool.branch from store.'),
      linkNodeModules: boolean('Link main node_modules into the worktree when present (default true).'),
      copyEnv: boolean('Copy main .env into the worktree when present (default true).'),
    }),
    call: (api, args) => api.worktree.worktreeAdd(args),
  },
  {
    name: 'worktree_sync',
    description: 'Fetch and merge the cycle branch into a worktree; refuses tracked dirt and parks untracked files (or keeps them with keepUntracked).',
    parameters: objectSchema({
      path: text('Worktree path.'),
      agent: text('Resolve the worktree of this agent; an agent actor defaults to itself.'),
      name: text('Resolve the worktree by name/branch.'),
      baseBranch: text('Branch to merge; default pool.branch from store.'),
      keepUntracked: boolean('Leave untracked files in place instead of parking them under tmp/parked/.'),
      fetch: boolean('Fetch origin before comparing (default true).'),
    }),
    call: (api, args) => api.worktree.worktreeSync(args),
  },
  {
    name: 'worktree_remove',
    description: 'Remove a clean worktree and release its lease; refuses dirty trees and a live lease of another owner, deletes the branch when git allows.',
    parameters: objectSchema({
      path: text('Worktree path.'),
      agent: text('Worktree/lease owner; an agent actor defaults to itself and may touch only its own worktree.'),
      name: text('Resolve the worktree by name/branch.'),
      deleteBranch: boolean('Delete the branch after removal when git branch -d allows (default true).'),
    }),
    call: (api, args) => api.worktree.worktreeRemove(args),
  },
  {
    name: 'git_status',
    description: 'Show the git state of a repository: branch, HEAD, upstream, ahead/behind and working-tree changes.',
    parameters: objectSchema({
      path: text('Repository path (default: the session cwd).'),
    }),
    call: (api, args) => api.git.gitStatus(args),
  },
  {
    name: 'git_diff',
    description: 'Show changed files, stat and optional patch for a range (base...branch), base, staged or the working tree.',
    parameters: objectSchema({
      path: text('Repository path (default: the session cwd).'),
      range: text('Explicit git range, e.g. dev...coder-1.'),
      base: text('Base ref; with branch compares base...branch.'),
      branch: text('Branch compared against base (base...branch).'),
      staged: boolean('Diff the index (--cached).'),
      patch: boolean('Include the unified patch (limited by maxLines).'),
      maxLines: integer('Patch line limit (default 400, max 5000).', 1),
    }),
    call: (api, args) => api.git.gitDiff(args),
  },
  {
    name: 'slice_commit',
    description: 'Commit only the slice files (files/card «файлы:»/brief) with a Conventional Commits header; git hooks are not bypassed.',
    parameters: objectSchema({
      message: text('Commit message (Conventional Commits; the scope must be the card id when card is given).'),
      files: list('Slice file paths or globs.', { type: 'string' }),
      card: text('Card id: its «файлы:» scope, header scope and event card.'),
      brief: text('Brief file with a «Файлы среза» list (lite flow).'),
      numbers: json('Test numbers for ready_for_accept, e.g. {passed: 12, failed: 0} (default: last test_run of the card).'),
      artifacts: list('Slice artifacts for ready_for_accept (default: committed slice files).', { type: 'string' }),
      summary: text('Short slice summary recorded with ready_for_accept.'),
      path: text('Repository path (default: the session cwd).'),
    }, ['message']),
    call: (api, args) => api.git.sliceCommit(args),
  },
  {
    name: 'slice_merge',
    description: 'Merge a slice branch into the cycle branch (pool.branch): refuses a dirty tree or a conflict and records integrate events.',
    parameters: objectSchema({
      branch: text('Slice branch to merge.'),
      target: text('Target branch (default pool.branch from store).'),
      card: text('Card id recorded on integrate events.'),
      message: text('Merge commit message (default chore(<card>): merge <branch>).'),
      path: text('Repository path (default: the main checkout).'),
      noFf: boolean('Merge with --no-ff (default true).'),
    }, ['branch']),
    call: (api, args) => api.git.sliceMerge(args),
  },
  {
    name: 'finalize_slice',
    description: 'Finalize a slice in one call: commit the coder worktree (no coder pre-commit hooks), run the slice tests, merge into the cycle branch, write slice events and leave the card in Review; idempotent, refuses with a reason on an empty diff, out-of-scope files, red tests or a merge conflict.',
    parameters: objectSchema({
      card: text('Card id.'),
      agent: text('Coder agent whose worktree is finalized; default: the card worktree lease.'),
      worktree: text('Explicit worktree path (default: the card lease).'),
      files: list('Slice file patterns (default: card «файлы:» or the brief list).', { type: 'string' }),
      tests: list('Test commands (default: card/brief «Тесты:» or by changed files).', { type: 'string' }),
      message: text('Commit message (Conventional Commits; default from the card title).'),
      merge: boolean('Merge the slice branch into the cycle branch (default true).'),
      skipTests: boolean('Do not run the slice tests (the result says so).'),
      dryRun: boolean('Plan only: resolve the worktree and commit, change nothing.'),
      verifyCommit: boolean('Run git hooks on the bundle commit (default false: the bundle validates the message and scope itself).'),
      testTimeoutMin: integer('Timeout per test command in minutes (default 20).', 1),
    }, ['card']),
    call: (api, args) => api.finalize.finalizeSlice(args),
  },
  {
    name: 'git_push',
    description: 'Push the cycle branch to a remote with a normal git push (pre-push hooks and CI gates run; no --no-verify).',
    parameters: objectSchema({
      confirm: boolean('Confirm: the push changes external state (required).'),
      branch: text('Branch to push (default pool.branch from store).'),
      remote: text('Remote name (default origin).'),
      path: text('Repository path (default: the main checkout).'),
      card: text('Card id recorded on the push event.'),
      dryRun: boolean('git push --dry-run: no network write and no event.'),
    }),
    call: (api, args) => api.git.gitPush(args),
  },
  {
    name: 'release_create',
    description: 'Create a release; id and branches default to the release.* settings.',
    parameters: objectSchema({
      name: text('Release name; defaults to the release branch.'),
      id: text('Release id; defaults to rel-<date>.'),
      sourceBranch: text('Source branch (default release.sourceBranch or dev).'),
      releaseBranch: text('Release branch (default release.branchPattern with the date).'),
      targetBranch: text('Target branch (default release.targetBranch or main).'),
    }),
    call: (api, args) => api.release.create(args),
  },
  {
    name: 'release_scope',
    description: 'Add cards to a release; a card of another release refuses the whole set.',
    parameters: objectSchema({
      release: text('Release id.'),
      cards: list('Card ids.', { type: 'string' }),
    }, ['release', 'cards']),
    call: (api, args) => api.release.scope(args),
  },
  {
    name: 'release_show',
    description: 'Show a release with its cards, checks and scope state.',
    parameters: objectSchema({ release: text('Release id.') }, ['release']),
    call: (api, args) => api.release.show(args),
  },
  {
    name: 'release_checks',
    description: 'Run the release checks on the host; the scope must be locked first.',
    parameters: objectSchema({ release: text('Release id.') }, ['release']),
    call: (api, args) => api.release.checks(args),
  },
  {
    name: 'release_push',
    description: 'Push the release branch, read its CI, open the PR and merge it when release.autoMergePr is on; confirm is required.',
    parameters: objectSchema({
      release: text('Release id.'),
      confirm: boolean('Confirm: the push and PR change external state.'),
    }, ['release']),
    call: (api, args) => api.release.push(args),
  },
  {
    name: 'release_block',
    description: 'Block new merges into a release with a reason; reversible with release_unblock.',
    parameters: objectSchema({
      release: text('Release id.'),
      reason: text('Why the release is blocked.'),
    }, ['release']),
    call: (api, args) => api.release.block(args),
  },
  {
    name: 'release_unblock',
    description: 'Unblock merges into a release; the lifted block reason is recorded in the release_unblock event.',
    parameters: objectSchema({ release: text('Release id.') }, ['release']),
    call: (api, args) => api.release.unblock(args),
  },
  {
    name: 'release_cancel',
    description: 'Cancel a release; confirm is required. Cancellation is terminal and clears the block flag, recording the lifted reason.',
    parameters: objectSchema({
      release: text('Release id.'),
      confirm: boolean('Confirm the cancellation.'),
    }, ['release']),
    call: (api, args) => api.release.cancel(args),
  },
  {
    name: 'ci_status',
    description: 'Read the CI status of a branch or pull request through the git provider.',
    parameters: objectSchema({
      branch: text('Branch name; exactly one of branch or pr.'),
      pr: text('Pull request number; exactly one of branch or pr.'),
    }),
    call: (api, args) => api.ci.ciStatus(args),
  },
  {
    name: 'check_run',
    description: 'Show saved release checks and stage events for a card, release or stage.',
    parameters: objectSchema({
      card: text('Card id.'),
      release: text('Release id.'),
      stage: text('Stage name.'),
    }),
    call: (api, args) => api.ci.checkRun(args),
  },
  {
    name: 'backup_create',
    description: 'Create a consistent backup of the orchestrator store in .dsh/backups.',
    parameters: objectSchema(),
    call: (api) => api.maintenance.backupCreate(),
  },
  {
    name: 'backup_restore',
    description: 'Copy a backup to a target path; owner only, confirm required, the live store file cannot be replaced.',
    parameters: objectSchema({
      file: text('Backup file path.'),
      confirm: boolean('Confirm the restore.'),
      target: text('Where to put the restored copy (replace the live store only while it is closed).'),
    }, ['file']),
    call: (api, args) => api.maintenance.backupRestore(args),
  },
  {
    name: 'prune_run',
    description: 'Prune old events and measurements by the retention settings; confirm is required.',
    parameters: objectSchema({ confirm: boolean('Confirm the prune.') }),
    call: (api, args) => api.maintenance.pruneRun(args),
  },
  {
    name: 'guard_check',
    description: 'Run the process guard from the package and return its verdict; section narrows problems to one group (board, journals, hypotheses, agents, delivery, hygiene, process).',
    parameters: objectSchema({
      strict: boolean('Treat problems as blocking (CLI parity: exit code 1); the rule set is unchanged.'),
      ci: boolean('CI mode: skip rules that depend on the session settings.'),
      section: text('Only problems of this section: ' + GUARD_SECTIONS.join(', ') + '.'),
    }),
    call: (api, args) => api.guard.guardCheck(args),
  },
  {
    name: 'hook_install',
    description: 'Install the orchestrator git hooks (pre-commit, commit-msg, pre-push) into the common git dir; existing hooks are backed up byte-for-byte first.',
    parameters: objectSchema(),
    call: (api) => api.hooks.hookInstall(),
  },
  {
    name: 'hook_uninstall',
    description: 'Remove the orchestrator git hooks and restore the backed-up originals byte-for-byte; foreign hooks without a backup are left untouched.',
    parameters: objectSchema(),
    call: (api) => api.hooks.hookUninstall(),
  },
  {
    name: 'experiment_list',
    description: 'List experiments, optionally filtered by status.',
    parameters: objectSchema({
      status: text('Experiment status: ' + EXPERIMENT_STATUSES.join(', ') + '.'),
    }),
    call: (api, args) => api.experiments.experimentList(args),
  },
  {
    name: 'experiment_start',
    description: 'Start an experiment: a running record and an experiment_started event in one transaction.',
    parameters: objectSchema({
      name: text('Lever/setting key, e.g. review.wipLimit.'),
      arm: integer('Arm A/B: 0 (A) or 1 (B); omit for none.', 0),
      rulesVersion: text('Rules version recorded with the experiment.'),
    }, ['name']),
    call: (api, args) => api.experiments.experimentStart(args),
  },
  {
    name: 'experiment_stop',
    description: 'Stop a running experiment with a reason; a second stop is refused.',
    parameters: objectSchema({
      id: text('Experiment id.'),
      reason: text('Why the experiment stops.'),
    }, ['id', 'reason']),
    call: (api, args) => api.experiments.experimentStop(args),
  },
  {
    name: 'improvement_list',
    description: 'List improvement candidates with path, status, effect and archive; filters by status and path.',
    parameters: objectSchema({
      status: text('Status: open, active, confirmed, reverted, archived.'),
      path: text('Path: inject, card, practice.'),
      limit: integer('Maximum candidates to return (default 100).', 1),
    }),
    call: (api, args) => api.improvements.improvementList(args),
  },
  {
    name: 'improvement_choose',
    description: 'Choose exactly one path for a candidate (inject | card | practice) and pre-register its metric and effect window; the §15.6 inject budget is enforced.',
    parameters: objectSchema({
      id: integer('Improvement candidate id.', 1),
      path: text('inject | card | practice.'),
      ref: text('Concrete artifact: inject rule id, card id or practice tag.'),
      metric: text('Metric to measure (default: the source signal).'),
      windowFrom: text('Measurement window start ISO-8601 (default: now).'),
      windowTo: text('Measurement window end ISO-8601 (default: now + effect window).'),
    }, ['id', 'path', 'ref']),
    call: (api, args) => api.improvements.improvementChoose(args),
  },
  {
    name: 'improvement_close',
    description: 'Close an improvement: evaluate its effect (confirmed stays, no effect/expired is archived with an epitaph) or archive it with an explicit epitaph.',
    parameters: objectSchema({
      id: integer('Improvement candidate id.', 1),
      epitaph: text('Archive reason; without it the effect is evaluated.'),
    }, ['id']),
    call: (api, args) => api.improvements.improvementClose(args),
  },
  {
    name: 'notification_list',
    description: 'List orchestrator notifications, newest first, with the unread count; unackedOnly hides acknowledged ones.',
    parameters: objectSchema({
      unackedOnly: boolean('Only notifications not acknowledged yet.'),
    }),
    call: (api, args) => api.notifications.notificationList(args),
  },
  {
    name: 'notification_ack',
    description: 'Mark a notification as read; repeating it is idempotent and keeps the first ack time.',
    parameters: objectSchema({ id: text('Notification id.') }, ['id']),
    call: (api, args) => api.notifications.notificationAck(args),
  },
  {
    name: 'notification_ack_all',
    description: 'Mark every unread notification as read; repeating it is idempotent (empty acked, counter 0).',
    parameters: objectSchema(),
    call: (api, args) => api.notifications.notificationAckAll(args),
  },
]);

/**
 * Определения A-среза: актор и store разрешаются на каждом вызове из exec.
 *
 * @param {object} params
 *   workspace - createWorkspaceScope(); catalog - async () => string[] каталог моделей профиля;
 *   provider - GitProvider релизов (по умолчанию manual: статус CI вводит владелец);
 *   liveAgents - адаптер живых субагентов сессии DSH ({list(caller, signal), send(caller, name, text, signal)});
 *   agentNameOf - резолвер имени субагента по exec.agent (k5971; header.id - id сессии, не имя);
 *   cwdOf - резолвер ЭФФЕКТИВНОГО каталога сессии (k5971; header.cwd неизменен и у worktree-сессии
 *     остаётся главным checkout, а рабочая директория живёт в проекции workingDirectory).
 * @returns {object[]} определения для ctx.tools.register.
 */
export function createToolDefinitions({
  workspace, catalog, provider = createManualProvider(), liveAgents = null, modelProbe = null,
  agentNameOf = null, cwdOf = null,
}) {
  if (!workspace || typeof workspace.rootOf !== 'function' || typeof workspace.storeFor !== 'function') {
    throw new TypeError('createToolDefinitions.workspace: нужен createWorkspaceScope()');
  }
  if (typeof catalog !== 'function') throw new TypeError('createToolDefinitions.catalog: функция каталога моделей обязательна');
  if (modelProbe !== null && typeof modelProbe !== 'function') throw new TypeError('createToolDefinitions.modelProbe: функция реальной пробы или null');
  if (agentNameOf !== null && typeof agentNameOf !== 'function') throw new TypeError('createToolDefinitions.agentNameOf: функция или null');
  if (cwdOf !== null && typeof cwdOf !== 'function') throw new TypeError('createToolDefinitions.cwdOf: функция или null');

  /**
   * Каталог для пула: сбой каталога не отказ всех пуловых инструментов - pool_show без него
   * честно отдаёт status unknown, а pool_change отказывает CONFIG (pool.mjs).
   * model_catalog при этом по-прежнему отказывает CONFIG: ему каталог и есть результат.
   */
  const catalogOrNull = async () => {
    try {
      return await catalog();
    } catch {
      return null;
    }
  };

  const liveFor = (exec) => {
    if (!liveAgents) return null;
    const caller = exec?.agent ?? null;
    const signal = exec?.signal;
    // k5890: вызов ведущего агента запоминает caller, чтобы фоновый снимок живости
    // (guard/drift CLI) обновлялся без явного caller; вызовы субагентов его не перетирают.
    if (caller && actorKind(exec).actor === 'lead') liveAgents.remember?.(caller);
    return {
      list: () => liveAgents.list(caller, signal),
      send: (name, text) => liveAgents.send(caller, name, text, signal),
      // k5932: владелец (корневая сессия/лид) для heartbeat в общем store.
      ownerOf: () => (typeof liveAgents.ownerOf === 'function' ? liveAgents.ownerOf(caller ?? undefined) : null),      ...(typeof liveAgents.start === 'function'
        ? { start: (spec) => liveAgents.start(caller, spec, signal) }
        : {}),
      ...(typeof liveAgents.stop === 'function'
        ? { stop: (name) => liveAgents.stop(caller, name, signal) }
        : {}),
    };
  };

  const apiFor = (root, exec) => {
    const { actor, agent } = actorKind(exec, agentNameOf);
    const store = workspace.storeFor(root);
    // k5971: эффективный каталог сессии (проекция workingDirectory), а не неизменный header.cwd:
    // в worktree заголовок хранит исходный проект, и slice_commit искал файлы в главном checkout.
    const resolvedCwd = typeof cwdOf === 'function' ? cwdOf(exec) : null;
    const cwd = typeof resolvedCwd === 'string' && resolvedCwd.trim()
      ? resolvedCwd
      : exec?.agent?.session?.header?.cwd ?? root;
    const cards = createCardTools({ store, actor, agent, root });
    const flow = createFlowTools({ store, actor, agent, root });
    let release;
    return {
      cards,
      briefs: createBriefTools({ store, agent }),
      settings: createSettingTools({ store, actor, agent }),
      config: createConfigTools({ store, actor, agent, root }),
      experiments: createExperimentTools({ store, actor }),
      improvements: createImprovementTools({ store, actor }),
      attachments: createAttachmentTools({ store, root, actor, agent }),
      board: createBoardIoTools({ store, actor }),
      flow,
      // Лениво: runtime требует store.releases, и его отсутствие не должно ломать остальные инструменты.
      // k5995: те же хост-адаптеры, что у панели, - команды проверок и пуш исполняются в корне проекта.
      get release() {
        return (release ??= createReleaseRuntime({ store, actor, provider, ...createReleaseAdapters(root) }));
      },
      soul: createSoulTools({ store, actor, agent }),
      metrics: createMetricTools({ store, actor }),
      tick: { tickReport: (args = {}) => buildTickReport({ store, now: args.now ? new Date(args.now) : new Date(), root }) },
      spawn: createSpawnTools({ store, actor, agent, liveAgents: liveFor(exec), root }),
      ci: createCiTools({ store, actor, provider }),
      maintenance: createMaintenanceTools({ store, actor, root }),
      notifications: createNotificationTools({ store, actor }),
      models: createModelTools({ catalog }),
      pool: async () => createPoolTools({ store, actor, modelCatalog: await catalogOrNull(), probe: modelProbe }),
      guard: createGuardTools({ root, exec, liveAgents: liveFor(exec), store }),
      journals: createJournalTools({ root, store, actor }),
      reviews: createReviewTools({ store, root, actor }),
      hooks: createHookTools({ root }),
      worktree: createWorktreeTools({ root, store, actor, agent }),
      git: createGitTools({ root, store, actor, agent, cwd }),
      finalize: createFinalizeTools({ store, root, cwd, actor, agent, flow, cards }),
    };
  };

  return SPECS.map((spec) => defineTool({
    name: spec.name,
    description: spec.description,
    parameters: spec.parameters,
    render: RENDER_BY_NAME[spec.name],
    async invoke(args, exec) {
      const api = apiFor(workspace.rootOf(exec), exec);
      return spec.call(api, args);
    },
  }));
}
