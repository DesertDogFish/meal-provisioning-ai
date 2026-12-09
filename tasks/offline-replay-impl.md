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

- [ ] 1. **Чистое ядро, тесты первыми.** Создать `src/sync/mergePolicy.test.ts` с
  случаями из autosolve: разные ключи выживают оба; один ключ → local wins; локальное
  удаление; серверное удаление; сервер добавил; нет базы → `baseMissing`; round-trip
  RECIPE/SCALED/EXTRA/EXCLUDED + substitutions; `0.30000000004 == 0.3`.
  Прогнать `npx vitest run src/sync/mergePolicy.test.ts` — красный.
  Затем `src/sync/mergePolicy.ts`: `decide()`, `mergeComposition()`, `mergeBought()`,
  `mergeActual()`, `mergeMealPatch()`, таблица `same()` строго из autosolve.
  Без Dexie, без HTTP, без даты. Приёмка: тест зелёный, файл без `any`.

- [ ] 2. **База слияния в БД браузера.** В `src/db/schema.ts` и `src/db/indexedDb.ts`
  поднять Dexie до v5 и добавить таблицы `syncBase`, `syncJournal` (поля — из
  autosolve). Новый `src/sync/syncBase.ts` с API:
  `rememberBase(scope, data)` (только если строки нет — первая правка фиксирует базу),
  `getBase(scope)`, `clearBaseIfDrained(scope)`, `remapScope(old, new)`.
  Тест `syncBase.test.ts`: вторая запись не сдвигает базу; не чистить, пока в
  очереди есть элементы scope; remap `t1/local-x` → `t1/42`.
  Приёмка: `npx vitest run src/sync/syncBase.test.ts` зелёный.

- [ ] 3. **Журнал в ядре синка.** `src/sync/syncJournal.ts` (или внутри
  `syncBase.ts`): `appendJournal({entityType, entityId, outcome, detail})`,
  writable outcomes `sent|merged|dropped|stuck`, хранить 50 последних, после записи
  `dispatchEvent(new Event('provision-sync-journal-changed'))`. Добавить в `SyncState`
  поля для экрана: `stuckCount`, `authWaiting`, `currentItemId`, `runTotal`,
  `runDone`, `nextRunAt`. Приёмка: тест на лимит 50 и событие; подписчики получают
  обновление без polling.

- [ ] 4. **Подготовка тела перед отправкой.** В `src/sync/SyncManager.ts` добавить
  `prepareReplay(item)` по рецепту autosolve (шаги 1–8 раздела «Реплей»): взять base,
  свежий GET (таймаут), собрать `local`, вызвать `merge*`, вернуть `{route, body}`.
  Нет базы → отправить payload как есть + `journal('baseMissing')`. GET 404 →
  `dropped` + журнал, элемент снять. Сеть/5xx → элемент оставить, `lastError`.
  После merge-PUT body изменился → **новый** `Idempotency-Key` (не переиспользовать
  ответ старого по ключу). Тест `SyncManager.merge.test.ts`: состав GET+PUT, 404,
  5xx, 409 (до 3 попыток 0/300/900 мс, в тестах 0), новый ключ.
  Приёмка: `npx vitest run src/sync/SyncManager.merge.test.ts` зелёный.

- [ ] 5. **Состав: точка захвата базы и онлайн-путь.** В
  `src/components/mealCompositionOffline.ts`: `composeCompositionResponse()` —
  при `merged === false` сначала `rememberBase`, затем показывать результат
  `mergeComposition` (не `overlayComposition`!); `enqueueCompositionWrite()` —
  `rememberBase` если базы ещё нет. В `src/components/useMealCompositionModal.tsx`:
  если снимок грузился офлайн (`offlineNotice`) или есть `hasPendingComposition`,
  сохранение идёт в очередь, даже когда сеть вернулась (прямой PUT затрёт онлайн).
  Тест `useMealCompositionModal.offline.test.tsx`. Приёмка: UI показывает ровно то,
  что уедет; серверные удаления не «воскресают».

- [ ] 6. **«Взято» и факт.** В `src/utils/tripStaging.ts`: `refreshBoughtFromServer()`
  и `refreshActualQtyFromServer()` в dirty-ветке вызывают `mergeBought`/`mergeActual`
  вместо «наложить весь локальный набор»; в чистой ветке — `rememberBase`.
  `queueBoughtFallback`/`enqueueActualQtyPut` также фиксируют базу. Тест
  `tripStaging.merge.test.ts`: серверное удаление не воскресает, локальная галочка
  сохраняется, серверный факт без локальной правки не удаляется.
  Приёмка: тест зелёный; прямой PUT чеклиста/факта при онлайне остаётся.

- [ ] 7. **Приём и попутные баги.** `prepareReplay` для `meal/update`: GET
  `/trips/{t}`, собрать `TripMealRequest` из серверных полей + патча (`mealType`,
  `recipeId`, `sortOrder`); нет приёма → `dropped`. В `src/offline/tripLocalActions.ts`:
  `remapTripLocalId` правит `entityId` и `syncBase.scope`; `updateLocalMeal` для
  temp-id вливает патч в pending `create`, не создаёт `update`; `deleteLocalMeal`/
  `deleteLocalManualItem` снимают и `create`, и возможный `update`, и базу.
  Приёмка: тесты на remap, temp create+update, delete temp.

- [ ] 8. **Счётчики и выход.** В `SyncManager.refreshPending()` исключить
  `isCompositionTripMark` (одна правка состава = «1 ждёт», не 2). В
  `stopAutoSync()` — снимать подписки/таймеры; вызвать на logout в
  `src/components/AuthProvider.tsx`. Приёмка: тест на pending=1 после одной правки
  состава и на отсутствие API-вызовов после выхода.

- [ ] 9. **Политика ретраев (нужна экрану).** Классифицировать ошибки в
  `SyncManager`: 400/403/422 → `stuckAt` + `lastHttpStatus` (карантин, повтор только
  по кнопке); 401/403 auth → `needsAuth`; 5xx/сеть → обычный retry с backoff; 409 →
  3 попытки слияния, затем `stuckAt`. «Повторить» сбрасывает карантин.
  Приёмка: таблица состояний в тесте; «застряло» отличается от «сеть моргнула».

- [ ] 10. **Сборка и ручная проверка.** Прогнать команды ниже; вручную двумя
  профилями браузера: A офлайн меняет масло, B онлайн убирает соль → после синка A
  масло 0.8 и соли нет; в журнале «слито». Повторный синк не отправляет ничего.
  Приёмка: числа прогонов записать в Заметки; `pending = 0` после дренажа.

## Проверки

```bash
npx vitest run src/sync/mergePolicy.test.ts src/sync/syncBase.test.ts \
  src/sync/SyncManager.merge.test.ts src/components/tripStaging.merge.test.ts \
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
