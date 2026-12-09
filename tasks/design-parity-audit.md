# Задача: карта паритета дизайна (макеты ↔ реализация)

Status: IN_PROGRESS
Created: 2026-12-08
Closed:
Связанные: `tasks/feature-parity-web-mobile.md`, `provisions/design-pack/feature-parity.md` (черновик),
`tasks/oversized-files.md`, `tasks/frontend-ci-gates.md`.

## Цель
Понять, где приложение реально отличается от новых макетов `provisions/design-lab/*.html`,
и почему виден «старый дизайн», несмотря на отчёты об исправлениях.

## Карта экранов
| Макет (web / mobile) | Маршрут | Реализация |
|---|---|---|
| login-web / m-login | /login | LoginPage |
| trips-web / m-trips | /trips | TripsPage |
| trip-web, trip2 / mobile | /trips/:id | TripDetailPage + useTripDetail + TripDaysList |
| recipes-web / m-recipes | /recipes | RecipesPage + RecipesPageView |
| recipes-cook-web / m-cook | /recipes/:id/cook | RecipeCookPage |
| products-web / m-products | /products | ProductsPage + ProductTable |
| integrations-web / m-integrations | /integrations | IntegrationsPage |
| resolution-web / m-resolution | /resolution | ResolutionPage |
| settings-web / m-settings | /settings | SettingsPage |
| print-web | /trips/:id/print | TripPrintPage |
| m-more | /more | MorePage |

## Что уже измерено (08.12.2026)
- **Токены:** design-pack/tokens.css vs src/styles/tokens-compat.css vs design-tokens.css — **0** имён с разными значениями в одной теме. Старые токены новый дизайн не перебивают.
- **Порядок CSS:** index.css грузит legacy-фиксы в середине, новые shell-файлы (`mobile-shell`, `web-shell`, `atmosphere`) — позже; анализ пересечений селекторов: новые shell-файлы выигрывают чаще всего (web-shell 8, mobile-shell 7, fix5 5). Это не «старый дизайн побеждает», но и не доказательство полного порта.
- **Покрытие классов макетов в src** (доля классов макета, встречающихся в `src/**` TSX/CSS; scaffolding-классы `lab-*` исключены):
  | макет | % | | макет | % |
  |---|---:|---|---|---:|
  | trip2.html | 38 | | login-web.html | 79 |
  | mobile.html | 54 | | recipes-web.html | 80 |
  | trip-web.html | 56 | | m-cook.html | 82 |
  | m-products.html | 68 | | m-integrations.html | 83 |
  | products-web.html | 70 | | m-more.html | 83 |
  | m-trips.html | 71 | | m-settings.html | 89 |
  | m-login.html | 71 | | recipes-cook-web.html | 91 |
  | trips-web.html | 73 | | integrations-web.html | 92 |
  | m-resolution.html | 74 | | settings-web.html | 93 |
  | m-recipes.html | 75 | | resolution-web.html | 94 |

  Метрика грубая: часть отсутствующих классов — scaffolding макета (`phone`, `pane`), часть могла переименоваться в приложении. Низкие trip-экраны требуют ручной проверки первыми.

## Гипотезы «почему виден старый дизайн»
- [ ] **Устаревшая сборка на устройстве.** `../meal-provisioning-mobile/www/build-profile.json` собран **04.12.2026** — APK на телефоне содержит дизайн ДО миграции 07–08.12. Нужен `npm run web:pull` + пересборка APK.
- [ ] **PWA/service worker** отдаёт старый кэш после деплоя (проверить update-flow и hard reload).
- [ ] **Реализация действительно отстаёт** от макета (ручная сверка по таблице выше).
- [ ] **Docker-образ фронта** не пересобран с новым dist.

## Подзадачи
- [ ] 1. Ручная сверка trip-экранов (trip2/trip-web/mobile) ↔ TripDetailPage/TripDaysList: секции, порядок, компоненты.
- [ ] 2. Сверка продуктов (products-web/m-products ↔ ProductsPage/ProductTable).
- [ ] 3. Сверка походов (trips-web/m-trips ↔ TripsPage), блюд (recipes/m-recipes), готовки (m-cook/recipes-cook).
- [ ] 4. Сверка интеграций, разбора, настроек, «Ещё», печати, логина.
- [ ] 5. Для каждого расхождения: класс «переименовано» / «не сделано» / «старый компонент» → список в этот файл.
- [ ] 6. Проверить гипотезы устаревшей сборки (APK/PWA/Docker) и записать результат.
- [ ] 7. Обновить `provisions/design-pack/feature-parity.md` (черновик) итоговой таблицей.

## Заметки
- В `provisions/design-lab/` сотни untracked черновиков (`_pv*`, `_patch*`, `_msg*`) от агентских сессий; tracked только 43 файла. Чистка каталога — отдельно, не трогать чужие черновики.
- `mockServer`-чанк попадает в precache (см. `tasks/mock-isolation.md`) — это отдельный вес, не дизайн.

## Результаты (заполнить при закрытии)

## Кривые контролы и вёрстка нового UI (статические замеры 08.12.2026)
- 27 <button> без type (риск submit в форме), 12 <div onClick> в 8 файлах (a11y).
- web-shell.css: 52 !important (борьба с каскадом legacy).
- CSS hex-цвета мимо токенов: controls-solid 7, mobile-revision 4, resolution 3, web-shell 3.
- TSX inline hex: TripPrintPage 38, MealCompositionModalView 8, Layout 2, ListSearch 2.
- a11y warnings 82; 4 UI-файла coverage < 80.

## Исправлено по гейту k1317 (09.12.2026)
- products: «23 категорий» → через categoriesWord («23 категории»); поиск 220→213 (min-width:0 снял глобальный min-width 220). Гейт: 19/19, 0 расхождений, exit 0.
- settings: навигация — карточка (pad 6, r14, bg-1, line, колонка 220 вместо хардкода 206); panel-head/title/sub вернули стили макета; поле имени 280×40 (было 380×44, SettingsPage.css max-width 380→280); нижний отступ последней строки 20. Гейт: 18/18, 0 расхождений, exit 0.
- Проверки: typecheck:all OK; vitest 180 файлов / 1387 тестов passed. lint: 4 errors — все в незакоммиченных scripts/parity/* (не эти правки).
- [BOARD] Правки UI по products/settings; карточку не двигал.
