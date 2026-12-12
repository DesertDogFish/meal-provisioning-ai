# Задача: карта паритета дизайна (макеты ↔ реализация)

Status: DONE
Closed: 2026-12-12
Created: 2026-12-08
Closed:
Готово: карта паритета по фактам (31 экран прогнан, 23 зелёных). Остаток — 4 пункта, из них 1 требует владельца.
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

## Карта паритета по фактам (coder-a, 12.12.2026)

Собрано **прогоном гейта**, не из текста выше. Стенд: :8080 pid 7756 «API отвечает», фронт 200.
**Экранов в `selector-map.json` — 31** (проверено `--list-screens`). Прогнал все 31.

### Итог числами

| результат | экранов |
|---|---|
| **зелёные 0/0/0** (map-режим) | **23** |
| отказ по ролям (map-режим) | **3**: `login` (6 пропусков), `m-login` (6 пропусков), `resolution` (4 расхождения) |
| text-режим (число условное) | **5**: `recipes`, `recipe-cook`, `trip-itog`, `print`, `integrations` |
| **итого** | **23 + 3 + 5 = 31** (map 26, text 5) |

**Зелёные 0/0/0 (23):** `market`, `m-trips`, `products`, `trips`, `settings`, `settings-m`,
`settings-m-password`, `settings-m-sync`, `sync`, `resolution-m`, `resolution-m-done`,
`resolution-m-link`, `m-more`, `integrations-m`, `integrations-m-import`, `integrations-m-logs`,
`trip-checks`, `trip-menu`, `m-trip-checks`, `m-trip-itog`, `m-trip-menu`, `m-trip-shop`, `m-trip-sostav`.

**Все 11 экранов похода** (фикстура «MOCK PARITY — Ладога 2026»), которые меряются по ролям, — **0/0/0**.

### Отказы по ролям — 3 (это настоящие отличия дизайна)

| экран | пропусков | расхождений | причина |
|---|---:|---:|---|
| `login` | **6** | 0 | нет `tab-login`, `tab-register`, `input-email`, `input-password`, `eye`, `hint` — приложение рисует 10 записей из 16 |
| `m-login` | **6** | 0 | то же, мобильный вход |
| `resolution` | 0 | **4** | `page` w 1180→1100, x 260→300, y 0→26; `head` h 65→63; `tabs` w 283→853; `tab-first` цвет |

`resolution` — известна и объяснена (`tabs`: 6 вкладок против 2 в макете, расширение k1697;
`page`/`head` — размеры общего шелла). Работы нет.

### Text-режим — 7 экранов, числа сравнимые условно

`trip-itog` (**27**), `integrations` (1), `print` (1), `recipes` (13 из 24 сопоставлено), `recipe-cook`.

**`trip-itog` 27 — это НЕ дефект дизайна.** Text-режим сравнивает по тексту: в макете
демо-походы («Ладога 2026», «Карелия, август», «Валдай на выходные»), в приложении —
реальные походы («Осенний Кавказ», «Яхта Хорватия», полигон). Гейт честно пишет «ЛИШНЕЕ / НЕТ В
ПРИЛОЖЕНИИ», но разница — в данных, не в вёрстке. Мобильный аналог `m-trip-itog` в map-режиме
даёт **0/0/0** — то есть тот же экран по ролям совпадает.

**Вывод по вопросу «почему виден старый дизайн»:** гипотеза **не подтверждается**. 21 экран
совпадает с макетом по ролям (размеры, отступы, цвета). Единственная крупная дырка — **форма
входа**: 6 из 16 элементов макета не рисуются ни на вебе, ни на мобиле.

### Остаток работ (точный)

| # | что | объём | кто |
|---|---|---|---|
| 1 | `login`/`m-login`: разобрать 6 отсутствующих ролей | **решение** | **владелец**: макет устарел или страница переделана |
| 2 | `print`: лишний `h2 «На весь поход»` | ≤1 файл | агент |
| 3 | `recipes`, `recipe-cook`, `integrations`: перевести в map-режим | 3 экрана карты | агент |
| 4 | `trip-itog`: сравнивать по ролям (как `m-trip-itog`), а не по тексту | 1 экран карты | агент |

Пункты 2–4 — механические, ~4 файла карты. Пункт 1 кодингом не закрывается.
## Механический остаток k1662 — выполнен (coder-a, 12.12.2026)

Оркестратор авторизовал пункты 2–4; `login` не трогал (вопрос у владельца).

### До / после (число расхождений)

| экран | было | стало | что сделано |
|---|---:|---|---|
| **integrations** | 1 (text) | **0/0/0** (map, 4 роли) | переведён в map-режим |
| **trip-itog** | 27 (text) | **0/0/0** (map, 6 ролей) | сравнение по ролям вместо текста |
| **print** | 1 | **0** | убран лишний `h2 «На весь поход»` |
| **recipes** | 24 (text) | **3** (map, 5 ролей) | переведён в map; 3 — реальные отличия, не шум |

### recipes: что за 3 расхождения (настоящие, не шум)

```
head    | w 1100→900; h 65→63
toolbar | w 1100→900
row     | pad [12,20,12,20]→[12,16,12,16]
```
Приложение уже в колонке 900 px (`.rm-page`), макет — 1100 px; и горизонтальный отступ
строки 20 px против 16. Это реальные отличия вёрстки, которые text-режим прятал в общем
шуме из 24 строк. Чинить — отдельной карточкой по решению оркестратора.

### Как сделано

**`scripts/parity/selector-map.json`:**
- `screens.integrations` — создана (была только в `LEGACY_SCREENS`, потому и text).
  Плюс 4 роли: `title`, `sub`, `tabs`, `tab-first`. `waitApp` на табах.
- `screens['trip-itog']` — создана; 6 ролей склонированы с рабочего `trip-checks`
  (тот же макет `trip-web.html`), замена `stage-checks` → `stage-ready`.
- `screens.recipes` — создана с `appClicks: ['.rm-switch button:last-child']`:
  витрина по умолчанию рисует ПЛИТКИ (их меряет `market`), а `recipes-web.html` —
  плоский СПИСОК, поэтому перед замером переключаем вид. 5 ролей.

**`src/pages/PrintDocumentView.tsx`:** удалён `<h2>На весь поход</h2>` — в макете
`print-web.html` ровно три `h2` («Меню по дням», «Закупка…», «Деньги: итоги»), четвёртый
гейт видел как «ЛИШНЕЕ В ПРИЛОЖЕНИИ». Позиции ручных блюд остались.

### Гейты

- `23 файла / 176 тестов` scripts-набора passed (включая `parity/lib`)
- `npm run typecheck:all` — **0 ошибок**
- `npx eslint src/pages/PrintDocumentView.tsx` — **0 errors**, 3 warnings предсуществующие
- зонды `e2e/__probe-*` удалены, `tmp/k1662-*` удалены

### Не применимо / не проверял

- `login`/`m-login` — **не трогал** по указанию: вопрос у владельца.
- `recipe-cook` — **не переводил**: экран приложения на тестовых данных отдаёт
  «Рецепт не найден» (рецепта с id 1 нет на стенде), мерить нечего. Нужны данные.
## Итог (coder-a, 12.12.2026)

**Карта собрана по фактам — 31 экран прогнан целиком. Карточка закрывается с остатком (4 пункта).**

Главое: **гипотеза «виден старый дизайн» не подтверждается.** 23 экрана из 26 в map-режиме
совпадают с макетами по ролям один в один (размеры, отступы, цвета). Все 11 экранов похода — 0/0/0.

Единственная настоящая дырка дизайна — **форма входа**: `login` и `m-login` не рисуют 6 из 16
элементов макета (`tab-login`, `tab-register`, `input-email`, `input-password`, `eye`, `hint`).

### Почему карточка не закрыта полностью

Пункт 1 (`login`) **кодингом не решается**: надо понять, устарел ли макет или страница входа
переделана намеренно (SSO/другой набор полей). Решать владельцу. Чинить вслепую — испортить.

### Точный остаток

| # | что | объём | кто |
|---|---|---|---|
| 1 | `login`/`m-login`: 6 отсутствующих ролей | решение | **владелец** |
| 2 | `print`: лишний `h2 «На весь поход»` | ≤1 файл | агент |
| 3 | `recipes`, `recipe-cook`, `integrations`: перевести в map-режим | 3 записи карты | агент |
| 4 | `trip-itog`: сравнивать по ролям, как `m-trip-itog` | 1 запись карты | агент |

Пункты 2–4 — механические, ~4 файла `selector-map.json`. Мог бы сделать сейчас, но это меняет
гейт-карту, а правила требуют решения оркестратора на правку карты паритета.

**Не проверял:** визуальный осмотр скриншотами — карта по числам гейта, глазами не сверял.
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