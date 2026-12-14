/**
 * process-14.12 (P2): ретро шаблонизируется — одно и то же «Цикл бьёт по implement»
 * пишется третью итерацию подряд, а правило в skills/ не меняется. Повтор 3+ =
 * урок не дошёл до изменения процесса.
 */
export function repeatedRetroLines(text, { iterations = 3, minLen = 30 } = {}) {
  const sections = String(text ?? '')
    .split(/^## Итерация \d+/m)
    .slice(1)
    .slice(-iterations);
  if (sections.length < iterations) return [];
  // Нормализация: лёгкая правка формулировки не должна обходить правило.
  const normalize = (s) => String(s ?? '').toLowerCase().replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/gi, ' ').replace(/\s+/g, ' ').trim();
  const counts = new Map();
  const samples = new Map();
  for (const section of sections) {
    const seen = new Set();
    for (const raw of section.split(/\r?\n/)) {
      const line = raw.trim().replace(/^[-*|]\s*/, '').trim();
      const key = normalize(line);
      if (line.length < minLen || key.length < minLen || /^##/.test(line) || /\[принято\]/i.test(line)) continue;
      seen.add(key);
      if (!samples.has(key)) samples.set(key, line);
    }
    for (const key of seen) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].filter(([, n]) => n >= iterations).map(([key]) => samples.get(key));
}

const normLine = (s) => String(s ?? '').toLowerCase().replace(/ё/g, 'е')
  .replace(/[^a-zа-я0-9]+/gi, ' ').replace(/\s+/g, ' ').trim();

/** Тела больших ретро («### Большое ретро …») по порядку. */
export function bigRetroSections(text) {
  return String(text ?? '')
    .split(/^### Большое ретро/m)
    .slice(1)
    .map((p) => p.split(/^## Итерация /m)[0]);
}

/** Дубли больших ретро: нормализованный текст совпал с предыдущим ≥0.9 по токенам. */
export function duplicateBigRetros(text) {
  const sections = bigRetroSections(text);
  const out = [];
  const jac = (a, b) => {
    const A = new Set(normLine(a).split(' ').filter(Boolean));
    const B = new Set(normLine(b).split(' ').filter(Boolean));
    const inter = [...A].filter((x) => B.has(x)).length;
    return A.size && B.size ? inter / (A.size + B.size - inter) : 0;
  };
  for (let i = 1; i < sections.length; i++) {
    const score = jac(sections[i - 1], sections[i]);
    if (score >= 0.9) out.push({ index: i, score: Math.round(score * 100) / 100 });
  }
  return out;
}

/** Одинаковый пункт в 3 подряд больших ретро без ссылки на карточку k####. */
export function repeatedBigRetroLines(text, { count = 3, minLen = 30 } = {}) {
  const sections = bigRetroSections(text).slice(-count);
  if (sections.length < count) return [];
  const counts = new Map();
  const samples = new Map();
  for (const section of sections) {
    const seen = new Set();
    for (const raw of section.split(/\r?\n/)) {
      const line = raw.trim().replace(/^[-*|]\s*/, '').trim();
      const key = normLine(line);
      if (line.length < minLen || key.length < minLen || /k\d+/i.test(line)) continue;
      seen.add(key);
      if (!samples.has(key)) samples.set(key, line);
    }
    for (const key of seen) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].filter(([, n]) => n >= count).map(([key]) => samples.get(key));
}
