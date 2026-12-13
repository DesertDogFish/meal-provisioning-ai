# Задача: TripDay.meals — можно ли убрать CascadeType.ALL

Status: DONE
Created: 2026-12-13
Closed: 2026-12-13
Источник: остановленная сессия «Оркестратор проекта» оставила незакоммиченную правку `TripDay.java` с комментарием «k2312».

## Находка
В рабочем дереве была правка: у `@OneToMany(mappedBy = "tripDay", ...)` коллекции `meals`
убран `cascade = CascadeType.ALL`, остался `orphanRemoval = true`. Автор утверждал, что cascade
тоже участвует в двойном INSERT при `tripDayRepository.save(day)`.

## Контекст
Основной фикс k2312 уже принят и закоммичен (62552f5): в `TripService.addMealsBatch` убран
`tripDayRepository.save(day)` перед `saveAndFlush`. Проверено: 4/4 ключевых, 74 теста, 3 падения
только CSV (k2377). Эта правка `TripDay` НЕ входила в тот коммит и не проверялась.

## Что сделать
- [x] 1. Проверить, есть ли код, который полагается на cascade при работе с `day.getMeals()`
      (persist/merge/remove без явного `tripMealRepository`).
- [x] 2. Прогнать `Trip*` и `SnapshotIsolationIntegrationTest` с этой правкой и без неё.
- [x] 3. Решить: применить (с тестом на отсутствие дубля) или откатить и закрыть.
- [x] 4. Числа до/после в файл.

## Приёмка
- Есть прогон с числами для обоих вариантов.
- Либо правка с тестом, либо откат с объяснением.

## Заметки
- Карточка: k2384
- Правка на время исследования откачена из дерева; дифф сохранён ниже.
- Связано: k2312, k2377.

## План (coder-8, 13.12.2026, worktree wt-coder-8)

### 1. Кто мутирует meals через коллекцию дня

`grep -rn '\\.getMeals()\\.\\(add\\|remove\\|clear\\)'` по `backend/src`:

| место | операция | явное сохранение/удаление | что держит изменение |
|---|---|---|---|
| `TripService.java:366` (`addMealsBatch`) | `day.getMeals().add(meal)` | `tripMealRepository.saveAndFlush(meal)` на каждое блюдо (строки 389-391) | INSERT делает явный saveAndFlush; `add` нужен только чтобы orphanRemoval не удалил блюдо |
| `TripService.java:457` (`deleteMeal`) | `day.getMeals().remove(meal)` | нет `tripMealRepository.delete` | `orphanRemoval = true` (работает независимо от cascade) + FK `trip_meals.trip_day_id REFERENCES trip_days(id) ON DELETE CASCADE` (V1) |
| `TripService.java:266` (`updateDay`) | `tripDayRepository.save(day)` без изменения коллекции | merge дня | с cascade=ALL merge каскадит MERGE в meals (JPA: каскад идёт и от managed-сущности); состав не меняется, но путь «merge → коллекция» открыт |
| `TripService.java:141` (`updateTrip`) | `trip.getDays().removeIf(...)` (удаление дней) | `tripRepository.save(trip)` | удаление дня: meals удаляет FK ON DELETE CASCADE (V1); cascade с meals не участвует |
| `TripServiceBatchTest.java:228` | `day.getMeals().add(existingMeal(10))` | моки | юнит-тест без JPA, cascade не участвует |

Вывод по коду: ни одно место не полагается на cascade для persist/remove; единственный
«поставщик» INSERT в пачке — явный `saveAndFlush`, а удаление держит orphanRemoval + FK.
Осталось проверить это прогоном (ниже).

### 2. Прогоны

Группы (per-class, полный `mvn test` не гоняется): `Trip*`, `SnapshotIsolationIntegrationTest`,
`TripServiceBatch*` (+ `Economic*` по указанию оркестратора).
Окно: Docker есть (`provision-postgres` на 5432), env из `.env`, Maven через `cmd.exe`.

## Дифф остановленной сессии
```diff
diff --git a/backend/src/main/java/com/provision/entity/TripDay.java b/backend/src/main/java/com/provision/entity/TripDay.java
index 2bba427f..410fbad7 100644
--- a/backend/src/main/java/com/provision/entity/TripDay.java
+++ b/backend/src/main/java/com/provision/entity/TripDay.java
@@ -34,7 +34,9 @@ public class TripDay {
     @Column(name = "people_override")
     private Integer peopleOverride;
 
-    @OneToMany(mappedBy = "tripDay", cascade = CascadeType.ALL, orphanRemoval = true)
+    // k2312: без cascade - приём вставляется ОДИН раз явным saveAndFlush в TripService.addMeal.
+    // С CascadeType.ALL tripDayRepository.save(day) вставлял его же второй раз (trip_meals 8/4).
+    @OneToMany(mappedBy = "tripDay", orphanRemoval = true)
     @OrderBy("sortOrder ASC")
     @Builder.Default
     private Set<TripMeal> meals = new LinkedHashSet<>();
```

## Результаты

### Прогон 1: БЕЗ правки (cascade=ALL, как в дереве до задачи), 13.12.2026

Команда (из `backend/`, env из `.env`, Maven через `cmd.exe`):
`mvn -B -o test -DforkCount=0 -Dtest=Trip*,SnapshotIsolationIntegrationTest -DfailIfNoSpecifiedTests=false`

**15 классов, 67 тестов, 0 failures, 0 errors, BUILD SUCCESS** (лог: `tmp/coder8-baseline-with-cascade.log`).
Классы: SnapshotIsolationIntegrationTest, TripAmountOverrideIntegrationTest, TripIngredientEditsIntegrationTest,
TripManualItemsIntegrationTest, TripMenuApprovalIntegrationTest, TripsListQueryCountTest, TripMenuApprovalResetTest,
TripMenuApprovalTest, TripPriceOverrideExcludedTest, TripPriceServiceTest, TripProgressServiceTest,
TripScopedIdResolverTest, TripServiceBatchIntegrationTest, TripServiceBatchTest, TripShoppingApprovalTest.

### Прогон 2: С правкой (cascade убран, orphanRemoval оставлен)

Та же команда, **15 классов, 67 тестов, 0 failures, 0 errors, BUILD SUCCESS** (лог: `tmp/coder8-after-no-cascade.log`).
Разницы в числах нет; падений нет ни в одном классе.

### Прогон 3: С правкой, остальные группы (Economic / Shopping / batch integration)

`mvn -B -o test -DforkCount=0 -Dtest=TripServiceBatchIntegrationTest,ShoppingApprovalReset*IntegrationTest,Economic*Test -DfailIfNoSpecifiedTests=false`
→ **27 тестов, 0 failures, 0 errors, BUILD SUCCESS** (лог: `tmp/coder8-after-extra.log`):
Economic* 10, ShoppingApprovalReset* 15 (в них deleteMeal — путь `day.getMeals().remove`), TripServiceBatchIntegrationTest 2.

### Эксперимент: cascade — необходимое условие дубля k2312

Четыре комбинации на `SnapshotIsolationIntegrationTest` (он и есть прямой тест «нет дубля»:
считает копии рецептов и строки trip_meals):

| `TripService.addMealsBatch` | `TripDay.meals` | Snapshot |
|---|---|---|
| `tripDayRepository.save(day)` есть | `cascade = ALL` | **RED: 2 failures + 1 error** (`expected 1 but was 2`, `IncorrectResultSize: expected 1, actual 2`) |
| `save(day)` есть | cascade убран | **GREEN 3/3** |
| `save(day)` убран (k2312) | `cascade = ALL` | GREEN 3/3 (коммит 62552f5) |
| `save(day)` убран | cascade убран (эта задача) | GREEN 3/3 |

Вывод: сам по себе cascade без `save(day)` не вредит, но он — необходимое условие дубля:
даже если `save(day)` когда-нибудь вернут, без cascade дубля нет. Отдельный новый тест
не добавлялся: прямой тест на дубль уже есть (`SnapshotIsolationIntegrationTest`,
проверен RED на старом коде) и он сильнее, чем счётчик строк в `TripServiceBatchIntegrationTest`
(такой счётчик в этом сценарии дубль НЕ ловил — проверено пробой).

## Решение

**Правка применяется** (cascade убран, `orphanRemoval` оставлен). Причины:
1. Ни один продовый путь не полагается на cascade (таблица выше): INSERT — явный `saveAndFlush`,
   удаление — `orphanRemoval` + FK `ON DELETE CASCADE`.
2. Все прогоны зелёные с и без правки (67/67, плюс 27 в соседних группах).
3. Cascade — необходимое условие дубля k2312: с `save(day)` и cascade Snapshot красный,
   с `save(day)` без cascade — зелёный. Снятие cascade убирает этот класс дефекта насовсем.

## Не проверено
- Полный `mvn test` не гонялся (указание оркестратора: per-class).
- Фронтенд и `main` checkout не трогались.
- Долгий прогон под нагрузкой/конкурентность на batch не проверялся (вне среза карточки).
