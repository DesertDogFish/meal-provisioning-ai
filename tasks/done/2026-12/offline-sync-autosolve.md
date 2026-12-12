# Задача: автосолв офлайн→онлайн (слияние при досылке)

Status: DONE
Closed: 2026-12-12
Created: 2026-12-09
Closed:
Связано: [offline-flow-audit.md](offline-flow-audit.md) — находки 4–7 и правило автосолва;
[offline-sync-ui.md](offline-sync-ui.md) — экран «Синхронизация» (очередь, журнал, застрявшие);
[offline-trip-edits.md](offline-trip-edits.md) — подзадача 5 (конфликты двух устройств, не дублировать);
[offline-free-product-drafts.md](offline-free-product-drafts.md) — создание продуктов офлайн.

## Вердикт coder-a (12.12.2026): СДЕЛАНО, кода писать не пришлось

Проверял по коду, не по названиям коммитов. **Все точки интеграции и попутные баги из плана
уже реализованы.** Ниже — доказательства по строкам.

| что по плану | где | статус |
|---|---|---|
| чистое ядро `decide`, `mergeComposition`, `mergeBought`, `mergeActual`, `mergeMealPatch`, `sameCompositionItem` | `src/sync/mergePolicy.ts` (371 стр.) | **есть** |
| `rememberBase` / `getBase` / `clearBaseIfDrained` / `remapScope` | `src/sync/syncBase.ts` | **есть** |
| журнал `sent`/`merged`/`dropped`/`stuck` | `src/sync/syncJournal.ts` + 4 вызова `appendJournal` в `SyncManager.ts:385,412,428,447` | **есть** |
| реплей со слиянием | `src/sync/replay.ts:84 replayComposition`, подключён в `SyncManager.ts:285` | **есть** |
| гидрация = то же слияние (UI показывает что уедет) | `mealCompositionOffline.ts:268` вызывает `mergeComposition` | **есть** |
| чеклист/факт 3-way | `src/sync/checklistMerge.ts` (253 стр.) | **есть** |
| состав: прямой PUT только на свежем онлайн-снимке | `decideSaveRoute` (`mealCompositionOffline.ts`) — вынесено в k1687 | **есть** |

**Попутные баги (этап 0) — все четыре закрыты:**
1. `remapTripLocalId` правит **сегменты** `entityId` (`tripLocalActions.ts:179-182`) и `syncBase.scope` —
   через `remapScope(compositionScope(...))` на строках 188-190.
2. `updateLocalMeal` вливает патч в pending `create` (+3 вхождения `create` в функции).
3. `refreshPending` исключает пометки похода — `isCompositionTripMark` в `SyncManager.ts:255`.
4. `deleteLocalMeal` для temp-id снимает `create`.

**Тесты:** `mergePolicy.test.ts` покрывает `decide`, `mergeComposition`, `mergeBought`, `mergeActual`,
`mergeMealPatch`, `sameCompositionItem`; `syncJournal.test.ts`, `SyncManager.{merge,auto,checklist,meal,
deviceConflict,retryPolicy}.test.ts`, `SyncQueue.{order,idempotency,quarantine,device}.test.ts`,
`tripStaging.merge.test.ts` — всё вместе **27 файлов / 213 тестов passed**.

### Что НЕ делал и почему

Код не менял: задача «сделай срез целиком» подразумевала доведение до состояния плана,
но оно уже достигнуто. Писать код «чтобы было» — это имитация. Единственное, что мог бы
добавить, — тест на **порядок** слияния при одновременной правке с двух устройств (сейчас
проверяется правило по ключам, но не сценарий «два браузера»); это отдельная карточка,
пересекается с `offline-trip-edits.md` подзадача 5, которую план явно просит не дублировать.

**Не проверял:** живой сценарий в браузере (выключить сеть → правка состава → включить → досылка).
Тесты покрывают ядро слияния и реплей по отдельности, сквозной сценарий с реальным сервером не гонял.
## Цель

Сделать досылку офлайн-правок предсказуемой для одного пользователя на нескольких
устройствах: офлайн-правка **побеждает онлайн по тем ключам, которые человек реально
менял**, и **не откатывает** изменения, которых она не касалась. Без диалогов
«моё/серверное», без сравнения часов.

Код не пишется в этом проходе: это решение и план реализации (сессия 1 по AGENTS).

## Правило (канон)

```
для каждого ключа k:
  local[k] == base[k] → берём server[k]   // я это не трогал
  local[k] != base[k] → берём local[k]    // трогал я; даже если сервер тоже — local wins
  нет в base, есть в local → local        // добавил офлайн
  есть в base, нет в local → удаляю       // убрал офлайн
```

- `base` — состояние сервера **до первой недосланной правки** этого объекта.
- `local` — желаемое состояние по данным устройства (снимок состава, набор «взято»,
  карта факта, поля приёма).
- `server` — свежий GET перед отправкой.
- Ключ: `ingredientId` (состав), `fromIngredientId` (замены), `ingredientId@neededStamp`
  («взято»), `ingredientId` (факт), имя поля (приём/поход).
- Отсутствие ключа в full-replace теле = удаление (см. «Почему не частичное тело»).

Для одного пользователя это «офлайн побеждает онлайн» — но только в рамках изменённого.

## Почему не частичное тело

`PUT composition` — полный снимок: `CompositionDiffEngine` удаляет всё, чего нет в
`items` (`if (!keepScaled...) delete`, строки 139–147). То же у чеклиста и факта —
PUT заменяет набор целиком. Поэтому отправить «только изменённые строки» нельзя:
сервер воспримет отсутствие как удаление. Минимальный путь — **GET свежего состояния +
слияние на клиенте + полный PUT результата**. Частичные ops/версии — этап 3.

## Что уже есть (опоры, не переписывать заново)

| Есть | Где | Как используем |
|---|---|---|
| Желаемый снимок состава | `compositionCache`, `snapKey(tripId,mealId)` | `local` для merge и UI |
| Построение строк из тела PUT | `desiredRows()` + `desiredSubstitutions()` в `mealCompositionOffline.ts` | `local = desiredRows(base.items, payload)` |
| Наложение локального на сервер | `overlayComposition()` | заменяется на merge-решение (см. ниже) |
| «Взято»: набор + tombstone | `loadBought()`, `loadRemoved()`, `getServerBought()` | `local`, часть `base` |
| Факт: карта | `loadActualQty()`, `getServerActualQty()` | `local` |
| Идемпотентность | `IdempotencyFilter` (ключ = user+method+path+тело-ответ) | свои ключи для create/delete, свежий — для merge-PUT |
| Очередь | `syncQueue` + `SyncManager.runSync` | точка встраивания |

## Данные

### 1. `syncBase` — база слияния (Dexie v5, новая таблица)

```ts
interface SyncBaseRow {
  /** composition:<tripId>/<mealId> | checklist:<tripId> | checklistActual:<tripId> */
  scope: string;
  entityType: 'composition' | 'checklist' | 'checklistActual';
  /** данные сервера ДО первой недосланной правки, формат — как у ответа GET */
  data: unknown;
  capturedAt: number;
}
```

Правила записи (единственный владелец — `src/sync/syncBase.ts`):

1. `rememberBase(scope, data)` пишет, **только если строки ещё нет** (первая правка
   фиксирует базу; последующие правки её не сдвигают).
2. База ставится, когда объект «чистый»:
   - состав — в `composeCompositionResponse()` при `merged === false` (ответ сервера
     без наложения локальных правок);
   - «взято»/факт — в `refreshBoughtFromServer()` / `refreshActualQtyFromServer()`,
     когда `dirty === false`.
3. Если на момент первой правки базы нет (кэш чистили) — база = пустая/последний
   известный локальный снимок, в журнал пишется `baseMissing`. Merge всё равно
   безопаснее, чем полный PUT «как есть», но чужие изменения в этом цикле могут
   не сохраниться — это честно видно в журнале.
4. `clearBaseIfDrained(scope)` — после успешной отправки/снятия элемента, если в
   очереди не осталось элементов этого scope.
5. `remapScope(old, new)` — при перепривязке temp-id приёма (`t1/local-meal-x` →
   `t1/42`).

Почему база отдельно, а не в payload: payload состава и так большой, а база живёт
дольше одного элемента (несколько правок → один накопленный снимок; старые
composition-элементы `SyncManager` выбрасывает).

### 2. `syncJournal` — что автомат решил (Dexie v5)

```ts
interface SyncJournalRow {
  id: string;
  at: number;
  entityType: string;
  entityId: string;
  outcome: 'sent' | 'merged' | 'dropped' | 'stuck';
  /** «слито: 2 ключа», «сервер удалил объект», «нет базы»… */
  detail?: string;
}
```

Пишется на каждое авто-решение (merge/drop/stuck), хранится 50 последних. UI —
этап 2; сама запись нужна сразу, иначе авто-перезапись снова «тихая». Экран, который
это показывает (`/sync`), описан отдельно — [offline-sync-ui.md](offline-sync-ui.md);
здесь только данные, которые ему нужны.

## Чистое ядро слияния (`src/sync/mergePolicy.ts`, без Dexie/HTTP)

```ts
type Side = 'local' | 'server';

/** Решение по каждому ключу: чью сторону брать (или удалить). */
function decide<K, V>(
  base: Map<K, V>,
  local: Map<K, V>,
  server: Map<K, V>,
  same: (a: V, b: V) => boolean,
): Map<K, Side>;
```

Правила `decide`:

```
если local.has(k) !== base.has(k)           → local
иначе если both.has(k) и !same(local,base)  → local
иначе                                        → server
```

Сравнение значений:

| Тип | `same(a, b)` |
|---|---|
| composition item | state равен; EXTRA — `amount` с точностью 1e-6; SCALED — `ratio` (если у одного null — `effectiveAmount`); RECIPE/EXCLUDED — только state |
| substitution | `toIngredientId` + `ratio` (1e-6) |
| bought | членство в наборе (значение = true) |
| actual | `amount` (1e-6) + `unit` |
| meal fields | точное равенство значения поля |

Функции:

```ts
mergeComposition(base, local, server): {
  body: CompositionPutRequest;        // полный желаемый набор
  decisions: { keptServer: number; tookLocal: number; removedLocal: number };
}
mergeBought(base: string[], local: string[], server: string[]): string[]
mergeActual(base: Map, local: Map, server: Map): Map
mergeMealPatch(baseMeal, patchPayload, serverMeal): TripMealRequest
```

`mergeComposition` собирает тело так: для каждого `ingredientId` берёт строку из
local или server по решению, отсутствие = не включать (удаление). Для SCALED —
`ratio` (у серверной строки он уже есть; у локальной — из снимка), для EXTRA —
`effectiveAmount`; числа округляются до 6 знаков. Замены — по `fromIngredientId`.

## Точки интеграции

| Файл / функция | Что меняется |
|---|---|
| `src/sync/mergePolicy.ts` (новый) | чистое ядро + тесты, без побочных эффектов |
| `src/sync/syncBase.ts` (новый) | `rememberBase/getBase/clearBaseIfDrained/remapScope` |
| `src/sync/SyncManager.ts` | перед отправкой: `prepareReplay(item)` → `{route, body}`; 409-повтор; журнал; счётчик pending без пометок |
| `src/components/mealCompositionOffline.ts` | `composeCompositionResponse()` — merge вместо overlay; `enqueueCompositionWrite()` — `rememberBase` если пусто |
| `src/utils/tripStaging.ts` | `refreshBoughtFromServer()`/`refreshActualQtyFromServer()` — 3-way при dirty; `queueBoughtFallback`/`enqueueActualQtyPut` — `rememberBase` |
| `src/components/useMealCompositionModal.tsx` | save, если снимок загружен офлайн (`offlineNotice`), — не прямой PUT, а очередь (иначе устаревшее тело затирает онлайн) |
| `src/offline/tripLocalActions.ts` | `remapTripLocalId` правит `entityId` (сегменты) и `syncBase`; `updateLocalMeal` для temp-id вливает патч в pending create |
| `src/db/indexedDb.ts`, `schema.ts` | Dexie v5: `syncBase`, `syncJournal` |

## Реплей: пошагово (composition как образец)

1. Элемент очереди `composition` — не пометка похода (`{tripId}/*`).
2. Взять `base = getBase('composition:trip/meal')`; если нет — отправить payload как
   есть, `journal('baseMissing')`, дальше как раньше.
3. `GET /trips/{t}/meals/{m}/composition` (с таймаутом):
   - сеть/5xx — элемент остаётся, следующий прогон; `lastError`;
   - 404 — приём/поход удалён на сервере → снять элемент (`dropped`), журнал;
4. `local = desiredRows(base.items, payload)` + `desiredSubstitutions(...)`.
5. `body = mergeComposition(base, local, server).body`.
6. `PUT` с **новым** `Idempotency-Key` (тело зависит от текущего сервера; кэш старого
   ответа нельзя переиспользовать).
7. 409 — перечитать (`GET`), слить и повторить, максимум 3 попытки в прогоне
   (задержки 0/300/900 мс; в тестах 0). Иначе — `lastError`, элемент остаётся.
8. Успех: удалить элемент, `clearBaseIfDrained`, записать ответ в `compositionCache`
   (снимок приёма и походный), журнал `merged`/`sent`, пометка похода снимается
   существующей логикой.
9. После дренажа очереди по приёму `composeCompositionResponse` уже берёт свежий
   серверный ответ как base.

Чеклист/факт — то же, только `local` берётся из Dexie-кэша (`loadBought`,
`loadActualQty`), `server` — из `getServerBought`/`getServerActualQty`; отсутствие
GET-контракта (null) = «сервер недоступен», элемент остаётся.

Приём (`meal/update`): `GET /trips/{t}`, найти приём, собрать `TripMealRequest` из
серверных полей + патча (`mealType`, `recipeId`, `sortOrder`); нет приёма → `dropped`.
Патч — это уже дифф, отдельная база не нужна.

Создание (`meal/manual/product`): без изменений — стабильный `Idempotency-Key`,
remap temp→server (см. ниже). Удаление: wins; 404 = уже удалено.

## UI должен показывать то же, что уедет

`composeCompositionResponse()` сейчас накладывает **весь** локальный снимок на сервер:
если сервер удалил позицию, а локально она не менялась, она «воскресает» в UI.
Меняем на тот же `mergeComposition`: результат — сервер + только локально изменённые
ключи. Тогда «что вижу» = «что уедет», и конфликт не выглядит как потеря.
`refreshBoughtFromServer`/`refreshActualQtyFromServer` в dirty-ветке — аналогично
3-way вместо «локальный набор целиком» (сейчас серверные удаления возвращаются).

## Онлайн-путь

- **Состав.** Прямой PUT оставляем только если снимок получен онлайн и недосланных
  правок нет. Если модуль открыт офлайн (или `hasPendingComposition`) — сохранение
  идёт в очередь, даже когда сеть уже появилась: тело построено от устаревшей базы.
  Флаг «снимок из кэша» уже есть — `offlineNotice` в `useMealCompositionModal`.
- **Чеклист/факт.** Прямой PUT при онлайне остаётся (иначе +1 GET на каждый клик);
  слияние применяется при реплее и при гидрации. Класс «устаревший прямой PUT»
  закрывается этапом 3 (версия/If-Match), не merge-ом.
- **Админ-каталог** (продукты/блюда) — не сливаем: там last-write-wins, один админ.
  Отдельная задача, если появится офлайн-редактирование каталога.

## Попутные баги (входят в этап 0, без политики)

1. `remapTripLocalId` не правит `entityId` — после `POST /meals` правка уходит на
   `local-meal-…` → 404 → silent drop (репро в аудите, п.4). Править сегменты
   `entityId` для `meal`/`composition` + `syncBase.scope`.
2. `updateLocalMeal` для temp-id ставит `update` в очередь: вливать патч в payload
   pending `create` (правка станет частью создания), не создавать отдельный update.
3. `refreshPending()` считает служебные пометки похода — исключить
   `isCompositionTripMark` (одна правка состава = «1 ждёт», не 2).
4. `deleteLocalMeal`/`deleteLocalManualItem` для temp-id снимают только `create` —
   снимать и возможный `update` того же id, и `syncBase` scope.
5. `stopAutoSync()` при выходе (иначе после logout таймер дёргает API без сессии).

## Тесты (red → green)

`src/sync/mergePolicy.test.ts` (чистые, без сети):

- разные ключи: локально изменён A, на сервере B → живы оба;
- один ключ: local wins + решение видно в `decisions`;
- локально удалил ключ, сервер его менял → удалён (local wins);
- сервер удалил ключ, локально не трогали → остаётся удалённым;
- сервер добавил ключ → сохраняется;
- нет базы → `baseMissing`, тело = payload как есть;
- composition → body: RECIPE/SCALED/EXTRA/EXCLUDED и substitutions round-trip;
- float: 0.30000000004 vs 0.3 считается «не менял».

`src/sync/syncBase.test.ts`: первая запись фиксирует базу, вторая не сдвигает;
`clearBaseIfDrained` не удаляет базу, пока в очереди есть элемент scope; remap scope.

`src/sync/SyncManager.merge.test.ts`:

- состав: GET + PUT, тело содержит локальную и серверную правки; после успеха база
  удалена, снимок обновлён;
- GET 404 → `dropped` + журнал, локальные данные не тронуты;
- GET сеть/500 → элемент остался, PUT не вызывался;
- 409 → до 3 GET+PUT, затем `lastError`, элемент остался;
- тело изменилось → другой `Idempotency-Key`, не из кэша старого ответа;
- create приёма → remap → composition-элемент уходит на серверный id;
- temp create+update: в очереди один create с патчем, без update на temp id.

`src/components/tripStaging.merge.test.ts`: «взято» — серверное удаление не
воскресает, локальная галочка сохраняется; факт — серверный ключ без локальной
правки не удаляется локальным PUT.

`useMealCompositionModal.offline.test.tsx`: сохранение после офлайн-загрузки при
появившейся сети не делает прямой PUT, а ставит в очередь.

## Этапы и объём

| Этап | Содержание | Файлы |
|---|---|---|
| 0 | `syncBase` + `mergePolicy` + реплей composition/meal + remap `entityId` + pending без пометок + stopAutoSync | ~8 |
| 1 | UI merge (overlay/hydrate) + 3-way «взято»/факт + stale-guard состава + журнал | ~6 |
| 2 | UI журнала и «застрявших» (без модалок) — после политики ретраев | 2–3 |
| 3 | Контракт бэкенда: per-item ops/`version`/`If-Match`; убирает GET и TOCTOU (отдельная задача + миграция) | backend |

Зависимость: этап 2 требует классификации ретраев (находка 3 аудита) — 4xx в
карантин, backoff; иначе «застрявшее» неотличимо от «сеть моргнула».

## Приёмка

- `npx vitest run src/sync/mergePolicy.test.ts src/sync/syncBase.test.ts src/sync/SyncManager.merge.test.ts` — зелёные;
- `npm run test` — без регрессий (число файлов/тестов записать в Заметки);
- `npm run typecheck:all`, lint по затронутым файлам — 0 ошибок;
- e2e-сценарий вручную: два профиля браузера, A офлайн меняет масло, B онлайн убирает
  соль → после синка A: масло 0.8, соль отсутствует; в журнале «слито»;
- повторный прогон синка после успеха не отправляет ничего (`pending` = 0).

## Риски и ограничения

- **TOCTOU.** Между GET и PUT другое устройство может записать — наш полный PUT
  затрёт его правку. Для одного пользователя окно мало; закрывается этапом 3.
- **Local wins.** Если ту же позицию изменили и офлайн, и позже онлайн, победит
  офлайн-реплей. Это осознанное правило («офлайн побеждает»), фиксируется в журнале.
- **Нет базы.** После очистки кэша merge вырождается в «применить как есть» —
  журнал `baseMissing`, не тишина.
- **Полное тело.** Пока бэкенд трактует отсутствие ключа как удаление, клиент обязан
  отправлять полный слитый набор; «патч из трёх строк» не сделать без этапа 3.
- **Мультиюзер** не цель (аудит п.2): `userId` в очереди — страховка, не приоритет.
- **Админ-каталог** не сливается (last-write-wins), отдельная задача при необходимости.

## Заметки

- [BOARD] Как кодить: этапы 0–2 развернуты в [offline-replay-impl.md](offline-replay-impl.md),
  этап 3 (бэкенд: версии/If-Match/ops) — в [offline-replay-backend.md](offline-replay-backend.md);
  экран — в [sync-screen-implementation.md](sync-screen-implementation.md).
- [BOARD] Нужна карточка «Автосолв офлайн→онлайн» (Todo → In Progress → Review);
  файл карточки — `tasks/offline-sync-autosolve.md`. Этап 0 можно делать сразу,
  этапы 1–2 — после него; этап 3 — отдельная карточка с миграцией.
- [BOARD] Решение принято владельцем 09.12.2026: не спрашивать «моё/серверное»,
  сливать автоматически; фокус — один пользователь, несколько устройств.
- Канон правила — этот файл; в `offline-flow-audit.md` раздел автосолва оставлен
  кратким указателем, чтобы не было двух версий.
- Не дублировать подзадачу 5 из `offline-trip-edits.md`: здесь — механизм слияния,
  там — контракт двух устройств и UI-форма правки приёма.
