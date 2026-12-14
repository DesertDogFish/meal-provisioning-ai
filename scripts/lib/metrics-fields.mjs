/**
 * k2501: обязательный минимум строки метрики и правило «значение или причина».
 *
 * Зачем: пока поля необязательны, в журнал попадают строки-обрубки, и выводы о процессе
 * считаются по «—». Причина пишется в ту же ячейку: «нет данных: <причина>» - это факт
 * «не замерено и вот почему», а не пустое место. Прочерк без причины запрещён.
 */

/** Маркер причины в ячейке метрики. Один формат для журнала, дашборда и отказов. */
export const NA_PREFIX = 'нет данных:';

/** Обязательные поля итерации: ключ = имя флага metric.mjs/iteration-close. */
export const REQUIRED_FIELDS = [
  { key: 't-code', label: 'минут кода', hint: '--t-code' },
  { key: 't-review', label: 'минут ревью', hint: '--t-review или --review-na "<причина>"' },
  { key: 'files', label: 'файлов', hint: '--files (или --auto-scan)' },
  { key: 'lines', label: 'объём строк', hint: '--lines (или --auto-scan)' },
  { key: 'rounds', label: 'раундов', hint: '--rounds' },
  { key: 'gates', label: 'гейтов', hint: '--gates' },
  { key: 'model', label: 'модель', hint: '--model' },
  { key: 'kind', label: 'тип задачи', hint: '--kind' },
];

export const FIELD_KEYS = REQUIRED_FIELDS.map((f) => f.key);

const LABEL = Object.fromEntries(REQUIRED_FIELDS.map((f) => [f.key, f.label]));

/** Причина в каноническом виде: «нет данных: <причина>» (пробелы схлопнуты). */
export function naValue(reason) {
  return NA_PREFIX + ' ' + String(reason ?? '').replace(/\s+/g, ' ').trim();
}

export function isNaValue(value) {
  return String(value ?? '').trim().startsWith(NA_PREFIX);
}

/**
 * Состояние поля: заполнено значением / заполнено причиной / пусто / битая причина.
 * «0» - значение, «—» - нет. Причина без текста - не причина.
 */
export function fieldState(value) {
  const v = String(value ?? '').trim();
  if (!v || v === '—') return { filled: false };
  if (v.startsWith(NA_PREFIX)) {
    const reason = v.slice(NA_PREFIX.length).trim();
    return reason ? { filled: true, na: true, reason } : { filled: false, badNa: true };
  }
  return { filled: true, na: false, value: v };
}

/**
 * Разбор повторяемых --na "<поле>: <причина>".
 * Возвращает { specs: Map<поле, причина>, problems }.
 */
export function parseNaSpecs(list = []) {
  const specs = new Map();
  const problems = [];
  for (const raw of list) {
    const text = String(raw ?? '').trim();
    const m = text.match(/^([a-z][a-z-]*)\s*:\s*(.*)$/i);
    if (!m) {
      problems.push({ field: text, code: 'bad-na-spec' });
      continue;
    }
    const field = m[1].toLowerCase();
    const reason = m[2].trim();
    if (!FIELD_KEYS.includes(field)) {
      problems.push({ field, code: 'unknown-field' });
      continue;
    }
    if (!reason) {
      problems.push({ field, code: 'na-without-reason' });
      continue;
    }
    if (specs.has(field) && specs.get(field) !== reason) {
      problems.push({ field, code: 'na-duplicate' });
      continue;
    }
    specs.set(field, reason);
  }
  return { specs, problems };
}

/**
 * Проверка обязательных полей строки. values - сырые значения по ключам REQUIRED_FIELDS,
 * na - Map<поле, причина> из --na/--review-na.
 * Возвращает список проблем; пусто - строка полная.
 */
const REVIEW_NOT_MEASURED = /в том же ходе|тот же ход|без отдельного замера|отдельного замера нет|same turn/i;

export function validateMetricFields(values = {}, { na = new Map() } = {}) {
  const problems = [];
  for (const { key } of REQUIRED_FIELDS) {
    const state = fieldState(values[key]);
    const hasReason = na.has(key);
    if (state.badNa) {
      problems.push({ field: key, code: 'na-without-reason' });
    } else if (hasReason && state.filled) {
      problems.push({ field: key, code: 'value-and-na' });
    } else if (!state.filled && !hasReason) {
      problems.push({ field: key, code: 'missing' });
    } else if (hasReason && !String(na.get(key)).trim()) {
      problems.push({ field: key, code: 'na-without-reason' });
    } else if (hasReason && key === 'gates') {
      // Гейты либо реально запускались (явное число / stage gates), либо их 0 — причиной число не заменяется.
      problems.push({ field: key, code: 'gates-na-forbidden' });
    } else if (hasReason && key === 't-review' && REVIEW_NOT_MEASURED.test(String(na.get(key)))) {
      // «Ревью в том же ходе» — не причина отсутствия замера: ревьюер (включая оркестратора)
      // обязан записать минуты (agent-timer reviewer / review-record --minutes).
      problems.push({ field: key, code: 'review-not-measured' });
    }
  }
  for (const key of na.keys()) {
    if (!FIELD_KEYS.includes(key)) problems.push({ field: key, code: 'unknown-field' });
  }
  return problems;
}

/** Проблема человеческим языком: что не так и что сделать. */
export function describeProblem(p) {
  const name = LABEL[p.field] ? p.field + ' (' + LABEL[p.field] + ')' : p.field;
  switch (p.code) {
    case 'missing':
      return name + ': не заполнено - нужен замер или причина (--na "' + p.field + ': <причина>")';
    case 'value-and-na':
      return name + ': одновременно значение и причина - оставь одно';
    case 'na-without-reason':
      return name + ': причина пустая - «' + NA_PREFIX + '» без текста не считается';
    case 'gates-na-forbidden':
      return name + ': гейты нельзя заменять причиной - укажи явное число --gates N (0, если гейтов не было) или запиши stage gates';
    case 'review-not-measured':
      return name + ': «ревью в том же ходе» не считается причиной - замерь ревью (agent-timer start --role reviewer … finish, review-record --minutes или --t-review)';
    case 'unknown-field':
      return p.field + ': неизвестное поле - обязательные: ' + FIELD_KEYS.join(', ');
    case 'bad-na-spec':
      return '--na "' + p.field + '": формат "<поле>: <причина>"';
    case 'na-duplicate':
      return name + ': две разные причины за итерацию - оставь одну';
    default:
      return name + ': ' + p.code;
  }
}
