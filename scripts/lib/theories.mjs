/**
 * Реестр теорий «на проверку» из отчётов агентов: один владелец формата.
 *
 * Блок отчёта задаёт инжект брифа (renderTheoryTemplate), CLI scripts/theories.mjs
 * разбирает его и дописывает запись в tasks/theories.jsonl, дашборд читает тот же
 * журнал и показывает очередь. Здесь только чистые функции: файл и argv - в CLI.
 */

export const THEORY_REGISTRY = 'tasks/theories.jsonl';
export const THEORY_STATUS_PENDING = 'ждёт проверки';

/** Стандартный блок отчёта: ровно 4 поля, которые можно проверить. */
export function renderTheoryTemplate() {
  return [
    '### Теория для проверки',
    '- наблюдал: <факт с числами: сколько, где, при каких условиях>',
    '- объясняет: <механизм: почему это происходит>',
    '- как проверить: <предсказание> · мерить: <команда/метрика/порог>',
    '- если подтвердится: <что изменится в процессе или коде>',
    'Если теории нет: `- наблюдал: нет` и `- объясняет: почему проверять нечего`.',
  ].join('\n');
}

const LABELS = [
  ['observed', 'наблюдал'],
  ['mechanism', 'объясняет'],
  ['prediction', 'как проверить'],
  ['impact', 'если подтвердится'],
];

const LABEL_TO_KEY = new Map(LABELS.map(([key, label]) => [label, key]));

/** Строка поля блока: `- **наблюдал:** текст` (markdown-обвязка не мешает). */
function matchField(line) {
  const m = String(line).match(/^\s*(?:[-*+]\s*)?(?:\*\*)?([^:*]+?)(?:\*\*)?\s*:\s*(.*)$/);
  if (!m) return null;
  const label = m[1].trim().toLowerCase().replace(/[.,;]+$/, '');
  const key = LABEL_TO_KEY.get(label);
  return key ? { key, value: m[2].trim() } : null;
}

/** «как проверить» несёт предсказание и меру: `<предсказание> · мерить: <чем>`. */
function splitCheck(value) {
  const text = String(value ?? '').trim();
  const m = text.match(/^(.*?)(?:\s*[·;]\s*|\s+)мерить\s*:\s*(.+)$/i);
  return m ? { prediction: m[1].trim(), measure: m[2].trim() } : { prediction: text, measure: '' };
}

const isEmptyObserved = (value) => /^(нет|нет теории|не было|отсутствует)(\s|$|[.,;:—-])/i.test(String(value ?? '').trim());

/**
 * Разбор блока «Теория для проверки» из отчёта.
 * Возвращает { found, empty, theory, reason, errors }: пустой блок (наблюдал: нет) -
 * валидный ответ отчёта, но в реестр не идёт; ошибки - что дописать.
 */
export function parseTheoryBlock(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const start = lines.findIndex((l) => /Теория для проверки/i.test(l));
  if (start < 0) return { found: false, empty: false, theory: null, errors: ['нет блока «Теория для проверки»'] };

  const fields = {};
  let current = null;
  for (const line of lines.slice(start + 1)) {
    if (/^\s*#{1,6}\s+/.test(line) || /^\s*---\s*$/.test(line)) break;
    const hit = matchField(line);
    if (hit) {
      current = hit.key;
      fields[current] = hit.value;
      continue;
    }
    if (!line.trim()) continue;
    // Новый пункт списка после полей - блок кончился: хвост отчёта не приклеиваем.
    if (/^\s*[-*+]\s+/.test(line)) break;
    if (current) fields[current] = (fields[current] + ' ' + line.trim()).trim();
  }

  if (isEmptyObserved(fields.observed)) {
    const rest = String(fields.observed ?? '').replace(/^(?:нет(?: теории)?|не было|отсутствует)\s*[.:;,!—-]?\s*/i, '').trim();
    return { found: true, empty: true, theory: null, reason: (fields.mechanism || fields.impact || rest || '').trim(), errors: [] };
  }

  const check = splitCheck(fields.prediction);
  const theory = {
    observed: fields.observed ?? '',
    mechanism: fields.mechanism ?? '',
    prediction: check.prediction,
    measure: check.measure,
    impact: fields.impact ?? '',
  };
  const errors = [];
  if (!theory.observed) errors.push('нет поля «наблюдал» (факт с числами)');
  if (!theory.mechanism) errors.push('нет поля «объясняет» (механизм)');
  if (!theory.prediction) errors.push('нет поля «как проверить» (предсказание)');
  if (theory.prediction && !theory.measure) errors.push('в «как проверить» нет «· мерить: <чем мерить>»');
  if (!theory.impact) errors.push('нет поля «если подтвердится» (что изменится)');
  return { found: true, empty: false, theory, errors };
}

/** Записи JSONL: битая строка пропускается, а не рушит очередь. */
export function parseTheoryLog(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter(Boolean);
}

/** Теория ещё ждёт проверки (статус этапа 1; этап 2 расширит статусы). */
export const isPendingTheory = (record) => /^ждёт проверки/i.test(String(record?.status ?? ''));

export function nextTheoryId(records = []) {
  let max = 0;
  for (const r of records) {
    const m = String(r?.id ?? '').match(/^T-(\d+)$/i);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return 'T-' + String(max + 1).padStart(4, '0');
}

const keyOf = (t) => [t.card, t.agent, t.observed, t.mechanism, t.prediction]
  .map((v) => String(v ?? '').trim().replace(/\s+/g, ' '))
  .join('\n');

/**
 * Разобрать отчёт и решить, что дописать в реестр.
 * Возвращает { written, entry?, line?, reason?, empty?, errors? } - без исключений,
 * чтобы CLI и тесты видели один и тот же вердикт.
 */
export function addTheory({ registryText = '', card, agent, reportText, at = new Date().toISOString() }) {
  const errors = [];
  if (!card) errors.push('нужно --card <id>');
  if (!agent) errors.push('нужно --agent <имя>');
  if (errors.length) return { written: false, errors };

  const parsed = parseTheoryBlock(reportText);
  if (parsed.errors.length) return { written: false, errors: parsed.errors };
  if (parsed.empty) return { written: false, empty: true, reason: parsed.reason || 'теории нет' };

  const records = parseTheoryLog(registryText);
  const key = keyOf({ card, agent, ...parsed.theory });
  const duplicate = records.find((r) => isPendingTheory(r) && keyOf(r) === key);
  if (duplicate) return { written: false, reason: 'уже в реестре', entry: duplicate };

  const entry = {
    id: nextTheoryId(records),
    at,
    card,
    agent,
    status: THEORY_STATUS_PENDING,
    ...parsed.theory,
  };
  return { written: true, entry, line: JSON.stringify(entry) };
}

/** Очередь для дашборда: сколько, кто породил и какая старейшая. */
export function summarizeTheories(records = [], { now = new Date() } = {}) {
  const pending = records
    .filter(isPendingTheory)
    .map((r) => ({ ...r, atMs: Date.parse(r.at) }))
    .sort((a, b) => (Number.isFinite(a.atMs) ? a.atMs : Infinity) - (Number.isFinite(b.atMs) ? b.atMs : Infinity));
  const counts = new Map();
  for (const r of pending) {
    const agent = String(r.agent ?? '?');
    counts.set(agent, (counts.get(agent) ?? 0) + 1);
  }
  const byAgent = [...counts.entries()]
    .map(([agent, count]) => ({ agent, count }))
    .sort((a, b) => b.count - a.count || a.agent.localeCompare(b.agent));
  const oldest = pending[0] ?? null;
  const ageMin = oldest && Number.isFinite(oldest.atMs)
    ? Math.max(0, Math.round((new Date(now).getTime() - oldest.atMs) / 60000))
    : null;
  return {
    total: records.length,
    count: pending.length,
    pending,
    byAgent,
    oldest: oldest ? { ...oldest, ageMin } : null,
  };
}
