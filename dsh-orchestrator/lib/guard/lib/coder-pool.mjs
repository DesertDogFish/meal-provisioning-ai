/**
 * k2089: пул кодеров сессии - ОДИН файл, который читают guard и spawn-guard.
 *
 * Формат: scripts/process-config.json → pool (legacy-фолбэк: tmp/coder-pool.json):
 *   { "size": 2, "members": ["coder-a", "coder-b"], "approvedBy": "владелец", "date": "2026-12-12" }
 *
 * Владелец ещё отвечает на вопросы (сколько кодеров, входит ли ревьюер, worktree),
 * поэтому безопасный дефолт - 2 кодера без объявленного состава: правила работают,
 * а файл переопределяет их позже без правки кода.
 */
import { loadProcessConfig } from '../../session-settings.mjs';

export const POOL_FILE = 'tmp/coder-pool.json';
export const DEFAULT_POOL = {
  size: 2, members: [], models: {}, modelUnits: [], modelsForm: null, reviewer: 1,
  branch: 'main', deliverySince: null,
  reviewRequiredForUi: true, uiCardsOnlyForImageModels: true, reviewMinPriority: 'high',
  approvedBy: '', date: '', worktreePolicy: '',
};

/** Смесь моделей по слотам: [{model, declared, slots}] в порядке первого появления. */
function mixRows(members = [], models = {}) {
  const mix = [];
  const byModel = new Map();
  for (const slot of members) {
    const model = typeof models[slot] === 'string' ? models[slot].trim() : '';
    if (!model) continue;
    let row = byModel.get(model);
    if (!row) {
      row = { model, declared: 0, slots: [] };
      byModel.set(model, row);
      mix.push(row);
    }
    row.declared++;
    row.slots.push(slot);
  }
  return mix;
}

/**
 * process-14.12: слот пула для фактического агента. Имена расходятся суффиксами
 * (coder-3b, coder-1p - новые запуски тех же слотов, coder-2d-2 - TTL-пересоздание):
 * слот - первое объявленное имя, которое получается снятием этих суффиксов.
 */
export function poolSlotForAgent(agent, members = []) {
  const list = members ?? [];
  let name = String(agent ?? '');
  while (name) {
    if (list.includes(name)) return name;
    const noNumber = name.replace(/-\d+$/, '');
    if (noNumber !== name) name = noNumber;
    else if (name.length > 1 && /[a-zA-Z]$/.test(name)) name = name.slice(0, -1);
    else return null;
  }
  return null;
}
/** Дефолт порога предупреждения о большой сумме maxWorkers (agents.maxWorkersWarn). */
export const MAX_WORKERS_WARN = 12;

/** Порог предупреждения: явный аргумент → agents.maxWorkersWarn из process-config → 12. */
function warnLimit(explicit) {
  if (Number.isInteger(explicit) && explicit > 0) return explicit;
  const fromConfig = Number(loadProcessConfig()?.agents?.maxWorkersWarn);
  return Number.isInteger(fromConfig) && fromConfig > 0 ? fromConfig : MAX_WORKERS_WARN;
}

/**
 * k4670: сколько кодеров модель пускает одновременно. maxWorkers - необязательный
 * кап на модель (0 = модель только для ревью); дефолт - count: штука модели = 1 кодер.
 * k4691: верхнего потолка нет - предел задают числа конфига, большая сумма только
 * предупреждается (warnings в parsePool), а не отклоняется.
 */
export function maxWorkersOf(unit = {}) {
  const count = Number(unit?.count);
  // k5947: count 0 - модель выключена: кодеров не держит, maxWorkers из записи не действует.
  if (Number.isInteger(count) && count === 0) return 0;
  const n = Number(unit?.maxWorkers);
  if (Number.isInteger(n) && n >= 0) return n;
  return Number.isInteger(count) && count > 0 ? count : 0;
}

/**
 * k4691: WIP кодеров - просто сумма maxWorkers (потолка в коде нет). Модель с
 * maxWorkers 0 в сумму не входит: она только ревьюит. Пустой состав или сумма 0 -
 * безопасный дефолт 1, чтобы пул не был нулевым.
 */
export function poolSizeOf(units = []) {
  const list = Array.isArray(units) ? units : [];
  const sum = list.reduce((n, u) => n + maxWorkersOf(u), 0);
  if (sum > 0) return sum;
  // k5947: все модели выключены (count 0) - ёмкости нет; иначе безопасный дефолт 1.
  return list.length && list.every((u) => Number(u?.count) === 0) ? 0 : 1;
}

/**
 * Разбор файла пула: null/пусто -> дефолт 2 и «не объявлен»; кривой JSON - тоже дефолт с причиной.
 * k4691: maxWorkersWarn (обычно agents.maxWorkersWarn) - порог предупреждения о большой сумме;
 * warnings не блокируют, problems - ошибки конфига.
 */
export function parsePool(text, { maxWorkersWarn } = {}) {
  const warnAt = warnLimit(maxWorkersWarn);
  if (text == null || !String(text).trim()) return { pool: { ...DEFAULT_POOL }, declared: false, problems: [], warnings: [] };
  let raw;
  try {
    raw = JSON.parse(String(text));
  } catch (e) {
    return { pool: { ...DEFAULT_POOL }, declared: false, problems: ['пул не разобран: ' + e.message], warnings: [] };
  }
  const problems = [];
  const warnings = [];
  const members = [...new Set(Array.isArray(raw?.members) ? raw.members.filter((m) => typeof m === 'string' && m.trim()) : [])];
  let models = {};
  let modelUnits = [];
  let modelsForm = null;
  let size;
  let reviewer;
  if (Array.isArray(raw?.models)) {
    // Новый формат: models: [{model, count}] - штука модели = 1 кодер + 1 ревьюер.
    modelsForm = 'units';
    for (const [i, u] of raw.models.entries()) {
      const model = typeof u?.model === 'string' ? u.model.trim() : '';
      const count = Number(u?.count);
      if (!model) { problems.push(`models[${i}]: нужна модель (model)`); continue; }
      // k5947: count 0 - модель выключена (запись остаётся в пуле).
      if (!Number.isInteger(count) || count < 0) { problems.push(`models[${i}] (${model}): count - целое >= 0`); continue; }
      // k4670: maxWorkers - кап кодеров на модель; дефолт count, 0 = только ревью.
      let maxWorkers = count;
      if (u?.maxWorkers != null) {
        const mw = Number(u.maxWorkers);
        if (!Number.isInteger(mw) || mw < 0) problems.push(`models[${i}] (${model}): maxWorkers - целое >= 0`);
        else maxWorkers = mw;
      }
      const row = modelUnits.find((x) => x.model === model);
      if (row) { row.count += count; row.maxWorkers += maxWorkers; row.supportsImages = row.supportsImages || u?.supportsImages === true; }
      else modelUnits.push({ model, count, maxWorkers, supportsImages: u?.supportsImages === true });
    }
    const total = modelUnits.reduce((n, u) => n + u.count, 0);
    const workers = modelUnits.reduce((n, u) => n + maxWorkersOf(u), 0);
    if (!modelUnits.length) problems.push('models: ни одной модели');
    // k5947: полностью выключенный пул - легальное (временное) состояние, но нулевой ёмкости: предупреждение.
    else if (!total) warnings.push('models: все модели выключены (count 0) - 0 слотов пула');
    // k4691: потолка нет - большую сумму владельца только предупреждаем
    // (ресурсы машины), конфиг не отклоняем: предел задают числа, а не код.
    if (workers > warnAt) warnings.push(`models: сумма maxWorkers ${workers} > ${warnAt} - проверь ресурсы машины (agents.maxWorkersWarn)`);
    // k4670: WIP кодеров - сумма maxWorkers (правило k4662), а не сумма count:
    // count считает штуки модели вместе с ревьюерами и завышал бы предел одновременных.
    size = poolSizeOf(modelUnits);
    reviewer = total; // каждая штука модели даёт одного ревьюера
    // Слоты-имена - по штукам модели (total), а не по WIP: maxWorkers режет одновременность,
    // но имя для каждого кодера остаётся.
    if (!members.length) {
      for (let i = 0; i < total; i++) members.push('coder-' + (i + 1));
    } else if (members.length < total) {
      problems.push(`members: ${members.length} имён на ${total} слотов пула`);
    }
    let idx = 0;
    for (const u of modelUnits) {
      for (let k = 0; k < u.count && idx < members.length; k++, idx++) models[members[idx]] = u.model;
    }
  } else {
    // Старый формат: size + members + models по слотам (legacy, обратная совместимость).
    size = Number(raw?.size);
    if (!Number.isInteger(size) || size < 1) problems.push('size: нужно целое >= 1');
    else if (size > warnAt) warnings.push(`size ${size} > ${warnAt} - проверь ресурсы машины (agents.maxWorkersWarn)`);
    if (!members.length) problems.push('members: объяви весь состав при запуске первого кодера');
    if (raw?.models && typeof raw.models === 'object') {
      modelsForm = 'slots';
      for (const [slot, model] of Object.entries(raw.models)) {
        if (typeof model !== 'string' || !model.trim()) continue;
        if (!members.includes(slot)) problems.push(`models: ${slot} не в members`);
        else models[slot] = model.trim();
      }
      for (const m of members) {
        if (!models[m]) problems.push(`models: для ${m} не объявлена модель`);
      }
    }
    reviewer = Number(raw?.reviewer ?? 1);
    if (!Number.isInteger(reviewer) || reviewer < 0) problems.push('reviewer: нужно целое >= 0');
    modelUnits = mixRows(members, models).map((r) => ({ model: r.model, count: r.declared, supportsImages: raw?.supportsImages?.[r.model] === true }));
  }
  if (!raw?.approvedBy) problems.push('approvedBy: кто согласовал пул');
  if (!raw?.date) problems.push('date: когда согласован');
  if (!raw?.worktreePolicy) problems.push('worktreePolicy: all-coders (владелец 12.12.2026)');
  const branch = typeof raw?.branch === 'string' && raw.branch.trim() ? raw.branch.trim() : DEFAULT_POOL.branch;
  const PRIORITIES = ['low', 'medium', 'high', 'critical'];
  const reviewMinPriority = PRIORITIES.includes(String(raw?.reviewMinPriority ?? '')) ? String(raw.reviewMinPriority) : DEFAULT_POOL.reviewMinPriority;
  if (raw?.reviewMinPriority != null && !PRIORITIES.includes(String(raw.reviewMinPriority))) {
    problems.push('reviewMinPriority: одно из ' + PRIORITIES.join('|') + ' (сейчас ' + raw.reviewMinPriority + ')');
  }
  const msc = raw?.midSessionChange;
  if (msc && msc.allowed === true && (!raw?.approvedBy || !raw?.date)) {
    problems.push('midSessionChange: смена пула посреди сессии без отметки согласования (approvedBy + date)');
  }
  if (msc && msc.requiresApproval && msc.requiresApproval !== 'owner') {
    problems.push('midSessionChange: requiresApproval может быть только owner (сейчас ' + msc.requiresApproval + ')');
  }
  return {
    pool: {
      // k5947: 0 - все модели выключены; иначе прежний дефолт для неразобранного пула.
      size: Number.isInteger(size) && size >= 0 ? size : DEFAULT_POOL.size,
      members,
      models,
      modelUnits,
      modelsForm,
      reviewer: Number.isInteger(reviewer) && reviewer >= 0 ? reviewer : 1,
      branch,
      reviewRequiredForUi: raw?.reviewRequiredForUi !== false,
      uiCardsOnlyForImageModels: raw?.uiCardsOnlyForImageModels !== false,
      reviewMinPriority,
      deliverySince: typeof raw?.deliverySince === 'string' && raw.deliverySince.trim() ? raw.deliverySince.trim() : null,
      approvedBy: String(raw?.approvedBy ?? ''),
      date: String(raw?.date ?? ''),
      worktreePolicy: String(raw?.worktreePolicy ?? ''),
      midSessionChange: msc ?? null,
    },
    declared: true,
    problems,
    warnings,
  };
}

/**
 * k2529: какие причины простоя вообще принимаются. Правило владельца «пул по максимуму»
 * значит, что «устал» или «дорого» - не причина; простой допустим, только если подходящей
 * карточки нет: у неё нет файла задачи, она заблокирована или её файлы заняты карточкой в Review.
 */
export const SHORTFALL_REASONS = [
  { id: 'no-file', label: 'нет файла', pattern: /(?:нет|без)\s+файла|файл\s+задачи\s+(?:не\s+найден|не\s+создан)/i },
  { id: 'blocked', label: 'заблокирована', pattern: /заблокирован/i },
  { id: 'file-overlap', label: 'пересечение файлов', pattern: /пересечен|конфликт\s+файлов|общи[ех]\s+файл|файл[а-я]*\s+.*(?:занят|совпада)|в\s+Review/i },
];

/**
 * Разбор причины простоя: принимается только «нет подходящей карточки» с категорией
 * (нет файла / заблокирована / пересечение файлов) и причиной после неё.
 */
export function parseShortfallReason(reason = '') {
  const text = String(reason).trim();
  if (!/нет\s+подходящей/i.test(text)) {
    return { ok: false, id: null, label: null, detail: '', problem: 'общее обоснование: принимается только «нет подходящей карточки» (нет файла / заблокирована / пересечение файлов с карточкой в Review)' };
  }
  const hit = SHORTFALL_REASONS.find((r) => r.pattern.test(text));
  if (!hit) {
    return { ok: false, id: null, label: null, detail: '', problem: 'не указана причина: нет файла / заблокирована / пересечение файлов с карточкой в Review' };
  }
  const at = text.search(hit.pattern);
  const tail = text.slice(at).replace(hit.pattern, '').replace(/^[\s)\]:\-–—]+/, '').replace(/[)\]]+$/, '').trim();
  if (tail.length < 3) {
    return { ok: false, id: hit.id, label: hit.label, detail: '', problem: 'нет причины после «' + hit.label + '»: что именно ждём и до какого срока' };
  }
  return { ok: true, id: hit.id, label: hit.label, detail: tail, problem: '' };
}

/**
 * Обоснование простоя в последнем ретро: «простой обоснован до <ISO>: нет подходящей карточки
 * (<нет файла|заблокирована|пересечение файлов>: причина)». Срок обязателен: старое
 * обоснование само перестаёт действовать, а общий текст не принимается.
 */
export function shortfallJustification(retroText = '', now = new Date()) {
  const text = String(retroText);
  const lastEntry = text.slice(Math.max(0, text.lastIndexOf('## Итерация')));
  const matches = [...lastEntry.matchAll(/простой обоснован до ([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z)[:\s]*([^\n]*)/gi)];
  const last = matches.length ? matches[matches.length - 1] : null;
  if (!last) return { justified: false, reason: '', deadline: null, category: null, problem: '' };
  const deadline = last[1];
  const reason = String(last[2]).trim();
  if (!(new Date(deadline) > now)) return { justified: false, reason, deadline, category: null, problem: 'срок обоснования истёк' };
  const parsed = parseShortfallReason(reason);
  return { justified: parsed.ok, reason, deadline, category: parsed.id, problem: parsed.problem };
}

/**
 * Не хватает кодеров до WIP? Обоснование из ретро снимает замечание только по правилам k2529.
 * k4670: pool.size - уже WIP (сумма maxWorkers, правило k4662), поэтому лимит читается здесь.
 */
export function poolShortfall({ pool = DEFAULT_POOL, activeCoders = 0, retroText = '', now = new Date() } = {}) {
  const just = shortfallJustification(retroText, now);
  return {
    short: activeCoders < pool.size,
    justified: just.justified,
    reason: just.reason,
    problem: just.problem,
    category: just.category,
    deadline: just.deadline,
    activeCoders,
    size: pool.size,
    free: Math.max(0, pool.size - activeCoders),
  };
}

/**
 * k2529: загрузка пула для дашборда - «пул: занято X из Y» и список свободных слотов.
 * active - имена активных кодеров (из tasks/metrics-raw.jsonl); без состава в файле
 * пула свободные слоты называются номерами, а не выдуманными именами.
 */
export function poolLoad({ pool = DEFAULT_POOL, active = [] } = {}) {
  const activeNames = [...new Set((active ?? []).filter(Boolean))];
  const members = Array.isArray(pool.members) ? pool.members : [];
  const declared = members.length > 0;
  const busySlots = new Set();
  const outside = [];
  for (const name of activeNames) {
    if (!declared) {
      busySlots.add(name);
      continue;
    }
    const slot = poolSlotForAgent(name, members);
    if (slot) busySlots.add(slot);
    else outside.push(name);
  }
  const busy = declared ? busySlots.size : Math.min(busySlots.size, pool.size);
  // size - это WIP (сумма maxWorkers), а имён слотов может быть больше: свободных
  // показываем ровно на остаток WIP, иначе дашборд предложит слот, которого нет.
  const free = declared
    ? members.filter((m) => !busySlots.has(m)).slice(0, Math.max(0, pool.size - busy))
    : Array.from({ length: Math.max(0, pool.size - busy) }, (_, i) => 'слот ' + (i + 1));
  return {
    busy,
    size: pool.size,
    free,
    outside,
    line: 'пул: занято ' + busy + ' из ' + pool.size,
    freeLine: free.length ? 'свободные слоты: ' + free.join(', ') : 'свободных слотов нет',
    outsideLine: outside.length ? 'вне пула: ' + outside.join(', ') : '',
  };
}

/** k3670: объявленная смесь моделей пула — сколько слотов на каждую модель (в порядке members). */
export function poolModelMix(pool = DEFAULT_POOL) {
  const members = Array.isArray(pool?.members) ? pool.members : [];
  const models = pool?.models && typeof pool.models === 'object' ? pool.models : {};
  return mixRows(members, models);
}

/** Штуки моделей пула: [{model, count}] - каждая штука = 1 кодер + 1 ревьюер. */
export function poolUnits(pool = DEFAULT_POOL) {
  if (Array.isArray(pool?.modelUnits) && pool.modelUnits.length) return pool.modelUnits;
  return poolModelMix(pool).map((r) => ({ model: r.model, count: r.declared }));
}

/**
 * Модели пула с поддержкой картинок: UI-карточки идут только им (если такие в пуле есть).
 * k4670: модель с maxWorkers 0 - только для ревью, кодеру на ней места нет.
 */
export function poolImageModels(pool = DEFAULT_POOL) {
  return poolUnits(pool).filter((u) => u?.supportsImages === true && maxWorkersOf(u) > 0).map((u) => u.model);
}

/**
 * k3670: занятость по фактическим моделям активных кодеров. Имя агента — только метка:
 * слот определяется моделью его замера (role reviewer слоты не занимает).
 */
export function poolModelLoad({ pool = DEFAULT_POOL, active = [] } = {}) {
  // k4670: declared - это maxWorkers (сколько кодеров модель держит), а не count:
  // count считает и ревьюеров, поэтому WIP по нему был бы завышен.
  const mix = poolModelMix(pool);
  const rows = poolUnits(pool).map((u) => {
    const row = mix.find((r) => r.model === u.model);
    const declared = maxWorkersOf(u);
    return { model: u.model, count: u.count, slots: row?.slots ?? [], declared, busy: 0, free: declared };
  });
  const byModel = new Map(rows.map((r) => [r.model, r]));
  const undeclared = [];
  for (const rec of active ?? []) {
    if ((rec?.role || 'coder') !== 'coder') continue;
    const model = typeof rec?.model === 'string' ? rec.model.trim() : '';
    if (!model || !rows.length) continue;
    const row = byModel.get(model);
    if (!row) {
      undeclared.push({ agent: String(rec?.agent ?? ''), model });
      continue;
    }
    row.busy++;
    row.free = Math.max(0, row.declared - row.busy);
  }
  const freeModels = rows.filter((r) => r.free > 0).map((r) => r.model);
  return {
    rows,
    total: rows.reduce((n, r) => n + r.busy, 0),
    declared: rows.reduce((n, r) => n + r.declared, 0),
    freeModels,
    undeclared,
    line: rows.length ? 'смесь моделей: ' + rows.map((r) => r.model + ' ' + r.busy + '/' + r.declared).join(', ') : '',
    freeLine: rows.length ? (freeModels.length ? 'свободен слот на ' + freeModels.join(', ') : 'свободных слотов нет') : '',
  };
}

/**
 * Строка для отчёта: объявлен пул или работает дефолт.
 * k4691: warnings парсера (большая сумма maxWorkers) идут в ту же строку - guard и
 * spawn-guard зовут poolLine(info) и предупреждение видно без правки их кода.
 */
export function poolLine({ pool = DEFAULT_POOL, declared = false, warnings = [] } = {}) {
  const who = pool.members.length ? pool.members.join(', ') : 'состав не объявлен';
  const rev = pool.reviewer ? ' + ревьюер ' + pool.reviewer : '';
  const wt = pool.worktreePolicy ? ' · worktree: ' + pool.worktreePolicy : '';
  const mid = pool.midSessionChange?.allowed ? ' · смена состава: ' + (pool.midSessionChange.requiresApproval || 'owner') : '';
  const mix = declared ? poolUnits(pool) : [];
  const mixLine = mix.length ? ' · смесь: ' + mix.map((r) => r.model + ' ×' + r.count).join(', ') : '';
  const slots = declared && pool.members.length !== pool.size ? ' · слотов: ' + pool.members.length : '';
  const branch = pool.branch ? ' · ветка: ' + pool.branch : '';
  const warn = (warnings ?? []).length ? ' · ⚠ ' + warnings.join('; ') : '';
  return 'пул ' + pool.size + (declared ? ' (' + who + ')' + rev + wt + mid + branch + mixLine + slots : ' по умолчанию (не объявлен: ' + POOL_FILE + ')') + warn;
}
