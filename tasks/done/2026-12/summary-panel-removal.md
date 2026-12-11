# k1677: удалить KPI-панель TripSummaryPanel и скрытую полосу .trip-strip

Status: DONE (11.12.2026) — KPI-панель и скрытая полоса удалены в dcaf4598; проверено coder-kpi (14/14 тестов, 0 правил CSS) и оркестратором (11/11 тестов, гейты m-trips и m-trip-sostav 0/0/0)
Created: 2026-12-10
Closed:
Источник: решение владельца «удалить»; карточка k1677.
Связанные: `tasks/money-price-estimates.md` (k1644 — деньги в панели и «Итоге»),
`tasks/parity/m-sheet-pick-product.md`, `ARCHITECTURE.md` (состав презентации страницы).

## Почему удаляем

`TripSummaryPanel` рендерился только в мобильной ветке `TripDetailBody`, а его полоса
`.trip-strip` была скрыта CSS (`display:none`, решение владельца 04.12.2026) — до панели
нельзя было добраться. Числа «Закупка» / «На человека» уже есть в этапе ⑤ «Итог»
(`TripItogWeb`, мобильный `ItogSummary`) и в печати (`printModel`), поэтому панель —
недостижимый дубль. Desktop-плитки внутри неё (`hidden md:block`) на 1440 не монтировались.

## Что сделано

- [x] 1. Удалён `src/components/TripSummaryPanel.tsx` (275 строк) и его рендер в
      `src/pages/trip/TripDetailBody.tsx`; лишних пропсов не осталось (`shareTripSummary`
      по-прежнему нужен мобильному «Итогу» и кнопке «Поделиться итогом»).
- [x] 2. Удалены стили `.trip-strip*`, `.mini-steps`, `.mini-step` (`trip-mobile-a.css`);
      убраны `.trip-strip` из `trip-mobile-menu.css`, `trip-mobile-shell-base.css`,
      `mobile-shell.css`, `mobile-sticky.css`; полоса убрана из `STICKY_SELECTOR`
      в `Layout.tsx`; комментарии в `atmosphere.css`/`checklist-mobile.css`/`drawer.css`/
      `components-a.css` обновлены.
- [x] 3. «Итог» и печать не тронуты. Числа проверены на реальном бэкенде (ниже).
- [x] 4. Тесты: удалены describe-блоки `TripSummaryPanel` из
      `TripDetailComponents.test.tsx` / `TripDetailComponentsTabs.test.tsx`; добавлен
      `src/pages/TripDetailPage.summaryRemoved.test.tsx` («на 390 и 1440 нет
      `trip-strip`/панели, но в «Итоге» есть „Закупка“ и „На человека“»).
- [x] 5. Гейты ×2, typecheck, полный vitest, build, интерактив.
- [ ] 6. Ревью (не коммитить: коммит не разрешён).

## Файлы

- `src/components/TripSummaryPanel.tsx` — удалён.
- `src/pages/trip/TripDetailBody.tsx` — убран рендер панели (и её импорт).
- `src/components/Layout.tsx` — `.trip-strip` убран из `STICKY_SELECTOR`.
- `src/styles/trip-mobile-a.css`, `trip-mobile-menu.css`, `trip-mobile-shell-base.css`,
  `mobile-shell.css`, `mobile-sticky.css` — правила полосы удалены.
- `src/styles/atmosphere.css`, `checklist-mobile.css`, `drawer.css`, `components-a.css` —
  комментарии без ссылок на удалённое.
- `src/types/tripDetail.ts`, `src/pages/TripDetailPage.tsx`, `src/components/StageTabBar.tsx`,
  `ARCHITECTURE.md` — из описаний убран `TripSummaryPanel`/`.trip-strip`.
- `src/components/TripDetailComponents.test.tsx`, `TripDetailComponentsTabs.test.tsx` —
  блоки панели удалены; `src/pages/TripDetailPage.headerGlass.test.tsx` — проверка
  «`trip-strip` нет» вместо устаревшего `trip-summary`.
- `src/pages/TripDetailPage.summaryRemoved.test.tsx` — новый тест (2 кейса).

## Проверено (числа)

- `npm run typecheck` — чисто; `npm run build` — успешно (`✓ built in 1.68s`).
- `npx eslint` по изменённым файлам — **0 errors**, только прежние warnings.
- `npx vitest run` (полный сьют): **193 файла, 1469/1469 passed**.
- Гейты `scripts/parity/full-diff.mjs`, по 2 прогона:

| Экран | Прогон 1 | Прогон 2 |
|---|---|---|
| `m-trip-itog` | 0/0/0 | 0/0/0 |
| `m-trip-menu` | **пропусков 5** / 0 / 0 | **пропусков 5** / 0 / 0 |
| `trip-itog` | 22 расхождения | 26 расхождений |
| `m-trips` | 0/0/0 | 0/0/0 |
| `trip-checks` | 0 / **1** / 0 | 0 / **1** / 0 |

Причины красных чисел (обе — НЕ из этой карточки):

1. `m-trip-menu`: отсутствуют `manual-block/manual-h/manual-row/manual-name/row-amt`.
   Роли зависят от данных: гейт берёт первый поход списка, а им стал полигон
   **37 «AGENT TEST»**, у которого нет ручных позиций (мок же статичен — блок в нём есть).
   Проверено чтением: поход 2 — `.manual-block` есть (2 строки), поход 37 — нет.
   Пока гейт не помечает эти роли `optional: true` (или пока первый поход не имеет
   ручных позиций), он будет красным на любом прогоне. Конфиг гейта я не менял —
   это вне карточки, нужно решение ревью/владельца.
2. `trip-checks`: текст `panel-sub` — макет «из 4 позиций», приложение «из 4 позиции»
   (pluralize из k1644). Уже зафиксировано в `tasks/checks-excluded-positions.md`.
3. `trip-itog` (desktop, legacy-режим) — 22–26 расхождений, тот же набор, что ДО этой
   карточки (сайдбар/`.seg`-кнопки, k1644-числа; полоса удалена только из мобильной ветки,
   на 1440 она и не рендерилась). Флейк 22↔26 — та же гонка замера.

## Интерактив (реальный бэкенд) — 10/10 PASS

Скрипт `tmp/summary-removed.mjs`; походы владельца — только чтение, записи — в полигон 37.

| Проверка | Факт |
|---|---|
| 390, «Итог» | `.trip-strip` и `trip-strip` в DOM нет, summary-sheet нет; есть «Закупка (примерно) ≈ 266 ₽» и «На человека» |
| 390, тап по месту бывшей полосы | страница та же (`/trips/37?stage=ready`), JS-ошибок 0 |
| 390, чек 100 ₽ | «Закупка (факт) 100 ₽», «На человека 25 ₽» (4 человека) |
| 1440, «Итог» | полосы нет; «Закупка»/«На человека» есть |
| 1440, поход 2 (readonly) | «На человека 17 ₽» при чеке 100 ₽ (6 человек); чистое состояние 52 ₽ = `progress.totalCost 313.81 / 6` |
| полигон 37 после прогона | 0 чеков, `progress={stage:"shopping",checklistTotal:4,facts:0,totalCost:266.12}` — эталон |
| скриншоты | `tmp/k1677-390-itog.png`, `tmp/k1677-1440-itog.png`, `tmp/k1677-1440-trip2.png` |

## Не подтверждено

1. `m-trip-menu` красный по данным (см. п.1 выше) — не правил ни данные, ни конфиг гейта.
2. `trip-itog` (desktop) — 22–26 расхождений legacy-экрана, были до карточки; сейчас
   не разбирал (вне k1677).
3. `trip-checks` — 1 текстовое расхождение `panel-sub` из k1644.
4. e2e-сьют не запускался (в этой карточке не требовался); новых e2e-ожиданий по
   удалённой панели в спеках нет (`.trip-strip` упоминания — только в описаниях M-02/M-04
   как исторический контекст, тесты их не проверяют).
5. В походе 2 остался один чек (`ingredientId 629`, 444.44 ₽/ед.) — не мой и не трогал:
   данные владельца только читаю. Из-за него «Итог» показывает «Закупка (факт) 100 ₽».

## Заметки

- [BOARD] Файл задачи: `tasks/summary-panel-removal.md`; статус — в работе → Review.
- Полоса была недостижима с 04.12.2026 (`display:none`), поэтому удаление не меняет
  внешний вид ни на 390, ни на 1440 — только DOM/бандл.
