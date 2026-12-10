# k1645 — мок переживает reload (база Android-приложения)

**Status: IN_PROGRESS**
**Карточка:** k1645. **Полигон:** поход 37 (`node scripts/polygon.mjs --reset`), походы владельца 1/2 — только чтение.

## Проблема

Мок-слой (`src/api/mockServer.ts` + `mock*` модули) держит состояние в памяти модуля.
После перезагрузки страницы (в Android-приложении — WebView) mock отдаёт пустое состояние:
теряются отметки «куплено», чеки, исключения, утверждения меню/закупки, созданные вручную
продукты и рецепты.

Решение владельца: хранить **всё** — включая каталог продуктов и рецепты, — а не только ввод.

## Где живёт состояние (study)

| Файл | Состояние |
|---|---|
| `src/api/mockState.ts` | `products`, `categories`, `recipes`, `trips`, `prices`, `users`, `priceOverrides`, `shoppingExcluded`, `checklistBought`, `checklistActualQty`, `substitutions`, `removedItems`, `manualItems`, счётчики id |
| `src/api/mockTripsPart*.ts` | мутируют `trips` (дни/приёмы/`menuApproved`/`shoppingApproved`/`checksGrandTotal`/`amountOverrides`) |
| `src/api/mockStaging.ts` | `stagingRecipes`, `nextStagingId` |
| `src/api/mockSync.ts` | `integrationState`, `integrationSyncLogs`, `syncRunning` |
| `src/db/*` | **не** мок-состояние: офлайн-кэш приложения (Dexie `ProvisionDB`), другая ответственность |

**Каталог мока — демо-сид, а не прод-каталог.** Демо-сид — 18 продуктов (`src/data/mockIngredients.ts`),
65 рецептов (`mockRecipesPart1/2`) и 18 цен; «452 продукта / 328 рецептов» из описаний задачи —
это **реальный** каталог бэкенда (PostgreSQL), а не то, что видит mock-режим. Формулировки
«экраны показывают 452 продукта» относятся к `real`-режиму.

Режим: `modeResolver.ts` (`localStorage.apiMode` → `VITE_API_MODE` → пинг `/meta`), mock доступен
только в dev или с `VITE_ENABLE_MOCK=true`; в прод-сборке ветка dynamic import мёртвая.

## Решение

1. **`src/api/mockStateSnapshot.ts`** — чистая (без IndexedDB) сериализация/применение состояния:
   `captureMockState()`, `applyMockStateDocument()`, `MOCK_STATE_SCHEMA_VERSION` + миграция
   версий документа (v1 → v2). Применение — **in place** (`splice`/`Object.assign`), иначе
   живые ES-привязки импортёров останутся на старом массиве.
2. **`src/api/mockPersistence.ts`** — IndexedDB (Dexie, БД `ProvisionMockDB`) + версия
   схемы Dexie + миграция. Запись — коалесцированная (одна запись за раз, «грязный» флаг
   досохраняется), без debounce-задержки: «отметил → сразу reload» не теряет клик.
3. **Точки вызова:** `mockServer.handleRequest` (после любой не-GET мутации) и `ApiClient`
   mock-ветка (гидратация гарантированно до первого запроса); `main.tsx` — гидратация
   **до `createRoot().render()`**, чтобы не было кадра с демо-состоянием.
4. **Сброс:** `window.__pvMockReset()` — чистит IndexedDB-документ, возвращает демо-сид
   и перезагружает страницу. Документация — `ARCHITECTURE.md` (§Режимы работы) и `README.md`.
5. **Изоляция:** `mockServer.ts` импортирует `mockPersistence` **статически** (это не
   нарушает изоляцию: оба модуля — один mock-чанк, а `client.ts`/`main.tsx` дополнительно
   импортируют персист динамически под статической проверкой `import.meta.env.PROD`).
   Прод-сборка без `VITE_ENABLE_MOCK=true` не тянет ни `mockServer`, ни персист — чанк не
   эмитится (проверка: 0 упоминаний в `dist`).

## Подзадачи

- [ ] 1. `mockStateSnapshot.ts` — снимок/применение/миграция v1→v2
- [ ] 2. `mockPersistence.ts` — Dexie, коалесцированная запись, hydrate, reset, `__pvMockReset`
- [ ] 3. Аксессоры состояния в `mockState.ts`/`mockStaging.ts`/`mockSync.ts`
- [ ] 4. Точки вызова: `mockServer.handleRequest`, `client.ts` (mock-ветка), `main.tsx`
- [ ] 5. Тесты: unit (снимок/восстановление/миграция/сброс), e2e (reload после «куплено»+чек)
- [ ] 6. Доки: `ARCHITECTURE.md`, `README.md`
- [ ] 7. Гейты: lint, typecheck:all, vitest, build, check:coverage-include, parity preflight/full-diff

## Заметки

- `syncRunning` намеренно НЕ персистится (застрявший «идёт синхронизация» хуже потери лога);
  пишется только `integrationState` + журнал.
- Счётчики id при восстановлении поднимаются до максимума в восстановленных строках
  (`sub-N`, `rmv-N`, `mi-N`) — иначе после reload новый id совпал бы с существующим.
- Клиентский `localStorage` (стадии закупки, буфер чеклиста) уже переживает reload — его не трогаем.

## Как проверить в WebView Android (честно: на реальном девайсе НЕ проверял)

Реального девайса/эмулятора в этой сессии не было. Проверено эквивалентно — Chromium
(тот же движок WebView) в Playwright с настоящим `page.reload()`: `e2e/mock-persistence.spec.ts`
(desktop 1280 и мобильная ширина 390 — 3/3 зелёные), плюс чтение самой БД мока.

Как повторить на устройстве:

1. Веб-часть: `npm run build` с `VITE_ENABLE_MOCK=true` (демо-сборка) — иначе в WebView
   mock-слой отключён и приложение ходит на бэкенд.
2. Мобильный проект (`../meal-provisioning-mobile`, Capacitor 7): выложить сборку в него
   штатным скриптом (`pull-web.ps1` — он же патчит `connect-src`), затем
   `npx cap sync android` и запуск из Android Studio (или `npx cap run android`).
   WebView-origin — `https://localhost`; в DevTools проверьте `localStorage.apiMode === 'mock'`.
3. В приложении: войти (`user@provision.app` / `password123`), открыть поход trip1 →
   этап ③ «Магазин» → «Отметить всё купленным» → этап ④ «Чеки» → ввести сумму чека
   (замок «Чеки пока закрыты» должен исчезнуть).
4. Полностью закрыть приложение (свайп из списка задач) и открыть снова.
   Ожидание: сумма чека на месте, все отметки «куплено» на месте, замок не вернулся.
5. Диагностика на устройстве: `chrome://inspect` → DevTools → Application →
   IndexedDB → `ProvisionMockDB` → таблица `state` → строка `main` (`schemaVersion`, `savedAt`,
   `data.checklistBought`, `data.trips[].checksGrandTotal`). В консоли:
   `await window.__pvMockReset()` → страница перезагружается, отметки сняты, документ удалён;
   `provisions/`-данные (каталог) и вход не сбрасываются.
6. Если после перезапуска пусто: сначала убедиться, что WebView не в приватном режиме
   (IndexedDB там недоступна — тогда персист честно выключается, в консоли будет
   `[mock-persist] IndexedDB недоступна — mock работает без персиста`).

## Результаты

**Изменено (файл:строка):**

- `src/api/mockStateSnapshot.ts` (новый, 330) — снимок/применение состояния IN PLACE,
  `MOCK_STATE_SCHEMA_VERSION = 2`, миграция v1 → v2, счётчики id по максимальному `sub-/rmv-/mi-`.
- `src/api/mockPersistence.ts` (новый, 380) — Dexie `ProvisionMockDB` (схема v1, `state/main`),
  гидратация single-flight, коалесцированная запись без debounce, `pagehide`-флаш,
  `resetMockState()` + `window.__pvMockReset()`, `__resetMockPersistenceForTests()`.
- `src/api/mockState.ts` — глубокая копия сида (`cloneSeed`), `SEED_USERS`,
  `snapshotMockSequences/restoreMockSequences`.
- `src/api/mockStaging.ts` — `snapshotStagingState/restoreStagingState/seedStagingState`.
- `src/api/mockSync.ts` — `snapshotMockSyncState/restoreMockSyncState/seedMockSyncState`.
- `src/api/mockServer.ts:52-70` — `handleRequest` = `routeRequest` + персист после не-GET мутации.
- `src/api/client.ts:114-118` — гидратация перед первым mock-запросом; `getBlob`
  получил прод-защиту (был живой dynamic import → чанк мока попадал в прод-артефакт).
- `src/main.tsx` — гидратация до `render()` под статической проверкой `import.meta.env.PROD`.
- `src/api/modeResolver.ts` — `storedModePreference()`.
- `vitest.config.ts` — новые файлы в `coverage.include`.
- Тесты: `src/api/mockStateSnapshot.test.ts` (8), `src/api/mockPersistence.test.ts` (8),
  `src/api/clientModule.test.ts` (+2), `e2e/mock-persistence.spec.ts` (3).
- Доки: `ARCHITECTURE.md` (§Режимы работы), `README.md` (§Mock-режим как база Android-приложения).

**Числа проверок (реальные прогоны 10.12.2026, не «на глаз»):**

| Проверка | Команда | Результат |
|---|---|---|
| unit/компонентные | `npm run test` | **1535/1535**, 200 файлов (новых: snapshot 8, persistence 8, getBlob +2) |
| e2e паритет reload | `npx playwright test e2e/mock-persistence.spec.ts --project=chromium` | **3/3** (desktop 1280, mobile 390 — замок не вернулся, reset-команда) |
| типы | `npm run typecheck:all` | PASS (после правки `vi.stubEnv('PROD', true)` в clientModule.test.ts:62 — было 1 ошибка типов) |
| линт изменённых файлов | `npx eslint <10 файлов>` | 0 ошибок, 0 новых предупреждений |
| покрытие новых файлов | `npx vitest run --coverage` | `mockStateSnapshot.ts` / `mockPersistence.ts` — в ERROR-листе НЕ значатся (≥80% lines); `client.ts` 85.56% (было бы 81.72% без моих строк) |
| сборка (изоляция) | `npm run build` | PASS; в `dist` 0 файлов с `mockServer`/`mockPersistence`/`ProvisionMockDB` |
| демо-сборка | `VITE_ENABLE_MOCK=true npm run build` | PASS; mock-чанки на месте (2) — демо-стенд не сломан |
| паритет | `node scripts/parity/preflight.mjs` | пре-флайт: **чисто** |
| паритет экрана | `node scripts/parity/full-diff.mjs --screen m-trip-checks --trip 50` | ролей 19, макет 15, приложение 15, сопоставлено 19; **пропусков 0, расхождений 0, наложений 0** |
| полигон | `node scripts/polygon.mjs --reset` | поход 37 — **эталон ДА** (чеки 0, куплено 0, исключено 0, stage=shopping, meals=1, checklist=4, cost=266.12) |
| бэкенд | `node scripts/backend.mjs status` | порт 8080, pid 21472, API отвечает |

**Гейты, красные ДО моих правок (проверял, к задаче не относятся):**

- `npm run lint` — 71 error в мусорных `tmp/*.mjs`, `scripts/*.mjs`, `public/mock-compare/app.js`;
  по `src/` — 569 предупреждений при ratchet 489 (мои файлы дают 0).
- `npm run typecheck:no-any` — `mockRecipeImport.ts:6`, `mockUserProfile.ts:13` не в allowlist
  `scripts/check-no-any.mjs` (долг карточки типизации мока, не мои файлы).
- `npm run test:coverage` — порог не проходят legacy-файлы: `userProfile.ts` 0%,
  `DateRange.tsx` 41.66%, `ManualItemsModal.tsx` 1.01%, `SyncLogsTab.tsx` 67.44%,
  `TripActions.tsx` 60%, `TripDaysList.tsx` 53.33%, `TripForm.tsx` 4.16%, `preferences.ts` 25%.
- `npm run check:coverage-include` — помимо моих двух (уже добавлены) в списке ~50 legacy-файлов.

**Что осталось / риски:**

- На реальном Android-девайсе не проверял (см. раздел про WebView выше) — проверено
  эквивалентно в Chromium через Playwright с настоящим reload.
- Персист активен только при доступной IndexedDB: в приватном режиме/при отключённом
  хранилище мок честно работает как раньше (в консоли предупреждение `[mock-persist]`).
- Папка `.dsh-kanban.json` и `provisions/design-lab/page-settings.json` в рабочем дереве
  изменены НЕ этой задачей (записи доски/другого потока) — не трогал.
