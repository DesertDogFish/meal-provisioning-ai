# E2E (Playwright) — прогон против прод-сборки

Спеки гоняют приложение в **mock-режиме** (`apiMode=mock`), а mock в прод-сборке
включается ТОЛЬКО build-флагом `VITE_ENABLE_MOCK=true` (решение 31.10.2026,
`src/api/modeResolver.ts → mockModeAllowed`). Без флага сборка real-only:
`/auth/login` уходит в пустой бэкенд и отвечает **403** — тесты падают непонятно.
`e2e/offline-fallback.spec.ts` (k511) проверяет это в `beforeAll` и падает одной
понятной ошибкой с командой ниже.

## Прод-сборка (по умолчанию, PWA/Service Worker)

```bash
VITE_ENABLE_MOCK=true npx vite build            # ВСЕГДА пересобирать: preview отдаёт старый dist
npx vite preview --port 4319 --strictPort        # порт 4319 = E2E_PROD_PORT по умолчанию
npx playwright test e2e/offline-fallback.spec.ts # отдельный терминал
```

Windows PowerShell: `$env:VITE_ENABLE_MOCK='true'; npx vite build`.
Другой порт — `E2E_PROD_PORT=4400` (и preview, и playwright) или `E2E_BASE_URL`.

## Dev-сервер (без SW, режим E2E_OFFLINE_DEV)

```bash
npm run dev                      # 5173
E2E_OFFLINE_DEV=1 npx playwright test e2e/offline-fallback.spec.ts
```

## Прочие спеки

`npx playwright test` сам поднимает `npm run dev` (playwright.config.ts). Спеки,
которые ходят на 4319, требуют отдельного preview, поднятого вручную, — без него
падают на «сборка недоступна».

## Параллельный прогон (k3289, 14.12.2026)

```bash
npm run test:e2e        # 8 воркеров, fullyParallel: true (chromium, mobile-390, mobile-360)
npm run test:e2e:stand  # общий стенд: отдельный конфиг, 1 воркер
```

- Каждый тест Playwright получает собственный BrowserContext: localStorage, IndexedDB
  (`ProvisionDB` / `ProvisionMockDB`), service-worker-кэш и `context.setOffline` у
  контекста свои. Активные mock-спеки общего состояния не делят, поэтому идут
  `fullyParallel: true` в 8 воркеров (`playwright.config.ts`).
- Спеки общего внешнего стенда (`real-mode.spec.ts`, `offline-real.spec.ts`,
  `offline-fallback.spec.ts`, `recheck-nav-states.spec.ts`,
  `recheck-nav-states-sync.spec.ts`, `recheck-products-catalog.spec.ts`,
  `recheck-recipes.spec.ts`, `recheck-trips.spec.ts` — 34 теста в 8 файлах) живут в
  отдельном `playwright.stand.config.ts`: `workers: 1`, `fullyParallel: false`,
  запуск `npm run test:e2e:stand` (с переменными `E2E_BASE_URL` / `E2E_BACKEND_URL` /
  `E2E_OFFLINE_FALLBACK` из разделов ниже). Отдельный конфиг, а не проект в общем:
  `workers` в Playwright - глобальная опция, у проекта её нет, и `--project` без флага
  брал воркер на каждый файл (проверено: 3 файла - 3 воркера).
- В worktree нет `.env`, а стендовые спеки читают из него пароли: прогон стенда в
  worktree - `set -a; . <основной-checkout>/.env; set +a; npm run test:e2e:stand`.
- Замер 14.12.2026 (HEAD 350858de, worktree coder-3j, 16 vCPU, dev-сервер с
  `VITE_OFFLINE_ENABLED=true`):
  - до (`workers: 1, fullyParallel: false`): 116 тестов — 99 passed / 3 failed /
    14 skipped, 225,9 с (3,7 мин); 3 падения — известный env-долг поднятого не нами
    dev-сервера без `VITE_OFFLINE_ENABLED` (`trip-edits-offline`), не конфиг;
  - после (`workers: 8, fullyParallel: true`): 102 passed / 0 failed / 14 skipped —
    50,2 с и 53,3 с (два прогона подряд), ускорение ≈4,4×.
  - повтор 16.12.2026 (16 CPU, стенд :8080, worktree без `.env`): chromium 108 тестов —
    последовательно 163 с (74 passed / 10 failed / 24 skipped), 8 воркеров 42,2 с и
    44,5 с (73/11/24), ускорение ≈3,9×; 10–11 падений — env-долг (smoke S-4/S-5 и
    стендовые без `.env`), в обоих режимах одинаково.
- В параллельном режиме найдена и исправлена гонка теста `mock-persistence.spec.ts`
  (k1646: вставка документа «прошлого релиза» до завершения записи «Отметить всё»).
  Флейк `mobile M-05` под 8 воркерами записан в `e2e/flakes.json` (причина,
  повторы CI = 2, дата).

## Реальный бэкенд: `offline-real.spec.ts` (k585)

Спека проверяет сквозной офлайн-путь на НАСТОЯЩЕМ бэкенде (не mock): вход через
UI → список в `tripCache` → экран без сети → очередь синка после онлайна.

Требует **собранный dist**: офлайн-переход без сети нужен service worker, а он
регистрируется только в PROD-сборке (`src/pwa/registerServiceWorker.ts`). На
dev-сервере `page.goto` офлайн падает `net::ERR_INTERNET_DISCONNECTED`.

**Сборку для мока не переиспользовать**: mock-сборка даёт `envMode='mock'`, и
резолвер уходит в `mockServer`. Нужен `VITE_API_MODE=real`.

```bash
VITE_ENABLE_MOCK=true VITE_API_MODE=real VITE_API_URL=/api/v1 npx vite build
npx vite preview --port 5173 --strictPort        # dev-сервер Vite на 5173 остановить
npx playwright test e2e/offline-real.spec.ts --reporter=list
```

### Ограничение CORS (проверено 05.12.2026)

UI и API должны быть **одним origin**, и этот origin должен быть в
`CORS_ALLOWED_ORIGINS` бэкенда (docker-compose; сейчас `http://localhost:5173`).
Запросы с чужим Origin бэкенд отбивает **403 `Invalid CORS request`** — это
касается `localhost:4319`, `127.0.0.1:5173` и `127.0.0.1:18080`. Прокси
`vite preview` (`/api` → nginx :3000) Origin **не переписывает**: сборка на
4319 логинит пользователя и показывает «Нет связи с сервером». Поэтому либо
preview на 5173 (как выше), либо добавить 4319 в CORS на время прогона.

### Самодостаточность спеки (проверено 05.12.2026)

Спека **не импортирует исходники приложения**: в prod-сборке `/src/...` нет, и
`import('/src/...')` падал с «Failed to fetch dynamically imported module».
Dexie-состояние читается напрямую через нативный IndexedDB API — база
`ProvisionDB`, хранилище `syncQueue` (индекс `entityId`) — это та же база,
что видит приложение. Офлайн-правка ставится в очередь тем же форматом, что
пишет `OfflineTripRepository.save()` (`trip` / `update`).

**Не полагайтесь на прогоны в dev-режиме этой спекой.** Она сама проверяет, что
стенд настоящий: service worker зарегистрирован, офлайн-страница ему
подконтрольна (`navigator.serviceWorker.controller`), `navigator.onLine === false`,
и после возврата сети ушёл `PUT /api/v1/trips/{id}`.

Итог прогона 05.12.2026 (preview 5173, real-сборка):

```bash
E2E_BASE_URL=http://localhost:5173 npx playwright test e2e/offline-real.spec.ts --reporter=list
```

`1 passed` (3.9 s); `--repeat-each=3` — `3 passed` (11.2 s); `tsc -p tsconfig.e2e.json` — чисто.

## Офлайн-правка экранов похода: `trip-edits-offline.spec.ts` (k1716)

Гоняется на обычном dev-сервере (`npm run dev`, mock-режим), без бэкенда и без service worker:

```bash
npx playwright test e2e/trip-edits-offline.spec.ts --repeat-each=3
```

Сценарий: экран похода прогрет онлайн → `context.setOffline(true)` + событие `offline` →
правки через UI (② количество, ② исключение, ④ сумма чека целиком, ④ чек по позиции) →
прямое чтение `ProvisionDB.syncQueue` и localStorage-стейджа → `setOffline(false)` + событие
`online` → очередь пуста, mock-API получил по одной мутации на правку, повторный `forceSync`
ничего не шлёт, после reload значения приходят от «сервера».

Проверяет: клиентскую развилку «нет сети», постановку и досылку общей очереди, контракт mock-API,
отсутствие повтора. НЕ проверяет: реальный обрыв сети/транспорт, service worker и офлайн-reload
(это `offline-real.spec.ts` на prod-стенде), серверную идемпотентность настоящего бэкенда, 409 и
правки с двух устройств.

## Стоп-сигналы

- «POST /auth/login вернул 403» → пересобрали без `VITE_ENABLE_MOCK=true` или не пересобрали.
- «сборка по http://127.0.0.1:4319 недоступна» → не запущен `vite preview`.
- Зелёный прогон на старой сборке ничего не значит: проверять `dist/` по времени изменения.
- Тест `offline-real` падает с «Failed to fetch dynamically imported module» → спеке снова подсунули
  `import('/src/...')`; в prod-сборке исходников нет, читать состояние через IndexedDB API.
- «service worker ... а не NO_SW» → стенд собран в dev-режиме, офлайн-навигация в нём невозможна.
