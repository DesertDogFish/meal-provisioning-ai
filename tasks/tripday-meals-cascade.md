# Задача: TripDay.meals — можно ли убрать CascadeType.ALL

Status: IN_PROGRESS
Created: 2026-12-13
Closed:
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
- [ ] 1. Проверить, есть ли код, который полагается на cascade при работе с `day.getMeals()`
      (persist/merge/remove без явного `tripMealRepository`).
- [ ] 2. Прогнать `Trip*` и `SnapshotIsolationIntegrationTest` с этой правкой и без неё.
- [ ] 3. Решить: применить (с тестом на отсутствие дубля) или откатить и закрыть.
- [ ] 4. Числа до/после в файл.

## Приёмка
- Есть прогон с числами для обоих вариантов.
- Либо правка с тестом, либо откат с объяснением.

## Заметки
- Карточка: kXXXX
- Правка на время исследования откачена из дерева; дифф сохранён ниже.
- Связано: k2312, k2377.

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
