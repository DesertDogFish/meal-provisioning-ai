# Сайдбар: иконки, вложенные походы, линия подменю

Status: REVIEW
Owner: lead
Дата: 2026-12-09

## Что заметил владелец (сравнивая с макетом)

1. «какие-то иконки в навигационном меню» — в макете пункты текстовые (label + small), без иконок.
2. «показываются походы вложенные, хотя я еще не зашел ни в один» — в макете `.side-sub`
   есть только на странице похода (`trip-web.html`), в списке походов (`trips-web.html`) его нет.
3. «нет тонкой полоски вдоль названий» — в макете подменю отделено `border-left: 1px solid var(--line)`.

## Что сделано

- `src/components/Layout.tsx`: убраны иконки из пунктов навигации (и импорты lucide,
  которые больше не нужны: Mountain, UtensilsCrossed, Package, RefreshCw, Settings, ListChecks).
- `src/components/Layout.tsx`: `<SidebarTrips />` рендерится только когда мы ВНУТРИ похода
  (`location.pathname.startsWith('/trips/')`), как в макете.
- `src/styles/sidebar-shell.css`: `.side-sub` получил `margin: 2px 0 4px 10px;
  padding-left: 10px; border-left: 1px solid var(--line)` — ровно значения из
  `design-lab/side.css`.

## Проверено в браузере (dev 5173, playwright)

- `/trips`: `svg` внутри `.side-item` — **0** (остались только варианты бренд-знака
  `brand-mark__dark/light`), `[data-testid="side-trips"]` — **отсутствует**.
- `/trips/t1`: подменю на месте, у `.side-sub` вычислено `border-left: 1px solid
  rgba(148, 199, 214, 0.14)`, `padding-left: 10px`, `margin-left: 10px`.
- `npm run typecheck` — чисто; `npx vitest run` — 180 файлов / **1392** теста; `npm run build` — «✓ built in 1.58s».

## Заметки

[BOARD] Запись для доски: колонка Review, метка bug, medium, заголовок «Сайдбар: убрать
иконки, подменю походов только внутри похода, линия вдоль подменю». Карточка в
`.dsh-kanban.json` не создавалась — файл периодически занят живым UI (`ReplaceFileW EIO`).

[BOARD] В демо-данных у владельца в списке один поход, поэтому подменю внутри похода
выглядит как одна строка — это данные, не вёрстка.

[BOARD] Не трогал, но видно расхождение: ширина сайдбара в проде 231 px против 260 px
в макете (`sidebar-shell.css:3`, `.side` в `design-lab/side.css`). Отдельная задача, если
владелец захочет.
