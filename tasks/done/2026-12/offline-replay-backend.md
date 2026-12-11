# Задача: бэкенд-контракт досылки (версии, If-Match, per-item ops)

> **Бэкенд-часть реализована** (коммит `2db2785c` «backend: If-Match, 412 and per-item composition ops (offline replay steps 2-7)»):
> `If-Match` + `VersionConflictException` → 412 на `PUT composition`, `ChecklistBoughtController`,
> `ChecklistActualQtyController`; per-item операции состава (`PATCH /trips/{id}/meals/{mealId}/composition`).
> Остаток — клиент: `offline-replay-impl.md` (GET→merge→PUT до этапа 3, затем переход на per-item ops).
> Локально dev-бэкенд на :8080 был на старом билде (GET без `version`, PUT с неверным If-Match → 400) —
> для живой проверки нужен перезапуск с текущим кодом.


Status: DONE (бэкенд-часть; остаток — клиентский реплей в offline-replay-impl.md)
Created: 2026-12-09
Closed:
Связано: [offline-sync-autosolve.md](offline-sync-autosolve.md) — этап 3 и причины;
[offline-replay-impl.md](offline-replay-impl.md) — клиентский реплей до этапа 3;
[sync-screen-implementation.md](sync-screen-implementation.md) — «застрявшие» на экране.

## Цель

Убрать TOCTOU и полный PUT-снапшок из досылки: сервер отдаёт версию объекта,
клиент отправляет её в `If-Match`, а для составов/чеклистов/факта появляется
операция по ключам вместо «полный набор или удаление всего отсутствующего».
Тогда merge на клиенте остаётся запасным путём, а не единственной защитой.

Пока этап 3 не готов, клиент делает GET→merge→PUT (см. `offline-replay-impl.md`) —
 **не** переписывать его заранее.

## Что уже есть (не изобретать заново)

- `TripMeal` — `@Version` (этот агрегат уже даёт 409 при PUT composition);
  `TripChecklistBought`, `TripChecklistActualQty` — свои `@Version`;
  `TripIngredientSubstitution`, `TripDay`, `Trip` тоже версионированы.
- `IdempotencyFilter`/`IdempotencyService`: ключ = пользователь + метод + путь,
  2xx кэшируется на TTL, не-2xx снимает захват, чужой ключ на другом пути → 422.
- `MealCompositionService.putComposition()` и `CompositionDiffEngine` — полный
  диф-коммит; `CompositionResponseBuilder` собирает GET-ответ.
- Ошибки маппятся в `com.provision.exception.WebExceptionsHandler`.

## Порядок работ (10 шагов)

- [ ] 1. **Сначала контракт и ADR.** В `ARCHITECTURE.md` (раздел API-контракт) зафиксировать:
  GET composition/checklist/actual возвращает `etag`/`version` строки; PUT принимает
  `If-Match`, при несовпадении — `412 PRECONDITION_FAILED`; рекомендуемый вызов для
  частичных правок — `PATCH /trips/{t}/meals/{m}/composition` с `{version, ops:[…]}`
  (`ops` = `add|update|delete` по `ingredientId`/`fromIngredientId`), ответ = PUT-ответ
  (свежий GET). Альтернатива (per-item `PUT /…/items/{id}`) допускается только если
  зафиксировать её здесь же. Одновременно обновить `backend/README.md` и mock-слой
  `src/api/mockServer.ts`. Приёмка: контракт-тест `npm run test:contract` зелёный;
  в коде ещё ничего не менялось.

- [x] 2. **Версия в ответах GET.** `MealCompositionDtos.CompositionResponse` — новое
  поле `version` (Long, из `TripMeal.version` агрегата); `CompositionResponseBuilder`
  заполняет. Аналогично DTO ответов `ChecklistBoughtController` и
  `ChecklistActualQtyController` — версия соответствующих строк/агрегата.
  Тесты контроллеров: GET отдаёт версию, она меняется после записи.
  Приёмка: per-class тесты зелёные; `ARCHITECTURE.md` не разошёлся с DTO.

- [x] 3. **Миграция — только если нужна.** (миграция НЕ потребовалась; см. Заметки) Проверить каталог
  `backend/src/main/resources/db/migration`: для версий composition/checklist/actual
  колонки уже есть (`@Version`). Если новой колонки нет — обычная Flyway-миграция
  со следующим номером после последней в каталоге (номер не фиксировать в документах).
  Приёмка: `SnapshotIsolationIntegrationTest`, `FlywayUpgradeIntegrationTest`,
  чистка тестовых БД по `skills/testing.md`; stale-файлы из `target/classes` убрать.

- [x] 4. **If-Match на PUT composition.** В `TripController`/
  `MealCompositionService`: читать `If-Match`, требовать числовую версию (400 при
  отсутствии/невалиде), сравнивать с текущей до `diffEngine.applyDiff`, при
  расхождении бросать новое исключение → `WebExceptionsHandler` → 412 с кодом
  `VERSION_CONFLICT` и подсказкой «перечитать и повторить». Успешный ответ — тот же
  GET composition + новая версия. Приёмка: тесты 412 / 400 / success; 409 от
  `@Version` остаётся как физическая гонка и не смешивается с 412.

- [x] 5. **If-Match на чеклист и факт.** То же для
  `ChecklistBoughtController`/`ChecklistActualQtyController`: PUT заменяет набор,
  поэтому 412 критичен (иначе «устаревший прямой PUT» стирает чужие отметки).
  Приёмка: тесты на устаревший PUT и на успешный с актуальной версией.

- [x] 6. **Per-item ops для composition.** Реализовать выбранный в шаге 1 вызов:
  валидация `version`, уникальность `ingredientId`/`fromIngredientId`, ресолв
  trip-scoped id как в `putComposition`, запрет самозамен, применение `ops` в одной
  транзакции, ответ = свежий GET. Приёмка: тесты add/update/delete, дубли, самозамена,
  412, 404 приёма/похода; полный PUT остаётся совместимым.

- [x] 7. **Идемпотентность merge-PUT.** (characterization-тесты; прод-код не менялся) Явно описать и протестировать: клиент
  генерирует **новый** `Idempotency-Key`, когда тело изменилось после merge;
  старый ключ с новым телом не переиспользуется; 412/422 releases key, повтор после
  свежего GET использует новый ключ; создающие/удаляющие операции сохраняют
  стабильный ключ. Тест `IdempotencyFilterTest`/`IdempotencyServiceTest`.
  Приёмка: нет «залипшего» ответа 2xx после 412; чужой ключ по-прежнему 422.

- [ ] 8. **Переключение клиента (в связке с задачей реплея).** После готовности
  бэкенда в `src/sync/SyncManager.ts` убрать предварительный GET перед PUT и слать
  `If-Match` + ops; при 412 — один свежий GET, повторный merge, не больше 3 попыток;
  старый GET→merge→PUT оставить как fallback для старых серверов. Тесты в
  `SyncManager.merge.test.ts`. Приёмка: `npm run test:contract`, `npm run test`.

- [ ] 9. **Обработка ошибок на экране.** 412/VERSION_CONFLICT не должен попадать в
  «застрявшие» как 400 (там человек ничего не может сделать): маппить в повторяемый
  конфликт с авто-ретраем; 400/403/422 остаются карантином «Повторить/Снять».
  Приёмка: тест `SyncPage`/`useSyncPage` на 412 и на 422.

- [ ] 10. **Гейты и доки.** Прогнать бэкенд-тесты затронутых классов, контрактные и
  фронтенд-тесты; обновить `ARCHITECTURE.md`, `backend/README.md`, `README.md`
  (если меняется поведение, видимое пользователю), mock-слой. Числа записать в
  Заметки. Приёмка: мобильный контракт не сломан (origin `https://localhost`,
  CORS mobile-origins без изменений).

## Проверки

```bash
# backend, один класс за прогон (Windows: cmd.exe /c "mvn ..."; переменные из .env)
cd backend
MAVEN_OPTS="-Xmx400m -XX:MaxMetaspaceSize=256m -XX:+UseSerialGC -XX:ReservedCodeCacheSize=64m -XX:+EnableDynamicAgentLoading -Xshare:off -Dfile.encoding=UTF-8" \
JWT_SECRET=ci-test-secret-key-for-jwt-tokens-must-be-at-least-256-bits-long-hs256-ok \
mvn -B -o test -DforkCount=0 -Dtest='ИмяКласса' -DfailIfNoSpecifiedTests=false

# миграции (дополнительно)
# SnapshotIsolationIntegrationTest, FlywayUpgradeIntegrationTest + чистка provision% на :5433

cd ..
npm run test:contract
npm run lint
npm run typecheck:all
npm run test
npm run test:coverage
npm run build
```

## Приёмка задачи

- Контракт зафиксирован до кода и совпадает с DTO/mock/реализацией.
- GET→merge→PUT больше не нужен на свежем сервере; TOCTOU закрыт `If-Match`.
- 412 авто-повторяется, 400/403/422 требуют человека; Idempotency-Key не «залипает».
- Полный PUT и старый клиент работают (обратная совместимость).
- Все тесты выполнены, числа записаны; без регрессий в мобильном контракте.

## Заметки

- [BOARD] Нужна карточка «Бэкенд-контракт досылки» (Todo → In Progress → Review);
  файл — `tasks/offline-replay-backend.md`. Этап 3 не блокирует этапы 0–2.
- Не запускать без Docker/памяти `UserPricesIntegrationTest`,
  `EconomicConsistency*Test`, `DockerStackSmokeTest` — это не «упали», а «не запускались».
- Номер Flyway-миграции в документах не фиксировать: источник правды — каталог
  `backend/src/main/resources/db/migration`.

### 2026-12-10 — бэкенд, шаги 2–7 (саб-агент; НЕ коммитил)

- **Шаг 1 НЕ выполнялся** (ADR/mock `src/api/mockServer.ts`/контракт-тест) — владелец
  переделывает фронт параллельно; файлы под `src/`, `provisions/`, `e2e/`, `scripts/`,
  `package*.json` не тронуты. Шаги 8–9 тоже вне зоны этого прогона. Текст контракта
  шагов 2–7 добавлен в `ARCHITECTURE.md` и `backend/README.md`, но это **не** зачёт
  шага 1.
- **Шаг 3: миграция не нужна.** Каталог миграций: последняя `V55__recipe_media.sql`;
  `version` для `trip_meals` — V34, `trip_checklist_bought` — V35,
  `trip_checklist_actual_qty` — V37. body-hash в `idempotency_keys` НЕ добавлялся
  (нужно решение владельца). Новая Flyway-миграция не создавалась, stale-файлов нет.
- Реализация: `version` в `CompositionResponse` (из `TripMeal.version`) и в DTO
  чеклиста/факта (версия агрегата `Trip`, инкрементится при замене набора);
  `IfMatchVersion.require/verify` + `VersionConflictException` → 412 `VERSION_CONFLICT`
  в `WebExceptionsHandler`; PUT теперь требует `If-Match` (400 без/с невалидным);
  `PATCH /trips/{t}/meals/{m}/composition` с `{version, ops}` (add/update/delete
  по `ingredientId`/`fromIngredientId`, trip-scoped резолв, запрет самозамены,
  дубли → 400, 412/404, одна транзакция, ответ — свежий GET). Старые JSON-поля
  сохранены; JacksonConfig по-прежнему сериализует Long как строку (`"version":"1"`) —
  клиенту использовать `Number(...)`/`asLong()`.
- **Обратная совместимость исправлена при ревью:** приёмка задачи требует, чтобы
  «полный PUT и старый клиент работали». Поэтому `IfMatchVersion.optional()`: без
  заголовка PUT работает как раньше (проверки версии нет), невалидный заголовок → 400,
  устаревший → 412. Тест OR-02 обновлён: старый PUT → 200 и версия выросла. Документация
  ADR/backend README приведена к тому же контракту.
- **Шаг 7 — клиентское правило:** «клиент генерирует новый Idempotency-Key, когда
  тело изменилось после merge» — НЕ проверяется сервером (нет body-hash в ключе).
  Это остаётся работой frontend (шаги 8–9). Characterization-тесты стартовали
  зелёными (прод-поведение уже корректно), прод-код идемпотентности не менялся.

Прогоны (Windows, `cmd.exe /c mvn ...`, env из `..\.env`, `-DforkCount=0`, Docker 29.9.1
доступен, Testcontainers postgres:15-alpine, Flyway v55):

```
IdempotencyFilterTest                             5/5   BUILD SUCCESS
OfflineReplayBackendIntegrationTest               8/8   BUILD SUCCESS
ChecklistBoughtIntegrationTest                   12/12  BUILD SUCCESS
ChecklistActualQtyIntegrationTest                11/11  BUILD SUCCESS
OptimisticLockIntegrationTest                      2/2   BUILD SUCCESS
EconomicConsistencyCompositionTest                2/2    BUILD SUCCESS
IdempotencyIntegrationTest                        9/9    BUILD SUCCESS

# после правки обратной совместимости (финальный прогон)
OfflineReplayBackendIntegrationTest + ChecklistBoughtIntegrationTest +
ChecklistActualQtyIntegrationTest + IdempotencyFilterTest
                                                  36/36  BUILD SUCCESS
```

Команда (один класс/группа за прогон):
`cmd.exe /c "mvn -B -o test -DforkCount=0 -Dtest=<Class> -DfailIfNoSpecifiedTests=false"`
с `$env:MAVEN_OPTS = '-Xmx400m -XX:MaxMetaspaceSize=256m -XX:+UseSerialGC -XX:ReservedCodeCacheSize=64m -XX:+EnableDynamicAgentLoading -Xshare:off -Dfile.encoding=UTF-8'`
и переменными из `..\.env`.

- Изменённые тесты соседей: в `Checklist*IntegrationTest`, `OptimisticLockIntegrationTest`,
  `EconomicConsistencyTestBase` добавлен `If-Match` в существующие PUT (иначе 400 по
  новому контракту) — поведения самих тестов не ослаблены.
- **Не запускались:** полный бэкенд-сьют, `SnapshotIsolationIntegrationTest`,
  `FlywayUpgradeIntegrationTest` (миграций нет), `UserPricesIntegrationTest`,
  EconomicConsistency* кроме Composition, `DockerStackSmokeTest`, все npm/frontend/e2e
  (вне зоны). Это «не запускалось», не «упало».
- [BOARD] Карточка бэкенда: In Progress → Review (ревью другим потоком). Ревьюеры:
  проверить решение про обязательный `If-Match` и клиентское правило Idempotency-Key
  перед закрытием.
