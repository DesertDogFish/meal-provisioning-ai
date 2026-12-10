# Задача: shoppingApproved не снимается при изменении меню/состава/закупки (k1681)

Status: IN_PROGRESS (готово к ревью, не коммичено)
Created: 2026-12-10
Источник: оркестратор/владелец 10.12.2026 — «правишь число людей по дню или исключаешь
позицию → `menuApproved` становится false, а `shoppingApproved` остаётся true. Экран
продолжает говорить „закупка утверждена“, хотя состав другой».

## Что сделано

Снятие `trips.shopping_approved_at` — на всех точках, влияющих на закупку.
Поведение симметрично `menuApprovedAt`; отметки «куплено» и введённые чеки не теряются.

| Точка | Что сделано |
|---|---|
| правка дня (`updateDay`, `peopleOverride`) | `TripService.updateDay` снимает и меню, и закупку |
| добавление/правка/удаление блюда | `TripService.addMeal/updateMeal/deleteMeal` — оба флага |
| состав блюда (`MealCompositionService`) | PUT и PATCH — оба флага в одном сохранении |
| ручные позиции (`TripManualItemService`) | create и delete — оба флага |
| правка количества (`TripAmountOverrideService`) | PUT/DELETE снимают **только закупку**; повтор того же числа — нет |
| исключение/возврат позиции (`TripShoppingExclusionService`) | replaceAll (если набор изменился), add, remove — снимают **только закупку** |
| правка похода (`updateTrip`) | смена дат или `defaultPeople` снимает оба флага; переименование/заметки — нет |
| mock-паритет | `mockTripsPart1`/`mockComposition`/`mockTripsPart3` (исключения, amount-overrides) снимают `shoppingApproved` там же |

### Решения

1. **Идемпотентные повторы не сбрасывают** утверждение: PUT того же набора исключений
   или того же количества (ретрай синка) — не изменение; сравнение наборов/чисел.
   Это важно для офлайн-очереди (k1681-сосед): досылка не должна «снимать галочку».
2. **Меню-правки снимают оба флага**: закупка собирается из меню, поэтому смена
   состава/дней делает неверными и утверждение меню, и утверждение закупки.
3. **`updateTrip` — только при смене дат/числа людей**, не при переименовании.
4. **Отметки «куплено» сохраняются при смене «нужно»**: ключ отметки содержит
   количество (`id@штамп`), после правки дня/меню штамп менялся и галочки «слетали»
   (визуально терялись). В `useTripDetail` добавлена перепривязка по `ingredientId`
   к актуальным ключам чеклиста + досылка набора (`tripStaging.setBought`), это
   решение владельца «чеки сохраняются, пересчитывается только нехватка».
   Серверные чеки (`price-overrides`) не трогаются вообще.

## Тесты

`ShoppingApprovalResetIntegrationTest` (MockMvc + Testcontainers, **10/10**):
правка дня, добавление/правка/удаление блюда, PATCH состава, ручные позиции
(create+delete), amount-override (PUT и повтор/ DELETE), исключения
(добавление, идемпотентный повтор, возврат), `updateTrip` (переименование не
снимает, `defaultPeople` снимает), сохранность «куплено» и чеков при сбросе.

`src/api/mockShoppingApprovalReset.test.ts` (frontend mock, **3/3**): те же точки
на моке + идемпотентность.

Регресс: `TripShoppingApprovalTest` 5/5, `TripMenuApprovalTest` 2/2,
`TripMenuApprovalResetTest` 1/1, `TripMenuApprovalIntegrationTest` 3/3 — **11/11**.

## Проверки (числа)

| Проверка | Результат |
|---|---|
| backend `ShoppingApprovalResetIntegrationTest` | **10/10** |
| backend регресс approval | **11/11** |
| `npm run typecheck` | чисто |
| `npm run build` | `✓ built in 1.77s` |
| full `vitest` | **199 файлов / 1507 тестов passed** (+3) |
| eslint (изменённые) | 0 errors, прежние warnings |
| `preflight` | «пре-флайт: чисто» |
| гейты ×2 | `m-trip-sostav` 0/0/0, 0/0/0; `m-trip-shop` 0/0/0, 0/0/0; `m-trip-checks` 0/0/0, 0/0/0; `m-trip-menu` **5 пропусков / 0 / 0** оба раза (роли `manual-*` — данные полигона без ручных позиций, зона оркестратора) |
| интерактив | `tmp/shopping-approval-reset.mjs` — **9/9 PASS** |
| полигон 37 | после прогонов `--reset` → **«эталон: ДА»** (`stage=shopping`, 4 позиции, 0 фактов, 266.12) |

### Интерактив (390 + 1440, полигон 37)

- предусловие: закупка отмечена (4 из 4 через UI) и утверждена → кнопки
  «Подтвердить закупку» нет;
- правка меню на 1440 через UI (шаг «Больше людей в дне» — тот же обработчик,
  что и правка дня): `shoppingApproved=false`, `menuApproved=false`;
- 390 после правки: «куплено» осталось **4 из 4** (перепривязка отметок), JS-ошибок 0.

## Не подтверждено / ограничения

1. **RED не снят**: откат сервисов для красного прогона ломает компиляцию из-за
   незакоммиченных контрактов k1679 (`TripResponse.checksGrandTotal`), поэтому
   RED-снимок не приложен; поведение подтверждено живым сценарием + интеграционными
   тестами после правки.
2. **UI утверждения закупки в приложении не смонтирован**: `StageNextCta`
   (кнопка «Подтвердить закупку»/чип) существует только в тестах, в `TripDetailBody`
   не рендерится, поэтому интерактив проверяет данные/API и отсутствие устаревшей
   надписи, а не появление кнопки. Это отдельный дефект UI (зафиксировать карточкой).
3. Гейты дали пару транзиентных ложных чтений (пустой вывод `m-trip-sostav`,
   `m-trip-shop` 12 пропусков, `m-trip-menu` 21 пропуск) на холодной загрузке/при
   параллельном использовании полигона; чистые повторные прогоны — как в таблице.
4. Полный `mvn test` не гонял (точечные классы); Docker жив.

## Файлы

Backend:
`TripService.java`, `MealCompositionService.java`, `TripManualItemService.java`,
`TripShoppingExclusionService.java`, `TripAmountOverrideService.java`;
тест `ShoppingApprovalResetIntegrationTest.java` (новый).

Frontend:
`src/api/mockTripsPart1.ts`, `mockTripsPart3.ts`, `mockComposition.ts`,
`src/pages/useTripDetail.tsx` (перепривязка отметок «куплено»);
тест `src/api/mockShoppingApprovalReset.test.ts` (новый).

Инфраструктура проверки: `tmp/shopping-approval-reset.mjs`.
