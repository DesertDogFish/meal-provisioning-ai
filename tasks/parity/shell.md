# Задача: оболочка/сайдбар по шаблонам (k1301)

Status: IN_PROGRESS
Created: 2026-12-08

## Цель
Layout-сайдбар по `trips-web.html`/`trip-web.html`: бренд 63, пункты 53, список походов,
активный поход на его странице, `side-foot`, без наложений.

## [BOARD] Отчёт

Новые файлы (строк):
- `src/components/shell/SidebarTrips.tsx` — **45**: список походов под пунктом «Походы»
  (`.side-sub` → `.side-item`: название + даты + чел; `aria-current`/`is-active` на походе;
  клик → `/trips/<id>?stage=menu`); данные — `GET /trips`, пусто → ничего не рендерит.
- `src/styles/sidebar-shell.css` — **59**: `.app-drawer` 231, `.side-brand` 63 (flex, gap 10,
  марка 34, b 15/700, small 11), `.side-item` 53 (14/600, small 11), `.side-sub`,
  `.side-sec` 11/700 uppercase, `.side-foot` 11.5 + safe-area. Без абсолютов.

`src/components/Layout.tsx` (260 строк): импорт `SidebarTrips` + CSS и вставка
`<SidebarTrips/>` сразу после NavLink «Походы» — логика не разрослась.

## Computed (Playwright, 1440×900, review@provision.app)
| Метрика | /trips | /trips/:id?stage=menu |
|---|---|---|
| `.side-brand` | x14 y18 **202×63** | то же |
| первый `.side-item` | x14 y120 **202×53** | то же |
| наложение brand→item | **нет** (bottom 81 < top 120) | нет |
| наложения соседних пунктов | **нет** (0 пар) | нет |
| active | «Походы» | поход «Яхта Хорватия…» |
| список походов | 3 строки | 3 строки |
| `.side-foot` | «Провиант · веб-версия» | то же |

## Гейты
- `vitest src/components/Layout` → **6/6 passed**;
- `npm run build` → **✓ built in 1.67s**;
- `npm run typecheck` → падает только на чужих незакоммиченных файлах
  (`ProductsWebView.tsx:8`, `ProductsPage.tsx:7` — отсутствует `productsFilter`), к сайдбару
  отношения не имеет; мои файлы ошибок не дают.
