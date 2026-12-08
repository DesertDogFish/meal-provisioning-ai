# k1181 — Веб: чеки с нуля по trip-web.html

Status: IN PROGRESS (структура собрана, дифф чеки — данные)

## Удалено
- `PriceOverridesTab`, `ChecksTable`, `ChecksMobile` (+их тесты) — старая реализация чеков.
- Старые стили/разметка чеков на странице; страница больше не использует эти компоненты.
- `ChecksModel` оставлен как общая view-модель (`buildCheckRows/groupCheckRows/enteredFactsTotal`).

## Собрано из шаблона (`renderChecks`, строки 746–774)
- `.toolbar` + `.search-wrap/.search` «Найти позицию чека…»;
- `.section-label` «Чеки»; `.panel`:
  - `.panel-head > .panel-sub` «вписано N из M позиций»;
  - `.hint#checks-lock` — «Суммы можно вписать после закупки…»;
  - `.grp` + `.grp-cnt` по категориям;
  - строки `.prow.prow--plain`: имя + meta «кол-во · куплено/не куплено» + `.num` (input + ₽);
  - `.checks-grand` «Общая сумма чека» + input;
  - `.totalbar` + `.checks-sum` «Итого по чекам»;
  - `.empty` «Нет позиций».
- Новый компонент `TripChecksWeb.tsx`; страница рендерит его на `stage === 'checks'`.

## Данные/API
`buildCheckRows(view)` → строки; `groupCheckRows` → категории; `enteredFactsTotal` → итог;
покупка — по `boughtSet` + `checklistRowKey`; ввод суммы → `onCommitActualTotal(row, value)`
(существующий PUT price-overrides). Общая сумма чека — локальное поле (в API нет отдельного
«grand total»; ограничение зафиксировано).

## Placeholder (по шаблонам)
- Походы web: **«Найти поход по названию…»** (trips-web `input#q`), mobile: **«Найти поход…»** (m-trips).
- Состав: «Найти продукт…»; Магазин: «Найти продукт…»; Чеки: «Найти позицию чека…» — совпадают.
- Блюда: **«Найти блюдо по названию…»** (recipes-web) — исправлено с «Поиск по названию или ингредиенту».
- Продукты: «Название или штрихкод» (products-web) — уже совпадало.
- Модалка «Добавить блюдо»: «Найти блюдо в каталоге…» — совпадает.

## Дифф-гейт
В `full-diff.mjs`:
- добавлены атрибуты **placeholder/type/aria-label** в collect и сравнение
  (type — только для input/select/textarea, чтобы не ловить `type=button` у кнопок);
- добавлен экран **`trip-checks`** (`trip-web.html`, `?stage=checks`) с переключением стадии
  в моке (иначе мок открывался на «Меню»).
Результат: trips web — **12** (только демо-данные), trip-checks — 181, из них **174 — строки
данных** (в моке 44 элемента, в приложении 180: другой поход/другой набор продуктов).
Структурные остатки: active-состояние пункта «Походы» в сайдбаре мока (на trip-web он не
активен), ширина «Поделиться итогом» 152 vs 154, цвет линии строк (rgba 14% vs line), а также
локальная «Общая сумма». Остальное — данные.

## Гейты
typecheck чисто · lint **0 errors / 478 warnings** · test **194 файла / 1538 тестов** · build **2.20 s**.
