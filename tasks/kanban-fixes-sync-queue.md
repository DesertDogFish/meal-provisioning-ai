# Задача: шапка мобильных экранов не липнет (системно) + мёртвая ссылка «Открыть поход»

Status: IN_PROGRESS (готово к ревью)
Created: 2026-12-10
Closed:
Источник: свежее ревью `/sync` (две карточки канбана).

## Что и почему меняем

### 1. P1 — sticky-шапка: скролл-контейнер `.app-main` (системно, не 8 копий)

Факты ревью: при `scrollTo(0, 353)` на `/sync` `topbarTop = −353`; `/more` −12 при 12;
`/settings` −501 при 501. То есть `position: sticky; top: 0` у `.topbar` не держит шапку.

Причина: `sticky` считается от ближайшего скролл-порта. У нас скроллер — `.app-main`,
а не документ. Источников у `.app-main` два:

1. `Layout.tsx` — класс Tailwind `overflow-auto` на `<main className="app-main …">`.
2. `web-shell.css:907` — `@media (max-width:1023px) { .app-main { overflow-x: hidden } }`:
   `overflow-x: hidden` при `overflow-y: visible` **вычисляется как `auto`** — это и есть
   скролл-контейнер (та же ловушка записана в `drawer.css:40–43`).

Плюс на страницах похода роль скролл-порта играет `.m-trip` (`web-shell.css:885,908` —
`overflow-x: hidden`).

Лечение: один системный блок в шелле (`src/styles/mobile-scroller.css`, импорт последним
в `index.css`) — на `≤1023px` снимает `overflow` со всей цепочки
`.app-main → .m-trip / .stage-page / .view`, а скроллится документ. После этого удаляются
8 точечных копий (`body:has(...) … { overflow: visible !important }`), потому что они
больше не нужны.

Проверка: `topbarTop = 0` при `scrollTo(0, N)` на `/more`, `/settings`, `/sync`,
`/resolution`, `/trips`, `/products` (+ страница похода с `.m-trip`), гейты 0/0/0.

### 2. P2 — `tripIdOf` выдумывает поход для product/recipe

`src/pages/sync/syncQueueModel.ts:107–116`: при отсутствии `payload.tripId` берётся
`entityId` и режется по `/`. Для `product`/`recipe` `entityId` — id продукта/блюда,
поэтому в строке очереди появляется ссылка «Открыть поход» → `/trips/{productId}`
(доказ ревьюера: `actions=["/trips/zz-review-product-nolink"]`; в макете такого контрола нет).

Лечение: `tripIdOf` возвращает поход только для trip-scoped типов
(`trip/meal/manual/composition/shopping/checklist`) или при реальном `payload.tripId`;
`product`/`recipe` без `payload.tripId` → `null`. Тест: «product без tripId → нет действия trip».

### 3. P3 — плюрализация интервала в help

`src/pages/mobile/sync/SyncHelpSection.tsx:13` печатает «раз в 1 минут». Лечение —
`pluralize(intervalMin, ['минута','минуты','минут'])`.

## Чек-лист

- [x] `tasks/kanban-fixes-sync-queue.md` создан (`Status: IN_PROGRESS (готово к ревью)`)
- [x] системный блок `mobile-scroller.css` + импорт в `index.css`
- [x] точечные копии в `trip-mobile-shop.css`, `resolution-mobile.css`, `m-products.css`,
      `trip-mobile-menu.css` удалены
- [x] `tripIdOf` — только trip-scoped типы / реальный `payload.tripId`
- [x] тест «product без tripId → нет действия trip»
- [x] плюрализация «1 минута / 2 минуты / 5 минут»
- [x] гейты 2 прогона × 6 экранов, числа в «Заметках»
- [x] `npm run typecheck`
- [x] `npx vitest run src/pages/sync src/pages/MorePage.test.tsx src/sync/SyncManager.test.ts src/sync/SyncQueue.test.ts`
- [x] интерактив: `scrollTo` на 4 экранах → `topbarTop = 0`; строка product без tripId —
      без «Открыть поход»; строка trip — со ссылкой и верный href

## Заметки

[BOARD] Задача создана по двум карточкам ревью `/sync`.

### Правки

1. **`src/styles/mobile-scroller.css` (новый)** — системный блок `@media (max-width:1023px)`:
   `.app-main`, `.app-main .m-trip`, `.app-main .stage-page`, `.app-main .view`
   → `overflow: visible !important`. Скроллером стал документ.
   Импорт — последним в `src/index.css`.
2. **Удалены 4 локальные копии** (комментарии-указатели на системный блок оставлены):
   - `trip-mobile-shop.css` — блок `body:has([data-trip-shell="mobile"]) .app-main/.m-trip/.view/.stage-page/.m-shop`;
   - `resolution-mobile.css` — `body:has(.res-m) .app-main`;
   - `m-products.css` — `body:has(.m-products) .app-main/.m-products`;
   - `trip-mobile-menu.css` — `body:has([data-trip-shell="mobile"]) main.app-main`.
   (`drawer.css:44` уже писал `overflow: visible`, но его перебивал `web-shell.css:907`
   `overflow-x: hidden` → `overflow-y` вычислялся как `auto`.)
3. **`src/pages/sync/syncQueueModel.ts`** — `tripIdOf` переписан: `payload.tripId` имеет приоритет;
   затем `trip/shopping/checklist` → `entityId`; `meal/manual/composition` → только первый сегмент
   `tripId/...` (без «/» → `undefined`); `product/recipe` → `undefined`.
4. **`src/pages/sync/syncQueueModel.test.ts`** — +4 кейса: product без tripId (нет действия trip),
   recipe без tripId, product с реальным `payload.tripId` (ссылка ведёт в t7), trip/shopping/checklist
   и meal без вложенного id.
5. **`src/pages/mobile/sync/SyncHelpSection.tsx`** — `pluralize(intervalMin, ['минуту','минуты','минут'])`
   (в обороте «раз в N …» нужен винительный падеж: «раз в 1 минуту»).

### Гейты паритета (`node scripts/parity/full-diff.mjs --screen …`)

Прогон 1 (все exit 0): settings-m-sync 0/0/0 · settings-m 0/0/0 · m-more 0/0/0 ·
resolution-m 0/0/0 · m-trips 0/0/0 · m-trip-checks 0/0/0.

Прогон 2: settings-m-sync 0/0/0 · settings-m 0/0/0 · m-more 0/0/0 · resolution-m 0/0/0 ·
m-trips 0/0/0 · **m-trip-checks — флейк: exit 1, «пропусков карты: 11; расхождений: 0;
наложений: 0»** (сессия/стадия не догрузилась). Три повторных прогона m-trip-checks подряд:
0/0/0, 0/0/0, 0/0/0 (итого 4 из 5 чистых).

Соседние мобильные экраны (проверка, что удаление копий не поехало): m-trip-shop 0/0/0,
m-trip-menu 0/0/0, integrations-m 0/0/0, m-trip-sostav 2/2 прогона 0/0/0, m-trip-itog 2/2 0/0/0
(первые одиночные прогоны этих двух дали exit 2/1 при 0/0/0 — флейк входа, повтор дал 0).

`npm run typecheck` — чисто (tsc --noEmit, вывод пустой).
`npx vitest run src/pages/sync src/pages/MorePage.test.tsx src/sync/SyncManager.test.ts src/sync/SyncQueue.test.ts`
— 4 файла, 19 тестов, 19 passed.

### Интерактивные проверки (`tmp/mobile-sticky-probe.mjs`, 390×844, вход review@)

`topbarTop` после `scrollTo(0, 353)` (где странице нечего прокручивать — фактический scroll):

| экран | было (ревью) | стало | scroll применён | docScrollable | overflow .app-main | hScroll |
|---|---|---|---|---|---|---|
| /more | −12 при 12 | **0** | 12 | 12 | visible/visible | 390/390 |
| /settings | −501 при 501 | **0** | 353 | 501 | visible/visible | 390/390 |
| /sync | −353 при 353 | **0** | 12 | 12 | visible/visible | 390/390 |
| /resolution | — | **0** | 353 | 10233 | visible/visible | 390/390 |
| /trips | — | **0** | 33 | 33 | visible/visible | 390/390 |
| /products | — | **0** | 353 | 46851 | visible/visible | 390/390 |
| /trips/2?stage=menu | — | **0** | 335 | 335 | visible/visible | 390/390 |

Контроль причины: на `/settings` вернули `.app-main { overflow: auto }` инлайном →
`scrollTo(0,353)` → **barTop = −353** (ровно как в ревью), `mainScrollTop = 0`. Сняли → 0.
Горизонтальный скролл документа не появился ни на одном экране (`scrollWidth = innerWidth = 390`).

Очередь `/sync` (две записи, вставлены в IndexedDB `ProvisionDB.syncQueue`, потом удалены):
- `product` / `entityId=zz-review-product-nolink` без tripId → строка есть, ссылок
  `.sync-actions a.sync-link` — **0**;
- `trip` / `entityId=2` → ссылка «Открыть поход→» с `href="/trips/2"` — **есть**.

Help-интервал: 1 мин → «раз в 1 минуту»; 5 мин → «раз в 5 минут».

