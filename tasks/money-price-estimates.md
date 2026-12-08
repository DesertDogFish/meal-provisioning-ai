# Задача: примерная цена закупки и средняя цена продукта

Status: READY
Created: 2026-12-07
Closed:
Источник: ответ владельца 07.12.2026 на вопрос про «план vs факт».

## Решение владельца (дословно по смыслу)
- Отдельное «расхождение» план/факт на экранах **не нужно** — это не проблема.
- Если суммы чеков ещё не введены, показывать **примерно**: `≈ 1 200 ₽`.
- Перспектива: **хранить среднюю цену по продукту**, введённую пользователем, чтобы
  постепенно корректировать базовую цену товара. Пока базовая цена не очень актуальна.

## Что сделать

- [ ] 1. **Признак приблизительности в деньгах.** В вью-модели суммы иметь флаг `approx`:
      true, когда ни одна цена не введена чеками и сумма собрана из базовых/средних цен.
      UI показывает `≈`. Источник правды — одна функция расчёта, не каждый экран.
- [ ] 2. **Показывать `≈` на экранах**: ② Состав (итог), ④ Чеки (итог), ⑤ Итог (закупка,
      на человека), печать. Как только введена хотя бы одна цена чека или общая сумма —
      `≈` снимается и цифра становится точной.
- [ ] 3. **Подпись-пояснение** рядом с приблизительной суммой: «цены пока примерные —
      введите суммы чеков, и цифра станет точной». Не модалка, одна строка текста.
- [ ] 4. **Средняя цена по продукту** (следующий шаг, отдельная миграция):
      хранить фактически введённые цены по продукту, считать среднее (медиана устойчивее),
      использовать как `basePrice`, когда актуальной каталожной цены нет.
      Правила: не перезаписывать цену из каталога, среднее — только для отсутствующих.
- [ ] 5. **Тесты**: сумма без чеков → `approx=true`; после ввода одной цены → `approx=false`;
      средние цены не влияют на уже введённые фактические.

## Ограничения
- Не вводить отдельное понятие «расхождение» в UI, если владелец не попросит снова.
- Не менять математику существующих итогов без теста на равенство с прежним поведением.

## Результаты (заполнить при закрытии)
## [BOARD] Отчёт (k706)

Поток: `dev-backend` (саб-агент, без доступа к канбану). Дата: 08.12.2026.
Объём: backend-часть — оценка закупки по средней цене, только аддитивные поля API.
Фронт-UI, `provisions/**` и канбан не трогал; коммитов нет.

### Что сделано
1. **Средняя цена продукта** считается на лету из истории `ingredient_prices`: последние
   **3** среза по `effective_from DESC`, среднее с округлением до 2 знаков. Хранить отдельно
   не стал — отдельная миграция под «среднюю по продукту» в задаче помечена как следующий шаг;
   вычисление по существующим ценам не требует схемы и не расходится с источником правды.
2. **Правило применения:** средняя используется ТОЛЬКО для позиции, у которой нет каталоговой
   цены и нет введённого факта (price override). Введённая цена всегда точнее средней и
   оценку отменяет.
3. **API (аддитивно, существующие поля не менялись):**
   - `ShoppingItemResponse`: `avgUnitPrice` (BigDecimal, null — истории нет) и
     `estimated` (стоимость позиции посчитана по средней);
   - `ShoppingListResponse`: `estimated` (сумма приблизительная, UI рисует «≈»; семантика
     совпадает с прежним `hasMissingPrices`) и `estimatedTotal` (плановая сумма + оценки,
     целые рубли);
   - `DayShoppingResponse`: то же на уровне дня.
   Для обратной совместимости у трёх DTO оставлены компактные конструкторы прежней формы —
   старые вызовы (тесты/внутренние сборщики) компилируются без правок.
4. **Совместимость внутренних helper'ов:** у `ShoppingListAssembler` сохранены прежние
   сигнатуры `assembleOverall/assembleByDays/assembleShoppingList/assembleDay` (делегируют
   без карты средних), поэтому существующие тесты не переписывались.
5. `totalPlannedCost`/`plannedCost`/`actualCost` остались точными: оценка живёт в отдельных
   полях и не подменяет математику существующих итогов (ограничение задачи).

### Тесты
| Класс | Что держит | Результат |
|---|---|---|
| `ShoppingEstimateAssemblerTest` (новый, unit) | смешанный список: каталоговая цена точная, без цены — оценка 3×50=150, без истории — оценки нет; `estimatedTotal=350` при плановой 200; все с ценой → `estimated=false`, `estimatedTotal=200`; пустая история → 0 и `estimated=true`; override 70 главнее средней 50 (факт 210, оценок нет); DTO-контракт дня | **5/5** |
| `ShoppingEstimateIntegrationTest` (новый, MockMvc + Testcontainers) | реальный поход с блюдом, цены trip-scoped копий удалены: пустая история → `estimated=true`, `estimatedTotal=0`, `avgUnitPrice=null`; три будущих среза 100/200/300 → средняя 200, `estimatedTotal>0`, `plannedCost=null`; один продукт с ценой на дату похода → он точный, остальные оценены, `estimatedTotal > totalPlannedCost`; `by-days` тоже отдаёт `estimated/estimatedTotal` | **4/4** |

### Проверки
| Команда | Результат |
|---|---|
| `mvn -B -o test -DforkCount=0` (полный backend, Testcontainers) | **584 run, 0 failures, 0 errors, 1 skipped**, BUILD SUCCESS (+9 тестов к 575) |
| `npm run typecheck` | **EXIT=0** |
| `npm test` | **192 файла / 1593 теста passed** |
| `npm run lint` | **EXIT=0**, 0 errors, 489 warnings (ratchet не превышен) |

### Что не проверено / осталось
- UI (`≈` и подпись) — вне этого потока: фронт отдаёт только данные, поля аддитивные и
  старый фронт их просто игнорирует.
- `TripSummaryResponse`/`PersonSummaryResponse` (экраны «⑤ Итог», на человека) не расширял:
  в задаче речь про API закупки; если нужно `≈` и там — отдельным маленьким срезом.
- Средняя не хранится в БД и не включает введённые чеки (override): чеки — это точная цена,
  их учёт в «средней по продукту» — часть следующего шага из пункта 4 задачи.
- Не проверял на прод-объёме цен (в тестах — синтетическая история); запрос средней идёт
  тем же пакетным `findByIngredientIdInOrderByEffectiveFromDesc`, что и раньше.

### Изменённые файлы
- `backend/src/main/java/com/provision/dto/summary/ShoppingItemResponse.java`
- `backend/src/main/java/com/provision/dto/summary/ShoppingListResponse.java`
- `backend/src/main/java/com/provision/dto/summary/DayShoppingResponse.java`
- `backend/src/main/java/com/provision/service/ShoppingListAssembler.java`
- `backend/src/main/java/com/provision/service/ShoppingListCalculator.java`
- `backend/src/test/java/com/provision/service/ShoppingEstimateAssemblerTest.java` (новый)
- `backend/src/test/java/com/provision/integration/ShoppingEstimateIntegrationTest.java` (новый)
- `backend/README.md`, `ARCHITECTURE.md` (описание полей)
- `tasks/money-price-estimates.md` (этот отчёт)

## [BOARD] Отчёт (k862) — 08.12.2026

### Сделано
- `src/api/mockTripsPart2.ts`: `GET /trips/:id/summary/shopping` теперь отдаёт
  `estimated`, `estimatedTotal` и у позиций `avgUnitPrice`/`estimated` — семантика
  backend k706:
  - средняя берётся по **3 последним** ценам (`effectiveFrom` desc), округление 2 знака;
  - только для позиций **без плановой цены и без override**; override делает позицию
    точной;
  - `estimated = true`, если есть хотя бы одна такая непосчитанная позиция;
  - `estimatedTotal = round(totalPlannedCost + Σ(totalAmount × avgUnitPrice))`,
    точные `plannedCost`/`actualCost` не меняются.
- `mockTripsPart2Types.ts`: поля добавлены в `ShoppingRowResponse`/`ShoppingSummaryResponse`.
- UI k706 не менялся: в mock теперь видно «≈» и подпись «примерно, часть цен не введена».

### Числа (mock trip1)
- План: **2 343 ₽**; Соль — без плановой цены, средняя **30 ₽/кг**, оценка **1.35 ₽**;
  `estimatedTotal = 2 344 ₽`, `estimated=true`.
- После PUT override Соль=25: `estimated=false`, `estimatedTotal = totalPlannedCost`.

### Тесты
- `src/api/shoppingEstimate.test.ts` (3): форма ответа; «есть непосчитанная цена →
  estimated=true, estimatedTotal>плана, avgUnitPrice=30»; «override → estimated=false».
- `e2e/estimate.spec.ts` (1): в mock на странице похода виден `.hint` и «≈ 2 344 ₽».

### Проверки
| Проверка | Результат |
|---|---|
| lint | **0 errors, 489 warnings** |
| typecheck | **чисто** |
| test | **195 файлов / 1608 тестов** (+3) |
| build | **успешно** |
| e2e estimate | **1 passed** |

### Файлы
`src/api/mockTripsPart2.ts`, `src/api/mockTripsPart2Types.ts`,
`src/api/shoppingEstimate.test.ts`, `e2e/estimate.spec.ts`.
