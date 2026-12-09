# Задача: гейт паритета потерял id похода (k1551 → блокер проверки)

Status: DONE
Created: 2026-12-09
Closed: 2026-12-09

## Симптом

`node scripts/parity/full-diff.mjs --screen trip-menu` (и `trip-checks`, `trip-itog`) →
`нет похода (ни в DOM /trips, ни в API)`, exit 2.

## Причина (проверено)

1. `firstTripId` искал ссылку `a[href*="/trips/"]`; после правок Layout/сайдбара (параллельный
   поток) карточки походов стали `article.trip-card` с onClick-навигацией — ссылок нет.
2. Fallback брал токен из IndexedDB (`ProvisionDB` → `auth` → `tokens`), а после офлайн-
   рефакторинга токен в `localStorage.accessToken` → запрос `/trips` без `Authorization` → 401.

## Что сделано

`scripts/parity/lib/session.mjs`:
- `tripIdFrom(source)` — чистая функция разбора id из href, `data-testid="trip-card-<id>"`,
  `data-trip-id`, `location.pathname` и голого числа;
- `firstTripId`: источники по порядку — ссылка в DOM → `[data-testid^="trip-card-"]`/`.trip-card`
  (атрибут, иначе клик по первой карточке + разбор `location.pathname`) → API `/trips`
  с токеном из `localStorage.accessToken`, затем legacy IndexedDB `auth/tokens`.
- Самотесты на `tripIdFrom` в `scripts/parity/lib/parity.test.mjs` (было 20 тестов → стало 34).

## Результаты

Живые прогоны (оркестратор):
- `--screen trip-menu` → **0 расхождений, exit 0** (было exit 2)
- `--screen trip-checks` → **0 расхождений, exit 0** (было exit 2)
- `--screen trips` → 0, exit 0; `--screen m-trips` → 0, exit 0 (не сломано)
- `--screen trip-itog` → измеряется (exit 1, режим `text`: карты для экрана нет, 25 расхождений
  легаси-матчера — это состояние экрана, не регресс)
- `node --test scripts/parity/lib/*.test.mjs` → **34 pass / 0 fail**

Замечания:
- Исполнитель (саб-агент) был остановлен до финального отчёта; правка уже лежала в файлах,
  приёмку и прогоны довёл оркестратор. Карту/`noise.json` не меняли, вёрстку не трогали.
