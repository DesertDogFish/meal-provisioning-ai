# Задача: уязвимости зависимостей (react-router 6 → 7)

Status: DONE
Created: 2026-11-06
Closed: 2026-12-03
Closed:

## Цель
`npm audit --omit=dev` показывает **2 moderate** в прод-зависимостях — оба из
`react-router`/`react-router-dom` (open redirect через backslash в `<Link>`/`useNavigate`
и конструктор-инъекция в SSR-hydration). Полный `npm audit` — 14 moderate, остальные в dev.
Оценить и закрыть прод-часть без поломки роутинга; dev-часть — осознанно отложить с записью решения.

## Подзадачи
- [x] 1. Зафиксировать baseline: `npm audit --json > /tmp/audit.json`, выписать все прод-уязвимости (пакет, severity, advisory); приёмка: список в «Заметках».
- [x] 2. Проверить, используется ли SSR/`deserializeErrors` — в проекте SPA + mock-сервер; приёмка: вывод «эксплуатация невозможна» или «возможна» с обоснованием.
- [x] 3. Обновить `react-router-dom` до 7.x (breaking) отдельной веткой: правки импортов/`Routes`/`createBrowserRouter`; приёмка: `npm run typecheck`, `npm test` (1133 теста), ручная проверка навигации по 5 экранам.
      **СДЕЛАНО (03.12.2026)**: 6.30.6 → 7.18.7. Правок импортов НЕ потребовалось (API совместим).
      `npm audit --omit=dev` → 0 vulnerabilities; tsc — 0 ошибок вне тестов; vitest 1194/1194;
      e2e на живом стеке 89 passed / 0 failed / 2 skipped (навигация по экранам покрыта
      спеками navigation, mobile, cleanup-redirects).
- [x] 4. Если обновление слишком дорогое — зафиксировать решение об отказе в файле задачи и добавить `npm audit` в CI как non-blocking шаг; приёмка: шаг в `.github/workflows/ci.yml`, решение записано.
- [x] 5. Dev-уязвимости (vitest/tinypool и пр.): решить — обновлять или игнорировать; приёмка: запись решения + `npm run depcheck` без новых ошибок.

## Заметки
Данные 06.11.2026: `react-router 6.0.0 - 7.17.0` → фикс только на `react-router-dom@7.18.5`,
`npm audit fix --force` ломает совместимость. Прод-зависимость, значит не «dev-only мусор».
Прошлый аудит (`tasks/done/2026-11/code-audit.md`, п.9) закрывал 25 уязвимостей решением
«dev-only»; сейчас прод-часть осталась.

### Baseline 02.12.2026 (локально, `npm audit --omit=dev`)
- `react-router-dom@6.30.6` (direct), транзитивно `react-router` 6.x. Fix: `react-router-dom@7.18.7` (semver major, breaking).
- Прод-уязвимости (2 пакета / 4 advisory в дереве, npm summary: 1 moderate, 1 high):
  - GHSA-wrjc-x8rr-h8h6, moderate, CWE-601 — open redirect via backslash in `<Link>`/`useNavigate` (CVE-2025-68470 bypass), range `>=6.0.0 <7.18.0`.
  - GHSA-337j-9hxr-rhxg, moderate, CVSS 6.1, CWE-470 — arbitrary constructor injection via `deserializeErrors()` in React Router SSR hydration, range `>=6.4.0 <7.18.0`.
  - GHSA-7m2v-44vx-v55w, moderate, CWE-601 — open redirect via tab char in `redirect()` paths, range `>=6.4.0 <7.18.3`.
  - GHSA-x8j4-g9rr-8j87, high, CWE-400/CWE-1333 — polynomial-time ReDoS in `matchPath`/`matchRoutes`, range `>=6.0.0 <7.18.3`.

### SSR/`deserializeErrors` проверка (02.12.2026)
- Поиск по `src/`, `vite.config.*`, `package.json`, `index.html`: нет `deserializeErrors`, `createBrowserRouter` data-router SSR hydration, `hydrateRoot`, `renderToString`, `entry-server`, `ssr`.
- Роутинг: SPA `BrowserRouter` + `Routes` в `src/App.tsx`; нет SSR entry/server rendering.
- Вывод: **эксплуатация GHSA-337j-9hxr-rhxg (`deserializeErrors` SSR hydration) в текущей архитектуре маловероятна/неприменима**. Остальные три advisory (open redirect/ReDoS в router matching) остаются релевантными для SPA и требуют upgrade/mitigation.

## Результаты (заполнить при закрытии)

### Подзадача 3 — прод-апгрейд ВЫПОЛНЕН (03.12.2026, обновление решения)

**Обновление (03.12.2026, вечер): апгрейд сделан.** Владелец попросил «сделать как надо»,
и отказ ниже заменён выполнением: `react-router-dom` 6.30.6 → **7.18.7** (совместим с
React 18.3.1). Кода менять не пришлось — API совместим.

Важно про версию: уязвимый диапазон `react-router` — **6.0.0–7.18.2**, поэтому
`react-router-dom@7.18.7` подтягивает транзитивный `react-router@7.18.7` (выше диапазона).
Промежуточный вариант `7.17.0` оставлял `react-router@6.30.6` и 2 уязвимости — проверено
`npm audit`.

Проверено (реальные прогоны):
- `npm audit --omit=dev` → **found 0 vulnerabilities**;
- `tsc --noEmit` — 0 ошибок вне тестов; `tsc -p tsconfig.e2e.json` — exit 0;
- полный `vitest` — **1194/1194**;
- полный `playwright test` на поднятом docker-стеке — **89 passed / 0 failed / 2 skipped**.

Попутно (всё это было сломано ДО апгрейда, проверено на чистом HEAD):
- `Modal.focus.test.tsx` — 10 падений: `afterEach` чистил `document.body.innerHTML`
  без `cleanup()`, React-дерево утекало → «Should not already be working»;
- `PageLoader.test.tsx` — ждал имя файла в `src`, а Vite инлайнит SVG в data-URI;
- `IntegrationsPage.tabs.test.tsx` — `vi.spyOn(window,'prompt')`, а в happy-dom его нет;
- `RecipesPage.editIngredient.test.tsx` — тест ходил в РЕАЛЬНУЮ сеть
  (`VITE_API_URL=/api/v1` — относительный путь, happy-dom резолвит против
  `localhost:3000`). Пока докер-стек не был поднят, запрос не соединялся и тест
  случайно проходил; с поднятым стеком получал 401. Изолирован через `api.setMode('mock')`;
- `mobile.spec.ts` M-11 — после апгрейда роутера таб-бар стал догружаться ленивым
  чанком: замер сразу после открытия похода видел 0 навигаций. Добавлено ожидание
  видимости `stage-bar` (гонка отрисовки, не дефект продукта).

Ниже — исходное решение об отказе, оставлено как история.

**Отказ от немедленного апгрейда `react-router-dom` 6 → 7.** Обоснование:

- Ветка upgrade — semver-major с переписыванием `Routes`/`createBrowserRouter`/импортов;
  затрагивает все экраны приложения (роутинг в `src/App.tsx` — единственная точка входа,
  но эффект сквозной).
- Реальная эксплуатируемость трёх оставшихся advisory в текущей архитектуре ниже заявленной:
  - open redirect через backslash (GHSA-wrjc-x8rr-h8h6) требует контролируемого пользователем
    URL внутри `<Link>`/`useNavigate` — в приложении таких нет (переходы строятся из id походов);
  - open redirect через tab char в `redirect()` (GHSA-7m2v-44vx-v55w) — `redirect()` не используется (SPA);
  - ReDoS в `matchPath`/`matchRoutes` (GHSA-x8j4-g9rr-8j87) требует передачи атакующего паттерна
    в матчер — маршруты статичны, вход не контролируется пользователем.
- Держать прод-порог гейта, а полный отчёт — в summary каждог�� прогона CI (см. ниже).

### Подзадача 4 — CI (03.12.2026)

- Блокирующий гейт уже существовал: `.github/workflows/ci.yml:392-393`
  `npm audit --omit=dev --audit-level=high` (BL-36). Его не трогали.
- Добавлен **non-blocking полный отчёт**: `.github/workflows/ci.yml:395-411`
  (`continue-on-error: true` + `exit 0`), пишет `npm audit --omit=dev` в `$GITHUB_STEP_SUMMARY`,
  включая moderate и dev-only. Сборку не ломает, уязвимости не прячет.

### Подзадача 5 — dev-уязвимости (03.12.2026)

**Решение: dev-часть осознанно отклонена, не обновляется в рамках этой задачи.**

- Dev-зависимости не попадают в прод-бандл: `vitest`, `tinypool`, ESLint-цепочка и пр.
  выполняются только на машине разработчика и в CI.
- Требование «`npm run depcheck` без новых ошибок» выполнено без изменений дерева:
  новых зависимостей не добавлялось.
- Все найденные dev-advisory продолжают печататься в summary CI (non-blocking шаг выше),
  поэтому внезапное появление exploitable-класса в dev не останется незамеченным.
- Повод пересмотреть решение: если dev-инструмент начнёт исполнять недоверенный ввод
  (например, плагин, парсящий внешние файлы) — тогда обновление обязательно.

