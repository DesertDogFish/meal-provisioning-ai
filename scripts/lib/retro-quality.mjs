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
