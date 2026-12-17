/**
 * k2040 (совет #28): инвариант полигона агентов (служебный поход 37) как чистые функции.
 *
 * Полигон - единственное место, где агенты меняют данные; эталон описан в
 * tasks/agent-test-trip.md. Правило: после прогона состояние равно эталону, а
 * проверяет это код с тестами, а не память агента.
 * Походы владельца (1, 2) не трогаются никогда - polygonTripId их отвергает.
 */

export const POLYGON_TRIP_ID = '37';
export const OWNER_TRIP_IDS = ['1', '2'];
export const POLYGON_DAYS = ['112', '113', '114'];
export const ETALON_MEALS = { '112': ['97'] };
export const ETALON_PROGRESS = { stage: 'shopping', meals: 1, checklistTotal: 4, facts: 0, totalCost: 266.12 };

/** Эталонное состояние полигона целиком (фикстура mock-проверки без стенда): 0 чеков, 0 отметок, 1 приём пищи в день 112. */
export const ETALON_SNAPSHOT = {
  overrides: 0,
  bought: 0,
  exclusions: 0,
  manualItems: 0,
  checksGrandTotal: null,
  progress: { ...ETALON_PROGRESS },
  days: POLYGON_DAYS.map((id) => ({ id, meals: (ETALON_MEALS[id] || []).map((mealId) => ({ id: Number(mealId) })) })),
};

/** id похода полигона: только 37; походы владельца и любые чужие запрещены. */
export function polygonTripId(value) {
  const id = String(value ?? POLYGON_TRIP_ID).trim();
  if (OWNER_TRIP_IDS.includes(id)) {
    throw new Error('поход владельца ' + id + ' трогать нельзя: пиши только в полигон ' + POLYGON_TRIP_ID);
  }
  if (id !== POLYGON_TRIP_ID) throw new Error('не полигон: ' + id + ' (разрешён только ' + POLYGON_TRIP_ID + ')');
  return id;
}

/** Коды сетевого отказа, при которых стенд заведомо не отвечает. */
const NETWORK_CODES = ['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT'];

/** Код сетевой ошибки или null: любая другая ошибка не про недоступный стенд. */
export function standDownCode(error) {
  const code = error?.cause?.code || error?.code;
  if (NETWORK_CODES.includes(code)) return code;
  return /fetch failed/i.test(String(error?.message || '')) ? 'fetch failed' : null;
}

/**
 * Причина «стенд не поднят» вместо стектрейса fetch: адрес, код отказа и команда подъёма.
 * null - ошибка не сетевая (её не прячем и показываем как есть).
 */
export function standDownMessage(api, error) {
  const code = standDownCode(error);
  if (!code) return null;
  return `стенд не поднят (${api}: ${code}): подними бэкенд - node scripts/backend.mjs up; проверь - node scripts/backend.mjs status`;
}

/**
 * Расхождения состояния полигона с эталоном. snapshot:
 * { overrides, bought, exclusions, manualItems, checksGrandTotal, progress,
 *   days: [{ id, meals: [{ id }] }] }.
 * Возвращает массив строк (пусто = эталон). expected переопределяет набор для тестов/экспериментов.
 */
export function invariantDiff(snapshot = {}, expected = {}) {
  const out = [];
  const progress = expected.progress || ETALON_PROGRESS;
  const daysExpected = expected.days || POLYGON_DAYS;
  const mealsExpected = expected.meals || ETALON_MEALS;
  const zero = (label, value) => {
    const n = Number(value ?? 0);
    if (n !== 0) out.push(label + ': ' + n + ' (эталон 0)');
  };
  zero('чеки', snapshot.overrides);
  zero('куплено', snapshot.bought);
  zero('исключено', snapshot.exclusions);
  zero('ручные позиции', snapshot.manualItems);
  if (snapshot.checksGrandTotal != null) out.push('общая сумма чека: ' + snapshot.checksGrandTotal + ' (эталон - не задана)');
  const p = snapshot.progress || {};
  for (const [key, value] of Object.entries(progress)) {
    if (p[key] !== value) out.push('прогресс ' + key + ': ' + (p[key] ?? '—') + ' (эталон ' + value + ')');
  }
  const days = Array.isArray(snapshot.days) ? snapshot.days : [];
  const ids = days.map((d) => String(d.id));
  const extra = ids.filter((d) => !daysExpected.includes(d));
  const missing = daysExpected.filter((d) => !ids.includes(d));
  if (extra.length) out.push('лишние дни: ' + extra.join(', '));
  if (missing.length) out.push('нет дней: ' + missing.join(', '));
  for (const day of days) {
    const want = mealsExpected[String(day.id)] || [];
    const got = (day.meals || []).map((m) => String(m.id));
    if (got.length !== want.length || !want.every((id) => got.includes(id))) {
      out.push('блюда дня ' + day.id + ': ' + (got.join(',') || 'нет') + ' (эталон ' + (want.join(',') || 'нет') + ')');
    }
  }
  return out;
}
