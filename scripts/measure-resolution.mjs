/**
 * Замер ДАННЫХ экрана «Разобрать» (/resolution) для k2928.
 *
 * Почему отдельно от scripts/measure-resolution.mjs: тот меряет вёрстку через
 * Playwright, а этот - числа отчёта, из которых видно, ПОЧЕМУ экран «ублочный»:
 * сколько названий, сколько уже связано, сколько ждёт решения, у скольких строк
 * есть единица измерения и сколько предложений тавтологичны («X похоже на X»).
 *
 * Запуск (креды и адрес API - из окружения, локально из ./.env):
 *   set -a; . ./.env; set +a; node tmp/k2928-measure-resolution-data.mjs
 *   API_URL=http://localhost:8080/api/v1 ADMIN_EMAIL=admin@provision.app ADMIN_PASSWORD=... node ...
 *
 * Выход - JSON в stdout и exit 1 при недоступном стенде.
 */
const BASE = process.env.API_URL ?? 'http://localhost:8080/api/v1';
const EMAIL = process.env.ADMIN_EMAIL ?? 'admin@provision.app';
const PASSWORD = process.env.ADMIN_PASSWORD ?? '';

/** Та же нормализация, что у справочника: регистр, ё→е, пунктуация, пробелы. */
const nameKey = (value) =>
  String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{Nd}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

async function login() {
  if (!PASSWORD) throw new Error('ADMIN_PASSWORD не задан: запусти с \". ./.env\" или передай в окружении');
  const res = await fetch(BASE + '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (!res.ok) throw new Error('login: HTTP ' + res.status);
  const body = await res.json();
  const token = body.accessToken ?? body.token ?? body.access_token;
  if (!token) throw new Error('login: в ответе нет токена, поля: ' + Object.keys(body).join(','));
  return token;
}

async function report(token) {
  const res = await fetch(BASE + '/admin/resolution', { headers: { authorization: 'Bearer ' + token } });
  if (!res.ok) throw new Error('report: HTTP ' + res.status);
  return res.json();
}

/** Числа отчёта: вкладки, единицы, тавтологии. */
function measure(rep) {
  const items = rep.items ?? [];
  const byStatus = {};
  let occurrences = 0;
  let occurrencesWithUnit = 0;
  const tautologies = [];
  for (const item of items) {
    byStatus[item.status] = (byStatus[item.status] ?? 0) + 1;
    for (const o of item.occurrences ?? []) {
      occurrences += 1;
      if (o.unit != null && String(o.unit).trim() !== '') occurrencesWithUnit += 1;
    }
    if (item.status !== 'SUGGESTED' && item.status !== 'AUTO_LINKED') continue;
    const same = (item.similar ?? []).filter((c) => nameKey(c.name) === nameKey(item.displayName));
    if (same.length) {
      tautologies.push({
        name: item.displayName,
        status: item.status,
        confidence: Math.round((item.confidence ?? 0) * 100) / 100,
        sameNameCandidates: same.map((c) => c.name + '/' + (c.unit ?? '?')),
      });
    }
  }
  const waiting = (byStatus.SUGGESTED ?? 0) + (byStatus.AUTO_LINKED ?? 0);
  return {
    summary: rep.summary ?? null,
    byStatus,
    items: items.length,
    occurrences,
    occurrencesWithUnit,
    tautologies: { count: tautologies.length, ofWaiting: waiting, samples: tautologies.slice(0, 6) },
  };
}

try {
  const token = await login();
  const rep = await report(token);
  console.log(JSON.stringify(measure(rep), null, 2));
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}
