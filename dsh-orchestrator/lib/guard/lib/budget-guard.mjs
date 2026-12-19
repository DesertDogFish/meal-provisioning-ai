/**
 * process-14.12: бюджеты нельзя ослаблять молча.
 * Ratchet-бюджеты (lint/dep/dup) — потолки: рост против HEAD = ослабление.
 * Coverage-пороги (baseline модулей, JaCoCo minimum, perFile) — полы: снижение = ослабление.
 * Снижение ratchet-бюджета до факта — штатный --update скриптов, guard его не трогает.
 */

/** Плоский словарь числовых листьев JSON («budgets.complexity» → 93). Строки пропускаются. */
export function flattenNumbers(value, prefix = '', out = {}) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value)) {
      if (k === 'note') continue;
      flattenNumbers(v, prefix ? prefix + '.' + k : k, out);
    }
  } else if (typeof value === 'number' && Number.isFinite(value)) {
    out[prefix] = value;
  }
  return out;
}

/**
 * Ключи, ослабленные относительно HEAD.
 * direction 'max' — бюджет-потолок (рост плохо); 'min' — бюджет-пол (падение плохо).
 */
export function loosenedKeys(before = {}, after = {}, direction = 'max') {
  const out = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const b = Number(before[key]);
    const a = Number(after[key]);
    if (!Number.isFinite(b) || !Number.isFinite(a)) continue;
    if (direction === 'max' && a > b) out.push({ key, before: b, after: a });
    if (direction === 'min' && a < b) out.push({ key, before: b, after: a });
  }
  return out;
}

/** Первое число по регулярке в тексте конфига — null, если не нашлось. */
export function extractNumber(text, re) {
  const m = String(text ?? '').match(re);
  return m ? Number(m[1]) : null;
}
