# Задача: автосолв офлайн→онлайн — реализация реплея (этапы 0–2)

Status: READY
Created: 2026-12-09
Closed:
Связано: [offline-sync-autosolve.md](offline-sync-autosolve.md) — **канон правила,
таблиц `same()` и точек интеграции** (здесь не пересказывается, а разворачивается в
порядок кодирования); [offline-replay-backend.md](offline-replay-backend.md) — этап 3;
[sync-screen-implementation.md](sync-screen-implementation.md) — потребитель данных.

## Цель

Офлайн-правка побеждает по тем ключам, которые человек реально менял, и не откатывает
чужие изменения в других ключах. Конфликт не становится диалогом: решение пишется в
журнал, для человека остаются только «Повторить» и «Снять».

Правило одно (`local == base → server`, иначе `local`), полный текст — в autosolve.
Ниже — как именно кодить, по шагам. Каждый шаг: сначала падающий тест, потом код.

## Порядок работ (10 шагов)

- [x] 1. **Чистое ядро, тесты первыми.** Создать `src/sync/mergePolicy.test.ts` с
  случаями из autosolve: разные ключи выживают оба; один ключ → local wins; локальное
  удаление; серверное удаление; сервер добавил; нет базы → `baseMissing`; round-trip
  RECIPE/SCALED/EXTRA/EXCLUDED + substitutions; `0.30000000004 == 0.3`.
  Прогнать `npx vitest run src/sync/mergePolicy.test.ts` — красный.
  Затем `src/sync/mergePolicy.ts`: `decide()`, `mergeComposition()`, `mergeBought()`,
  `mergeActual()`, `mergeMealPatch()`, таблица `same()` строго из autosolve.
  Без Dexie, без HTTP, без даты. Приёмка: тест зелёный, файл без `any`.
  **Готово 10.12.2026** (см. Заметки: 18 тестов, контракт `CompositionSide`).

- [ ] 2. **База слияния в БД браузера.** В `src/db/schema.ts` и `src/db/indexedDb.ts`
  поднять Dexie до v5 и добавить таблицы `syncBase`, `syncJournal` (поля — из
  autosolve). Новый `src/sync/syncBase.ts` с API:
  `rememberBase(scope, data)` (только если строки нет — первая правка фиксирует базу),
  `getBase(scope)`, `clearBaseIfDrained(scope)`, `remapScope(old, new)`.
  Тест `syncBase.test.ts`: вторая запись не сдвигает базу; не чистить, пока в
  очереди есть элементы scope; remap `t1/local-x` → `t1/42`.
  Приёмка: `npx vitest run src/sync/syncBase.test.ts` зелёный.
  **Готово 10.12.2026** (см. Заметки: 11 тестов, миграция v4→v5 с данными).

- [ ] 3. **Журнал в ядре синка.** `src/sync/syncJournal.ts` (или внутри
  `syncBase.ts`): `appendJournal({entityType, entityId, outcome, detail})`,
  writable outcomes `sent|merged|dropped|stuck`, хранить 50 последних, после записи
  `dispatchEvent(new Event('provision-sync-journal-changed'))`. Добавить в `SyncState`
  поля для экрана: `stuckCount`, `authWaiting`, `currentItemId`, `runTotal`,
  `runDone`, `nextRunAt`. Приёмка: тест на лимит 50 и событие; подписчики получают
  обновление без polling.
  **Готово 10.12.2026** (см. Заметки: 14 тестов, журнал объясняет решение словами).

- [ ] 4. **Подготовка тела перед отправкой.** В `src/sync/SyncManager.ts` добавить
  `prepareReplay(item)` по рецепту autosolve (шаги 1–8 раздела «Реплей»): взять base,
  свежий GET (таймаут), собрать `local`, вызвать `merge*`, вернуть `{route, body}`.
  Нет базы → отправить payload как есть + `journal('baseMissing')`. GET 404 →
  `dropped` + журнал, элемент снять. Сеть/5xx → элемент оставить, `lastError`.
  После merge-PUT body изменился → **новый** `Idempotency-Key` (не переиспользовать
  ответ старого по ключу). Тест `SyncManager.merge.test.ts`: состав GET+PUT, 404,
  5xx, 409 (до 3 попыток 0/300/900 мс, в тестах 0), новый ключ.
  Приёмка: `npx vitest run src/sync/SyncManager.merge.test.ts` зелёный.
  **Готово 10.12.2026 — только срез «состав» (4а), см. Заметки**; отметки/факт
  (4б = шаги 5–6) — **готово 11.12.2026** (сессия coder-bought3, см. Заметки).

- [x] 5. **Состав: точка захвата базы и онлайн-путь.** В
  `src/components/mealCompositionOffline.ts`: `composeCompositionResponse()` —
  при `merged === false` сначала `rememberBase`, затем показывать результат
  `mergeComposition` (не `overlayComposition`!); `enqueueCompositionWrite()` —
  `rememberBase` если базы ещё нет. В `src/components/useMealCompositionModal.tsx`:
  если снимок грузился офлайн (`offlineNotice`) или есть `hasPendingComposition`,
  сохранение идёт в очередь, даже когда сеть вернулась (прямой PUT затрёт онлайн).
  Тест `useMealCompositionModal.offline.test.tsx`. Приёмка: UI показывает ровно то,
  что уедет; серверные удаления не «воскресают».

- [x] 6. **«Взято» и факт.** В `src/utils/tripStaging.ts`: `refreshBoughtFromServer()`
  и `refreshActualQtyFromServer()` в dirty-ветке вызывают `mergeBought`/`mergeActual`
  вместо «наложить весь локальный набор»; в чистой ветке — `rememberBase`.
  `queueBoughtFallback`/`enqueueActualQtyPut` также фиксируют базу. Тест
  `tripStaging.merge.test.ts`: серверное удаление не воскресает, локальная галочка
  сохраняется, серверный факт без локальной правки не удаляется.
  Приёмка: тест зелёный; прямой PUT чеклиста/факта при онлайне остаётся.
  **Готово 11.12.2026** (сессия coder-bought3; база фиксируется в `setBought`/
  `setActualQty` при первой офлайн-правке, а `queueBoughtFallback` доставляет её
  через реплей `checklist`-элемента).

- [x] 7. **Приём и попутные баги.** `prepareReplay` для `meal/update`: GET
  `/trips/{t}`, собрать `TripMealRequest` из серверных полей + патча (`mealType`,
  `recipeId`, `sortOrder`); нет приёма → `dropped`. В `src/offline/tripLocalActions.ts`:
  `remapTripLocalId` правит `entityId` и `syncBase.scope`; `updateLocalMeal` для
  temp-id вливает патч в pending `create`, не создаёт `update`; `deleteLocalMeal`/
  `deleteLocalManualItem` снимают и `create`, и возможный `update`, и базу.
  Приёмка: тесты на remap, temp create+update, delete temp.
  **Готово 11.12.2026** (сессия coder-replay7; см. Заметки: 6 тестов реплея приёма,
  10 в `tripLocalActions`, интерактив офлайн→онлайн зелёный).

- [x] 8. **Счётчики и выход.** В `SyncManager.refreshPending()` исключить
  `isCompositionTripMark` (одна правка состава = «1 ждёт», не 2). В
  `stopAutoSync()` — снимать подписки/таймеры; вызвать на logout в
  `src/components/AuthProvider.tsx`. Приёмка: тест на pending=1 после одной правки
  состава и на отсутствие API-вызовов после выхода.

- [x] 9. **Политика ретраев (нужна экрану).** Классифицировать ошибки в
  `SyncManager`: 400/403/422 → `stuckAt` + `lastHttpStatus` (карантин, повтор только
  по кнопке); 401/403 auth → `needsAuth`; 5xx/сеть → обычный retry с backoff; 409 →
  3 попытки слияния, затем `stuckAt`. «Повторить» сбрасывает карантин.
  Приёмка: таблица состояний в тесте; «застряло» отличается от «сеть моргнула».
  **Готово 11.12.2026** (сессия coder-replay9; см. Заметки: 11 тестов таблицы,
  15 чистой политики, 5 очереди; интерактив 12/12).

- [x] 10. **Сборка и ручная проверка.** Прогнать команды ниже; вручную двумя
  профилями браузера: A офлайн меняет масло, B онлайн убирает соль → после синка A
  масло 0.8 и соли нет; в журнале «слито». Повторный синк не отправляет ничего.
  Приёмка: числа прогонов записать в Заметки; `pending = 0` после дренажа.
  **Готово 11.12.2026** (сессия coder-replay10; см. Заметки: 14/14 интерактивных
  проверок, гейты 0/0/0, полигон «эталон: ДА»).

## Проверки

```bash
npx vitest run src/sync/mergePolicy.test.ts src/sync/syncBase.test.ts \
  src/sync/SyncManager.merge.test.ts src/utils/tripStaging.merge.test.ts \
  src/components/useMealCompositionModal.offline.test.tsx
npm run lint
npm run typecheck:all
npm run typecheck:no-any
npm run test
npm run test:coverage
npm run build
npm run check:coverage-include   # новые файлы в src/sync
```

## Приёмка задачи

- Канон слияния из autosolve соблюдён буквально; «моё/серверное» нигде не спрашивается.
- Журнал содержит решение для каждого авто-действия; `baseMissing` не тишина.
- `Idempotency-Key` меняется, когда меняется тело merge-PUT.
- Служебные composition-пометки не попадают в счётчики; temp-id больше не даёт 404/silent drop.
- Все тесты и гейты выполнены, числа записаны; без регрессий в остальном сьйте.

## Заметки

- [BOARD] Нужна карточка «Автосолв: реализация реплея» (Todo → In Progress → Review);
  файл — `tasks/offline-replay-impl.md`. Реализация этапа 3 — отдельная задача
  `offline-replay-backend.md`.
- Порядок зависимости: шаги 1–3 и 8/9 этой задачи открывают данные для
  `tasks/sync-screen-implementation.md` шага 3.
- TOCTOU между GET и PUT остаётся до этапа 3; это осознанный риск, записанный в
  autosolve. Не «исправлять» его локальным ретраем без контракта версий.
- Не трогать админ-каталог (там last-write-wins) и мультиюзерную изоляцию.

### 10.12.2026 — шаг 1 готов (сессия coder-replay)

- Прогресс: **шаг 1 «Чистое ядро»** сделан целиком; следующий по плану — **шаг 2**
  «База слияния в БД браузера» (`syncBase` + Dexie v5). Полусделанного не осталось.
- Файлы: `src/sync/mergePolicy.ts` (≈290 строк), `src/sync/mergePolicy.test.ts`
  (18 тестов). Без Dexie, HTTP и времени; `any` нет.
- **Отклонение от эскиза канона:** канон писал `mergeComposition(base, local, server)`
  по строкам, но замены — отдельный набор. Чтобы не выйти за `max-params 5` (lint),
  стороны передаются объектами `CompositionSide { items, substitutions }` — один
  аргумент на сторону. `mergeBought`/`mergeActual`/`mergeMealPatch` — как в каноне.
- `decide()` считает решения по объединению ключей base ∪ local ∪ server, поэтому
  «серверное удаление» и «серверное добавление» видны без отдельной ветки.
- Тело PUT стабильно: сначала серверный порядок ключей, затем только локальные —
  повторный merge того же входа даёт идентичное тело (тест на идемпотентность).
- `sameCompositionItem`: RECIPE/EXCLUDED — только `state`; EXTRA — `effectiveAmount`
  (1e-6); SCALED — `ratio`, а если у одной стороны null — `effectiveAmount`.
  Экспортированы также `sameAmount`, `sameSubstitution`, `sameActual`, `sameBought`,
  `round6`.
- Прогоны: `npx vitest run src/sync/mergePolicy.test.ts` — **18/18 зелёные**;
  `npm run test` — **203 файла / 1571 тест, 0 падений** (11.7 с);
  `npx eslint` по двум файлам — 0 ошибок; `npm run typecheck:all` — 0 ошибок.
- `npm run check:coverage-include` красный **и до этой правки**: в списке только
  `src/components/**` (легаси-долг), `src/sync` вне области проверки — к шагу 1 не
  относится.
- Гейты паритета (`full-diff --screen m-trip-sostav` / `m-trip-checks`) и интерактив
  (офлайн → правка → онлайн) в этой сессии **не запускались**: шаг 1 не трогает ни UI,
  ни точки интеграции — они появляются с шага 4. Это не «пройдено», а «не применимо
  к шагу»; прогнать на шагах 4–10.

### 10.12.2026 — шаг 2 готов (сессия coder-replay)

- Прогресс: **шаг 2 «База слияния в БД браузера»** сделан целиком; следующий по
  плану — **шаг 3** «Журнал в ядре синка». Полусделанного не осталось, интеграцию
  (`prepareReplay` в `SyncManager`, шаг 4) сознательно не начинал — она опирается на
  шаг 3 и требует отдельного захода.
- Файлы: `src/sync/syncBase.ts` (новый, ≈200 строк), `src/sync/syncBase.test.ts`
  (11 тестов); `src/db/schema.ts` — типы `SyncBaseRow`, `SyncJournalRow`;
  `src/db/indexedDb.ts` — **Dexie v5** (`syncBase: 'scope, entityType, capturedAt'`,
  `syncJournal: 'id, at, entityType, entityId, outcome'`).
- **Таблица `syncJournal` создана на v5 вместе с `syncBase`** (как и требует план шага
  2). API журнала (`appendJournal`, лимит 50, событие) — шаг 3; сейчас таблица пустая
  и никем не пишется.
- Миграция щадящая: v5 только добавляет таблицы, версии 1–4 не переопределены. Тест
  строит настоящую базу v4 (`new Dexie('ProvisionDB').version(4).stores(…)`) с данными
  в `compositionCache` и `syncQueue`, открывает её как `ProvisionDB` и проверяет:
  `verno = 5`, старые строки целы, `syncBase`/`syncJournal` пусты. Второй тест — с
  пустой базой v4.
- **Адреса scope:** `composition:<tripId>/<mealId>`, `checklist:<tripId>`,
  `checklistActual:<tripId>`; хелперы `compositionScope`/`checklistScope`/
  `checklistActualScope`, чтобы строки не разводить по коду.
- **`clearBaseIfDrained`** держит базу, пока в очереди есть элемент этого scope
  (`composition` с точным `entityId`, `checklist` с `entityId = tripId`); пометку
  похода `tripId/*` намеренно не считает элементом приёма — иначе база приёма жила бы
  вечно после правок соседнего блюда.
- **`remapScope(old, new)`** переносит базу и элементы очереди (правит `entityId`),
  возвращает число перенесённых. Если у нового scope база уже есть — остаётся более
  ранняя по `capturedAt` («до первой правки» честнее); старая строка удаляется.
- Прогоны: `npx vitest run src/sync/syncBase.test.ts` — **11/11 зелёные**;
  `npm run test` — **204 файла / 1582 теста, 0 падений** (13.5 с);
  `npx eslint` по четырём изменённым файлам — 0 ошибок (2 warning'а import-x/order
  сняты `--fix`); `npm run typecheck:all` — 0 ошибок; `npm run build` — успешно
  (1.76 с; предупреждение `INEFFECTIVE_DYNAMIC_IMPORT` про `src/api/client.ts` —
  существующее, к шагу не относится).
- Гейты паритета и интерактив офлайн→онлайн — **не применимо**: шаг 2 не трогает UI и
  точки синка (только схема БД и владелец базы). Не «пройдено», а «не применимо».
- `npm run check:coverage-include` — тот же легаси-долг `src/components/**`;
  `src/sync` вне области гейта.

### 10.12.2026 — шаг 3 готов (сессия coder-replay)

- Прогресс: **шаг 3 «Журнал в ядре синка»** сделан целиком; следующий по плану —
  **шаг 4** «Подготовка тела перед отправкой» (`prepareReplay`), его начинаем отдельным
  заходом. Полусделанного нет.
- Файлы: `src/sync/syncJournal.ts` (новый, ≈200 строк), `src/sync/syncJournal.test.ts`
  (14 тестов), `src/sync/SyncManager.ts` (журнал + поля состояния).
- **API журнала:** `appendJournal(outcome, {entityType, entityId, detail})`, исходы
  `sent | merged | dropped | stuck`; `listJournal(limit = 50)` от новых к старым,
  `lastJournalEntry`, `countStuckJournal`, `clearJournal`. Лимит 50 реализован
  **удалением при записи** (в одной транзакции: add → count → bulkDelete самых старых),
  а не фильтрацией при чтении.
- **Порядок детерминирован:** `at` строго растёт (тот же приём, что `SyncQueue.stamp`),
  поэтому две записи в одну миллисекунду не склеиваются, а сортировка стабильна.
- **Событие** `provision-sync-journal-changed` диспатчится после записи и после
  `clearJournal` — экран обновляется без polling.
- **Журнал объясняет словами, не кодами:** `mergeDetail(decisions)` — «слито: моё — 2,
  с сервера — 3, удалено мной — 1»; `dropDetail` — «позиция исключена из закупки —
  сервер отклонил правку (409)», «объект уже удалён на сервере (404)»; `stuckDetail` —
  «ждёт входа (401/403)», «ждёт сеть», «ждёт повтора: сервер временно недоступен (5xx)»,
  «конфликт версии (409): перечитаем и повторим». Код статуса остаётся в скобках для
  поддержки, но смысл идёт первым.
- **Журнал подключён к существующим авто-решениям `SyncManager`:** успешная отправка →
  `sent`; 404 на delete → `sent` («объект уже отсутствовал»); 404/409-non-concurrent →
  `dropped` с текстом причины (тот же, что уходит тостом); 401/403/сеть/5xx/409-concurrent
  → `stuck`. Исход `merged` появится на шаге 4, когда слияние будет реально вызываться.
  Все записи необязательны: `appendJournal` глотает ошибки IndexedDB и не роняет синк.
- **`SyncState` + экран:** `stuckCount`, `authWaiting`, `currentItemId`, `runTotal`,
  `runDone`, `nextRunAt`. Заполняются там, где состояние меняется: `refreshPending`
  считает `authWaiting` по очереди; `runSync` выставляет `runTotal` на старте и
  `currentItemId`/`runDone` по позиции элемента, в конце `currentItemId = null`,
  `runDone = total`; `rearm()`/`stopAutoSync()` ставят/снимают `nextRunAt`.
- **Отклонение (осознанное):** `stuckCount` читается из журнала **асинхронно**
  (`void refreshJournalCounters()`), не блокируя ответ «сколько ждёт». Иначе открытие
  Dexie внутри `refreshPending` вешало офлайн-прогон в тестах с фейковыми таймерами
  (`SyncManager.auto.test.ts`). Тест ждёт появления счётчика через `vi.waitFor`.
  Побочный эффект: в первый тик после `refreshPending` `stuckCount` может быть ещё
  прежним — экран всё равно обновится по `patch`.
- Прогоны: `npx vitest run src/sync/syncJournal.test.ts` — **14/14 зелёные**;
  `npm run test` — **205 файлов / 1596 тестов, 0 падений** (13.9 с);
  `npx eslint` по трём файлам — 0 ошибок; `npm run typecheck:all` — 0 ошибок;
  `npm run build` — успешно (1.76 с, тот же существующий `INEFFECTIVE_DYNAMIC_IMPORT`).
- Гейты паритета и интерактив офлайн→онлайн — **не применимо**: шаг 3 не трогает UI
  (экран `/sync` не переделывался — только данные для него) и не меняет сетевые пути.

### 10.12.2026 — шаг 4а («состав») готов (сессия coder-replay)

Срез: **реплей СОСТАВА** (`composition`). Отметки/факт (4б) сознательно не начинались —
они тянут `tripStaging` (шаги 5–6 плана) и требуют отдельного захода.

- Файлы: `src/sync/replay.ts` (новый, владелец «подготовить и отправить слитое тело»),
  `src/sync/replayBackoff.ts` (попытки/паузы, подменяется в тестах),
  `src/sync/compositionDesired.ts` (`desiredRows`/`desiredSubstitutions`/вес/ккал,
  вынесены из UI-модуля), `src/sync/SyncManager.ts` (ветка composition),
  `src/components/mealCompositionOffline.ts` (импортирует формулы из нового модуля),
  `src/sync/SyncManager.merge.test.ts` (8 тестов).
- **Почему вынос `compositionDesired`:** реплей не может импортировать UI-модуль —
  это цикл `SyncManager → replay → mealCompositionOffline → SyncManager`, запрещённый
  `import-x/no-cycle`. Формулы переехали к одному владельцу, UI их импортирует.
- **Поток:** база (`syncBase`) → `GET` свежего состава → `local = desiredRows(base,
  payload)` → `mergeComposition` → `PUT` с **новым** `Idempotency-Key`
  (`crypto.randomUUID()` на каждую попытку). Базы нет → тело как есть + журнал
  «базы слияния нет — чужие правки могли быть перезаписаны».
- **Исходы:** успех → `sent`; слияние реально взяло локальные ключи → `merged` +
  `mergeDetail`; `GET`/`PUT` 404 → `dropped` и элемент снимается, текст человеческий,
  база чистится; 409 без `CONCURRENT_MODIFICATION` (`EXCLUDED_FROM_SHOPPING`) →
  `dropped`; конфликт версии (409 `CONCURRENT_MODIFICATION` / 412 `VERSION_CONFLICT`)
  → перечитать+слить, до 3 попыток, затем `stuck` «попытки слияния исчерпаны» и
  элемент остаётся; сеть/5xx/401/403 → `stuck`, элемент и **база** остаются.
- **`clearBaseIfDrained`** вызывается после снятия элемента (sent/merged/dropped) —
  база не переживает успешный синк; при `stuck` база сохраняется для следующей попытки.
- **Порядок и идемпотентность:** обработка идёт в порядке `SyncQueue.getAll()`
  (метки `timestamp` строго растут), двойной прогон после успеха не отправляет ничего.
- Тесты (`SyncManager.merge.test.ts`, 8): (а) 409 `CONCURRENT_MODIFICATION` → 2 PUT,
  второй успешен, база удалена; (б) `GET 404` → dropped, элемент снят, журнал
  «удалён на сервере»; (в) чужие изменения в других ключах живы (масло 80, перец 5,
  серверная соль не воскресла); (г) 3 попытки исчерпаны → stuck, элемент и база на
  месте; (д) двойной реплей → 1 PUT/1 GET; (е) `merged` с «моё — 1» в detail;
  «без базы» → тело как есть + detail; порядок двух приёмов.
- Прогоны: `npx vitest run src/sync/SyncManager.merge.test.ts` — **8/8**;
  `npm run test` — **206 файлов / 1604 теста, 0 падений** (14.0 с);
  `npm run typecheck:all` — 0 ошибок; `npx eslint` по 6 файлам — 0 ошибок;
  `npm run build` — успешно (1.75 с).
- Гейты паритета (фикстура 50): `m-trip-sostav` — **0/0/0**, `m-trip-checks` — **0/0/0**.
  Первый прогон упал на троттлинге логина (`LoginAttemptService` → «Invalid email or
  password»), повтор через 20 с — зелёный (это известное поведение, не код).
- `node scripts/polygon.mjs --reset` → **«эталон: ДА»** (чеки 0, куплено 0, исключено 0,
  прогресс meals=1 checklist=4 facts=0).
- **Интерактив (DevTools offline → правка → онлайн) НЕ выполнен:** в этой сессии нет
  интерактивного браузера (субагент), а сценарий требует ручных кликов в модуле
  состава. Это **единственный незакрытый пункт приёмки шага 4а**; автоматические
  эквиваленты — 8 тестов реплея (включая 409/404/идемпотентность) и оба гейта паритета.
  Прогнать вручную: DevTools offline → изменить количество в составе → онлайн →
  ожидаем 1 `PUT composition`, запись в журнале («слито: моё — N»), отсутствие модалки
  «Данные изменились».
- **Что осталось по шагу 4:** 4б — отметки/факт (`tripStaging`: `mergeBought`/
  `mergeActual` при `dirty`, `rememberBase` в чистой ветке и в `queueBoughtFallback`/
  `enqueueActualQtyPut`), затем шаги 5–10 плана (UI merge, приём/remap, счётчики,
  политика ретраев).

### 11.12.2026 — шаг 4б («отметки» и факт) готов (сессия coder-bought3)

Срез: **реплей «взято» и фактического количества** через автосолв. Состав (4а) не
переписывался, его поток скопирован.

- Файлы: `src/sync/checklistMerge.ts` (новый — чистые преобразования: нормализация
  ключей, слияние с решением словами, сравнение единиц через `checkUnits`),
  `src/sync/replayChecklist.ts` (новый — общий цикл «GET → merge → PUT» для
  `checklist`/`checklistActual`: 3 попытки на 409 CONCURRENT_MODIFICATION/412
  VERSION_CONFLICT, исходы `sent|merged|dropped|stuck` и журнал как у состава),
  `src/utils/tripStaging.ts` (3-way в refresh, база, исходы прямого PUT),
  `src/sync/SyncManager.ts` (ветка `checklist` → реплей),
  `src/api/checklist.ts` / `src/api/checklistActual.ts` (статус ошибки в итоге +
  `Idempotency-Key` на попытку), `src/sync/syncBase.ts` (адрес элемента очереди =
  тип базы: `checklistActual` больше не считается по чужой очереди).
- **Точки захвата базы:** `setBought`/`setActualQty` при первой офлайн-правке
  (`rememberBase`, только если правка ещё не «грязная»); чистая гидрация
  `refreshBoughtFromServer`/`refreshActualQtyFromServer` обновляет базу серверным
  снимком. Нет базы при реплее → фиксируем сервер, честно пишем в журнал.
- **Исходы:** 404 → `dropped`; 409 без конфликта версии (`EXCLUDED_FROM_SHOPPING`)
  → `dropped`; конфликт версии → до 3 перечитываний; сеть/5xx/401/403 → `stuck`.
  После `sent/merged/dropped` — `clearBaseIfDrained`; при `stuck` элемент и база
  остаются. Модалок нет (диалог «Данные изменились» не вызывается).
- **Тесты:** `src/sync/SyncManager.checklist.test.ts` (6: 412→2 PUT и база удалена,
  GET 404→dropped, 3 неудачи→stuck+элемент+база, двойной реплей=1 PUT, merged с
  деталями, чужая отметка не откатывается) и `src/utils/tripStaging.merge.test.ts`
  (4: чужая отметка и моё удаление, серверный факт без моей правки, 0.3 vs
  0.30000000004, «300 г» vs «0,3 кг» через checkUnits). Обновлён устаревший ожидаемый
  результат в `tripStaging.actualQty.server.test.ts` (3-way теперь сохраняет чужой
  серверный факт — это и есть новое правило).
- Прогоны: `npm run test` — **208 файлов / 1614 тестов, 0 падений** (12.9 с);
  `npm run typecheck:all` — 0 ошибок; `npx eslint` по изменённым файлам — 0;
  `npm run build` — успешно (1.7 с; прежнее предупреждение
  `INEFFECTIVE_DYNAMIC_IMPORT` про `api/client.ts`).
- Гейты паритета (фикстура 50 «MOCK PARITY — Ладога 2026»): `m-trip-checks` —
  **0/0/0**, `m-trip-sostav` — **0/0/0**.
- **Интерактив (обязательный):** Playwright, реальный бэкенд, полигон 37:
  `setOffline(true)` → клик «куплено» → `setOffline(false)`. Офлайн-попытка PUT
  падает (ожидаемо, журнал `stuck` «ждёт сеть»), после возврата сети **ровно 1
  успешный PUT (200)**, журнал `merged` «слито: моё — 1, с сервера — 1»,
  диалога «Данные изменились» нет, ошибок страницы нет. Найдено и исправлено по
  ходу: прямой online-флаш и реплей очереди слали один набор дважды (второй PUT
  получал 409); теперь флаш уступает очереди, если набор уже в ней.
- `node scripts/polygon.mjs --reset` → **«эталон: ДА»** (чеки 0, куплено 0,
  исключено 0, meals=1 checklist=4 facts=0).
- Окружение: dev-прокси `/api` смотрит в nginx :3000 (docker не поднят), для
  интерактива на :3000 запускался временный прокси на :8080 (в `tmp/`, не в git).
  Боевой путь same-origin, CORS при этом не участвует.

### 11.12.2026 — шаги 5 и 8 готовы (сессия coder-replay5)

**Шаг 5 «Состав: точка захвата базы и онлайн-путь».**

- Файлы: `src/components/mealCompositionOffline.ts`,
  `src/components/useMealCompositionModal.tsx`, тест
  `src/components/useMealCompositionModal.offline.test.tsx` (+4 теста).
- `composeCompositionResponse()`: на чистом ответе (`merged === false`) пишется
  `rememberBase(compositionScope(t,p), server)`; при `merged === true` показывается
  `mergeComposition` вместо `overlayComposition`. `local` строится из ПОСЛЕДНЕГО тела PUT
  в очереди (`desiredRows(base.items, payload)` + `desiredSubstitutions`) — так же, как
  в реплее, поэтому «что вижу» = «что уедет». Ответ экрана собирается из слитого тела
  поверх серверного (`withMergedBody`: строки, замены, локально добавленные строки,
  итоги, план по прайсам).
- Базы нет (кэш чистили) → и в расчёт, и в `syncBase` фиксируется текущий сервер (как в
  `replayChecklist`): серверные удаления не воскресают, следующая попытка не остаётся
  без базы.
- `enqueueCompositionWrite()` принимает `before` (снимок ДО правки) и зовёт
  `rememberBase`, если базы нет; хук передаёт `server ?? buildBaseFromRows()`.
- `useMealCompositionModal`: при `offlineNotice` или `hasPendingComposition` сохранение
  идёт в очередь даже при живой сети (прямой PUT затёр бы чужие онлайн-правки).
  Свободные продукты в этой ветке не создаются (id выдаёт сервер) — как и в прежней
  офлайн-ветке.
- Удалён ставший мёртвым `overlayComposition` (после замены на merge потребителей не
  осталось; вторая реализация слияния противоречила бы «одному владельцу» правила).
  Заодно `composeCompositionResponse` больше не теряет снимки ДРУГИХ приёмов похода
  при записи (`...snapshot`).

**Шаг 8 «Счётчики и выход».**

- `refreshPending()`: `isCompositionTripMark` исключён из счётчика — одна правка
  состава даёт «1 ждёт», а не 2.
- `stopAutoSync()` уже снимал таймер и подписки (проверено тестом); добавлен его вызов
  на logout в `AuthProvider` (App при переходе на /login не размонтируется).
- Тесты: `SyncManager.status.test.ts` (pending=1 при пометке + правке),
  `SyncManager.auto.test.ts` (после `stopAutoSync` нет ни таймера, ни подписки на сеть),
  `AuthProvider.test.tsx` (logout зовёт `stopAutoSync`).

**Ограничение (честно).** После повторного входа в том же SPA автосинк не
перезапускается: `App` стартует его один раз при монтировании, а logout остановил.
До перезагрузки страницы очередь не досылается. В шаге 8 перезапуск не заказан; если
нужен — это `startAutoSync()` в `refresh()` после входа (плюс мок в тестах AuthProvider).

**Прогоны.**

- `npm run test` — **209 файлов / 1625 тестов, 0 падений** (11.6 с);
  `npm run typecheck:all` — 0 ошибок; `npx eslint` по 8 изменённым файлам — 0;
  `npm run build` — успешно (1.63 с).
- Гейты паритета (фикстура 50): `m-trip-sostav` — **0/0/0**, `m-trip-menu` — **0/0/0**.
- Интерактив (Playwright, реальный бэкенд :8080, полигон 37): **3 прогона подряд**.
  Офлайн = обрыв API-запросов + событие `offline` (HMR-сокет жив, чтобы vite не
  перезагрузил страницу); в каждом прогоне: 1 неудачная попытка PUT офлайн
  (`net::ERR_INTERNET_DISCONNECTED`), после «онлайн» — **ровно 1 успешный PUT (200)**.
  Тело: `[640 SCALED 1.5, 641 RECIPE, 642 RECIPE, 643 SCALED 0.5]` — моя правка
  (арахис 120 г), серверная правка (семечки ratio 0.5) и НЕТ удалённой на сервере
  EXTRA-позиции. Журнал: `merged` «слито: моё — 1, с сервера — 3». После перезагрузки
  UI: 640:120, 641:80, 642:48, 643:20; удалённой позиции нет.
  - Почему EXTRA: строку рецепта omission'ом не удалить (бэкенд держит рецептные
    строки), поэтому «другое устройство» сначала добавило EXTRA-позицию, а пока
    браузер офлайн — удалило её (и уменьшило семечки).
  - Окружение: dev-прокси `/api` смотрит в nginx :3000 (docker не поднят) — на время
    прогона в `tmp/` (не в git) поднимался прокси :3000 → :8080.
- `node scripts/polygon.mjs --reset` → **«эталон: ДА»** (чеки 0, куплено 0, исключено 0,
  meals=1 checklist=4 facts=0, cost 266.12).

### 11.12.2026 — шаг 7 «Приём и попутные баги» готов (сессия coder-replay7)

- Прогресс: **шаг 7** сделан целиком; следующий по плану — **шаг 9** «Политика
  ретраев» (шаг 8 уже готов). Шаги 1–6 и 8 не переделывались.
- Файлы: `src/sync/replayMeal.ts` (новый: GET похода → сборка тела → PUT с новым
  ключом идемпотентности), `src/sync/SyncManager.ts` (ветка `meal/update` в цикле),
  `src/sync/SyncQueue.ts` (`updateEntityId`), `src/offline/tripLocalActions.ts`
  (remap/temp/delete), тесты `src/sync/SyncManager.meal.test.ts` (6),
  `src/offline/tripLocalActions.test.ts` (+3 → 10), `src/sync/SyncManager.urls.test.ts`
  (обновлён адрес `meal/update`).
- **Почему тело собирается, а не шлётся патчем:** `TripMealRequest` требует
  `mealType` и `recipeId` (`@NotNull`). Патч `{mealType}` дал бы 400, а тело из одного
  патча затёрло бы `peopleOverride`/`sortOrder`/блюдо. `prepareMealBody` =
  `mergeMealPatch(server, patch, server)` (патч уже дифф, база не нужна) +
  `peopleOverride` с сервера.
- **Исходы:** нет похода (GET 404) или приёма на сервере → `dropped` с журналом;
  конфликт версии (409 `CONCURRENT_MODIFICATION` / 412) → до 3 перечитываний;
  409 без конфликта → `dropped`; сеть/5xx/401/403 → `stuck`, элемент остаётся с
  причиной. После успеха: поля патча реально изменились → `merged` («слито: моё —
  mealType; остальное с сервера»), иначе `sent`.
- **Попутные баги:** `remapTripLocalId` правит сегменты `entityId` очереди
  (`SyncQueue.updateEntityId`) и переносит `syncBase`
  (`remapScope(composition:<t>/<temp>, composition:<t>/<real>)`); `updateLocalMeal`
  для temp-id вливает патч в pending `create` (update не создаётся; если create уже
  ушёл, update на temp-id бессмыслен и не ставится); `deleteLocalMeal` снимает
  create+update+composition-правки temp-приёма и чистит базу (`clearBaseIfDrained`),
  `deleteLocalManualItem` снимает create+update позиции.
- Тесты приведены к стандарту проекта: фикстуры-фабрики (`makeRecipe`/`makeMeal`/
  `makeManualItem`/`useCachedTrip`) и именованные константы id/полей вместо голых
  значений.
- Прогоны: `npm run test` — **210 файлов / 1634 теста, 0 падений** (12.5 с);
  `npm run typecheck:all` — 0 ошибок; `npx eslint` по изменённым файлам — 0.
- Гейт паритета (фикстура 50): `node scripts/parity/full-diff.mjs --screen
  m-trip-sostav` → **0 пропусков / 0 расхождений / 0 наложений**.
- **Интерактив** (Playwright, реальный бэкенд :8080, полигон 37, dev :5173 + прокси
  :3000→:8080): офлайн создан приём (temp-id `local-meal-…`), офлайн сменён тип на
  DINNER, онлайн досылка. Офлайн-POST упал `net::ERR_INTERNET_DISCONNECTED`; после
  правки в очереди **1 элемент — create с `mealType: DINNER`, 0 update**; онлайн
  **ровно 1 POST 201** (тот же temp `mealId` в теле, DINNER); на сервере было
  1 приём → стало 2 (в дне 1 → 2), ужин ровно один; журнал: 1 запись `sent`,
  **0 `stuck`**; ошибок страницы 0. Скрипт — `tmp/k1651-step7-offline-meal.cjs`
  (tmp/ в .gitignore; UI правки типа приёма в этом срезе нет, поэтому
  `updateLocalMeal` вызван как реальный модуль приложения в браузере).
- `node scripts/polygon.mjs --reset` → **«эталон: ДА»** (чеки 0, куплено 0,
  исключено 0, meals=1 checklist=4 facts=0, cost 266.12); добавленный приём удалён
  скриптом и сбросом.
- `SyncManager.urls.test.ts` обновлён по факту: `meal/update` с composite-адресом
  идёт на `PUT /trips/{t}/days/{d}/meals/{m}` (прежняя строка проверяла старый
  маршрут `/trips/{id}`).

### 11.12.2026 — шаг 9 «Политика ретраев» готов (сессия coder-replay9)

- Прогресс: **шаг 9** сделан целиком; шаги 1–8 не переделывались. После него по
  плану остаётся только шаг 10 (сборка и ручная проверка двумя профилями).
- Файлы: `src/sync/retryPolicy.ts` (новый, чистый: класс ошибки → решение),
  `src/sync/retryPolicy.test.ts` (15), `src/sync/SyncQueue.ts` (карантин и его
  снятие, статус попытки), `src/sync/SyncQueue.quarantine.test.ts` (5),
  `src/sync/SyncManager.ts` (пропуск карантина, классификация, повтор с backoff,
  `recordStuck`, `stuckCount`), `src/sync/SyncManager.retryPolicy.test.ts` (11),
  `src/sync/replay.ts` / `replayChecklist.ts` / `replayMeal.ts` (итог `stuck` несёт
  `httpStatus` и `quarantine`), `src/sync/syncJournal.ts` (`stuckDetail` различает
  карантин), `src/db/schema.ts` (`lastHttpStatus?`, `lastAttemptAt?`, `stuckAt?`),
  `src/pages/sync/useSyncQueuePage.ts` («Повторить» сначала снимает карантин).
- **Карантин = `stuckAt`.** `runSync` пропускает элементы с `stuckAt` целиком (ни
  запроса, ни записи в журнал). Единственный выход — `SyncQueue.clearQuarantine`
  (кнопка «Повторить»): она же обнуляет `retries`/`lastError`/`lastHttpStatus`/
  `needsAuth`, чтобы строка ушла из «Не отправлено» ещё до новой попытки.
- **403 двойственный, и это осознанная трактовка:** 401 всегда «ждёт входа»;
  403 становится `needsAuth` только если текст ошибки говорит про вход/токен
  (`JWT`, `token`, `expired`, `session`, `войти`…), иначе это карантин «нет прав».
  Карточка называла 403 и в карантине, и в auth-ветке; различает их текст, а не
  статус. `looksLikeAuth` покрыт тестами, прежний тест «403 → needsAuth»
  обновлён на два случая (нет прав / истёк токен).
- **5xx/сеть — повтор с backoff, но не в карантин:** до `REPLAY_ATTEMPTS` (3)
  попыток в одном прогоне с паузами `REPLAY_BACKOFF_MS` (0/300/900), затем элемент
  остаётся в очереди на следующий прогон. Backoff сознательно внутри прогона, а не
  «следующая попытка через N минут»: возврат сети должен отправлять сразу, иначе
  офлайн→онлайн ломается. Ключ идемпотентности стабилен, повтор POST безопасен.
- **409:** в реплее — 3 слияния за прогон (как было), затем карантин; в общем
  пути (нет цикла слияния) — 3 прогона, затем карантин. 409 без конфликта версии
  и 404 сохраняют прежнюю политику снятия.
- **`stuckCount` теперь = число карантинных элементов очереди**, а не «последняя
  запись журнала stuck»: сетевая ошибка пишет в журнал `stuck`, но «застряло» не
  означает. Старый тест счётчика по журналу заменён на прямое сравнение
  «сеть → 0, 400 → 1, «Повторить» → 0».
- Прогоны: `npx vitest run src/sync` — **178/178** (21 файл);
  `npm run test` — **213 файлов / 1666 тестов, 0 падений** (15.1 с);
  `npm run typecheck:all` — 0 ошибок; `npx eslint` по 14 изменённым файлам —
  0 ошибок (полный `npm run lint` — 0 ошибок / 206 предупреждений, старый долг);
  `npm run build` — успешно (1.74 с).
- Гейт паритета (фикстура 50): `node scripts/parity/full-diff.mjs --screen
  m-trip-sostav` → **0 пропусков / 0 расхождений / 0 наложений**.
- **Интерактив** (Playwright, dev :5173 + прокси :3000 → бэкенд :8080, полигон 37,
  `tmp/k1651-step9-retry.cjs`): **12/12 проверок**.
  - обрыв API (`route.abort`) → **3 попытки за прогон**, второй прогон ещё 3
    (элемент не заперт), `stuckAt` нет, журнал «ждёт сеть…»; после возврата сети
    ушло само;
  - ответ 400 → **1 запрос**, `stuckAt` стоит, `lastHttpStatus = 400`, журнал
    «сервер отклонил запрос (400) — данные не подходят; повтор только по кнопке
    «Повторить»»; второй прогон делает **0 запросов**;
  - кнопка «Повторить» в UI → карантин снят, реальный `PUT` дошёл до бэкенда
    (**204**), очередь пуста; ошибок страницы 0.
- `node scripts/polygon.mjs --reset` → **«эталон: ДА»** (чеки 0, куплено 0,
  исключено 0, meals=1 checklist=4 facts=0, cost 266.12) до и после интерактива.
- Не запускалось: `npm run test:coverage` (не входит в обязательные проверки шага).

### 11.12.2026 — шаг 10 «Сборка и ручная проверка» готов (сессия coder-replay10)

Проверка шагов 1–9, без переделки. Коммиты не делались (`Не коммить`).

**Прогоны (все — из раздела «Проверки»):**

- Целевые тесты: `npx vitest run` по 5 файлам — **54/54** (mergePolicy 18,
  syncBase 11, SyncManager.merge 8, tripStaging.merge 4, useMealCompositionModal.offline 13).
  **Найден и исправлен старый путь в этом файле:** `src/components/tripStaging.merge.test.ts`
  не существует (файл живёт в `src/utils/`); vitest молча пропускает отсутствующий путь,
  поэтому 4 теста до правки не запускались. Строка «Проверки» исправлена.
- `npm run lint` — **0 ошибок / 206 предупреждений** (ratchet 489).
- `npm run typecheck:all` — **0 ошибок**.
- `npm run test` — **213 файлов / 1666 тестов, 0 падений** (12.8 с).
- `npm run build` — **успешно** (1.67 с; прежнее предупреждение `INEFFECTIVE_DYNAMIC_IMPORT`).
- `npm run typecheck:no-any` — **красный, но не из-за реплея**: `mockProductImport.ts:5`,
  `mockRecipeImport.ts:6`, `mockUserProfile.ts:13` не в allowlist. Это тот же известный
  долг типизации мока, записанный 10.12.2026 в `tasks/mock-persistence.md` («не мои файлы»);
  заглушать его расширением allowlist не стал.
- `npm run test:coverage` — **красный, но не из-за реплея**: ровно те же 8 legacy-файлов
  (`userProfile.ts` 0 %, `DateRange.tsx`, `ManualItemsModal.tsx`, `SyncLogsTab.tsx`,
  `TripActions.tsx`, `TripDaysList.tsx`, `TripForm.tsx`, `preferences.ts`), что уже
  зафиксированы в `tasks/mock-persistence.md` и `tasks/frontend-ci-gates.md` (k1018)
  до начала этой задачи.
- `npm run check:coverage-include` — **красный, но не из-за реплея**: старый список
  ~50 legacy-файлов `src/components/**`. Гейт сканирует только `src/utils|api|components`,
  поэтому новые файлы `src/sync` его не касаются (`src/sync` вне области гейта).

**Гейты паритета (фикстура 50 «MOCK PARITY — Ладога 2026»):**

- `node scripts/parity/full-diff.mjs --screen m-trip-sostav` → **0 пропусков / 0 расхождений / 0 наложений**.
- `node scripts/parity/full-diff.mjs --screen m-trip-checks` → **0 / 0 / 0**.

**Ручная проверка двумя профилями (Playwright, реальный бэкенд :8080, полигон 37,
вход из прогретого `tmp/parity-auth-review@provision.app.json`; скрипт
`tmp/k1651-step10-two-profiles.cjs`, не в git).** Подготовка через API: в приём 97
добавлены EXTRA-строки «Масло сливочное» (id 700, 0.1 кг) и «Соль» (id 701, 0.02 кг).

- **A** (свой контекст/storageState) открыл состав онлайн → в `syncBase` зафиксирована
  база `composition:37/97`; ушёл офлайн (обрыв `/api/v1/**` + событие `offline`),
  ввёл масло **800 г → 0.8 кг** и сохранил: плашка «Нет связи: состав сохранён в
  очередь…», в очереди 2 элемента (`composition 37/97` + пометка `37/*`), база на месте.
- **B** (другой контекст) онлайн удалил соль и сохранил: **PUT 200**, на сервере соли нет,
  масло осталось 0.1.
- **A** вернулся онлайн (снят обрыв + событие `online`) → реплей: **ровно 1 PUT**,
  очередь пуста, **`pending = 0`**; на сервере **масло 0.8**, **соли нет**;
  журнал: **`merged` «слито: моё — 1, с сервера — 4»**.
- Повторный синк: **0 PUT**, очередь 0. Ошибок страницы в A и B — 0.
- Итог скрипта: **CHECKS 14/14 true** (база на открытии и после офлайн-сохранения,
  постановка в очередь, удаление соли у B, дренаж, pending 0, 1 PUT на реплей,
  масло 0.8, соль не воскресла, журнал «слито», 0 PUT на повтор, пустая очередь,
  без ошибок страницы).

**Полигон:** `node scripts/polygon.mjs --reset` → **«эталон: ДА»** (чеки 0, куплено 0,
исключено 0, meals=1 checklist=4 facts=0 cost=266.12); EXTRA-строки масла/соли убраны
возвратом состава к исходному (полигон их не сбрасывает).

**Замечание по рабочему дереву:** `src/pages/sync/useSyncQueuePage.ts` уже был изменён
(не закоммичен) до начала шага 10 — это правка шага 9 («Повторить» снимает карантин);
она не моя и не откатывалась. Дефектов реплея в шаге 10 не найдено, поэтому red→green
тест не заводился.
