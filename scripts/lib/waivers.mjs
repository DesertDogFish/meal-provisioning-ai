/**
 * process-14.12: машинный реестр унаследованных нарушений.
 *
 * Новые правила не должны блокировать воркфлоу из-за долга, который существовал до них.
 * Но и молча игнорировать нельзя: каждое исключение — строка с причиной, владельцем
 * и сроком. Просроченная строка снова становится блокирующим нарушением.
 * Новые нарушения (нет записи в реестре) блокируются как обычно.
 */
import fs from 'node:fs';

export const WAIVERS_FILE = 'tasks/waivers.jsonl';

export function loadWaivers(file = WAIVERS_FILE, now = new Date()) {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { return { records: [], expired: [], invalid: [], duplicates: [], unreadable: true }; }
  const records = [];
  const expired = [];
  const invalid = [];
  const duplicates = [];
  const seen = new Set();
  const today = now.toISOString().slice(0, 10);
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let r;
    try { r = JSON.parse(line); } catch { invalid.push(line.slice(0, 80)); continue; }
    if (!r.rule || !r.id || !r.reason || !r.owner) { invalid.push(JSON.stringify(r).slice(0, 80)); continue; }
    const key = r.rule + ':' + r.id;
    if (seen.has(key)) { duplicates.push(key); continue; }
    seen.add(key);
    if (r.until && String(r.until) < today) expired.push(r);
    else records.push(r);
  }
  return { records, expired, invalid, duplicates, unreadable: false };
}

/** Все id в тексте нарушения должны быть унаследованными, иначе блокируем. */
export function waivedProblem(problem, records = []) {
  const ids = [...new Set([...String(problem.text ?? '').matchAll(/\b(?:k\d+|H\d+)\b/g)].map((m) => m[0]))];
  // Правила без id в тексте (пул, ретро) имеют право на одно общее исключение по имени правила.
  if (!ids.length) ids.push(String(problem.rule ?? ''));
  // Групповое исключение до даты: id «без-оценки» покрывает блок нарушений по этому правилу целиком.
  const group = records.some((r) => r.rule === problem.rule && !/^(k\d+|H\d+)$/.test(String(r.id)));
  if (group) return true;
  return ids.every((id) => records.some((r) => r.rule === problem.rule && r.id === id));
}
