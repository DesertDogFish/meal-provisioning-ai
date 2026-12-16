# Эпик: перепроверить и переписать все переносы моков за 13-14.12

Status: IN_PROGRESS (генерируется, не править руками)
Created: 2026-12-15
Слова владельца (15.12.2026): «все что было накошено на UI (переносы моков) за последние два дня - кусок неработающего говна. все эти задачи из архива поднимай, если нет карточек канбана - создавай, файлы пересоздавай, всю историю к ним подключай и пиши, что проверки что делали кодеры и ревьюеры там говно. куча элементов на страницах отсутствует, чего-то вообще нет. в общем полный провал. чтобы переписывали и думали как проверить иначе.»

## Почему проверки не поймали
Закрытые срезы проверялись unit-тестами компонентов и «элемент есть в DOM» вместо полного действия пользователя на живом экране (это же зафиксировано в H69: ждать наблюдаемый эффект, а не статичный DOM). Владелец видит отсутствующие элементы и неработающие сценарии. Поэтому вердикты «PASS» в отчётах кодеров и ревьюеров по этим срезам считаем недостаточными.

## Новый протокол проверки (обязателен для каждого ребёнка)
1. Инвентаризация элементов экрана против макета из provisions/design-pack: каждый контрол макета - есть/нет/нерабочий, таблицей.
2. Полный сценарий пользователя как ДЕЙСТВИЕ (ввод, клик, переход, reload), а не наличие селектора; для каждого шага - наблюдаемый эффект (число, состояние, сетевой запрос).
3. Живой прогон на стенде (:8080 + :5173) минимум 2 раза на экран; данные после прогонов вернуть на полигон.
4. Паритет: node scripts/parity/full-diff.mjs --screen <экран> и ручная сверка пропущенных элементов.
5. Закрывать карточку можно только с таблицей «элемент → проверено действием → число» в карточке.

## История (задачи из архива, 13-14.12)
- 13.12: dish-library.md, dish-library-more.md, mobile-menu-ui-port.md, design-port-structural.md, screen-states.md, probes-remaining-screens.md, not-found-port.md, bugs-resolution-form.md, bugs-trip-nav-icons.md, dishgrid-empty-search.md
- 14.12: mock-port-itog.md, mock-port-checks.md, mock-port-names.md, recipe-editor-port.md, recipe-editor-tests-red.md, trip-day-forms.md, products-table-layout.md, trip-itog-redesign.md, recipe-favorites.md, seg-thumb-animation.md, sync-screen-implementation.md, manual-items-ui.md, bugs-resolution-form-ux.md, bugs-status-indicator.md, checks-grand-total.md, design-pack-2.md, summary-panel-removal.md, sorting-alphabet-only.md, trip-stage-persistence.md, offline-replay-backend.md

## Дети (группы)
1. Походы: экран похода, итог, меню/DnD, дневные формы, этапы.
2. Продукты и каталог: таблица продуктов, фильтры, библиотека блюд.
3. Рецепты: редактор, избранное, импорт.
4. Разбор: форма resolution и статусы.
5. Навигация и общие состояния: not-found, мобильное меню, screen states, синхронизация, summary.

## Приёмка эпика
- По каждому исходному файлу из истории - либо подтверждение «проверено действием, работает» с таблицей, либо переписанный срез с карточкой.
- Ни одна карточка не закрыта по unit-тесту без живого прогона экрана.

## Файлы среза S2 (карта паритета и источник макета)
файлы: scripts/parity/selector-map.json provisions/design-lab/recipes-web.html tasks/mock-port-recheck-epic.md tasks/parity-selector-map-stages.md

## Файлы среза S1 (k3458, «Разбор»)
файлы: src/pages/resolution/ResolutionWebView.tsx src/pages/resolution/ResolutionWebView.test.tsx src/utils/text.ts scripts/parity/selector-map.json tasks/mock-port-recheck-epic.md

### Результаты S2 (coder-17, 16.12.2026)
- k3956: селекторы этапов переведены на `data-st`; ложные расхождения и FAIL `stage-menu` ушли (числа — в `tasks/parity-selector-map-stages.md`).
- Источник макета: `provisions/design-lab/recipes-web.html` восстановлен из истории git (`484b405e^`, blob `7be673c3…`), README снова верен. `full-diff --screen recipes`: до — exit 3 «нет макета», после — 5/5 ролей, пропусков 0, расхождений 0, наложений 0.
- В карту добавлены `recipe-editor` (web 1440) и `m-recipe-editor` (mobile 390): 11 и 7 ролей, пропусков 0, реальные расхождения 4 + 4 (web: modal h 810→880, head 84→82, body 651→723, save 158→163; mobile: top/foot bg alpha .8→.72, body pad bottom 104→24, save radius 18→12) — не дефекты карты, отдельные срезы.
- `recipe-view-web.html`/`m-recipe-view.html` в истории design-lab отсутствуют (`git log` пуст) — вне design-pack, отдельных записей карты не заводили; `recipe-editor-web.html`/`m-recipe-editor.html` есть — записи карты добавлены.
- `tasks/mock-port-recheck-parity.md` не заводился: новой карточки нет, чтобы guard не ловил файл без карточки; результаты здесь и в `k3956`.

## Файлы среза S3 (остатки «Походов»)
файлы: src/components/TripDayShoppingTab.tsx src/components/TripDetailComponentsTabs.test.tsx e2e/recheck-trips.spec.ts eslint-suppressions.json tasks/mock-port-recheck-epic.md tasks/dead-trip-shopping-tab.md

### Результаты S3 (coder-17, 16.12.2026)
- Мёртвый `TripDayShoppingTab` удалён (`git rm`), импорт и describe-блоки убраны из `TripDetailComponentsTabs.test.tsx`; живые тесты `TripMealCard` (2) оставлены. Из `eslint-suppressions.json` удалена освободившаяся запись теста (`--prune-suppressions`).
- Проверки: точечные `TripDetailComponentsTabs.test.tsx` + `useSegThumb.test.tsx` + `ScrollTopButton.test.tsx` — 3 файла / 6 passed; `npm run test` — 313 файлов / 2469 passed, 0 failed; `typecheck:all` exit 0; `npm run lint` exit 0 (0 errors, 181 warnings).
- `e2e/recheck-trips.spec.ts`: добавлены 2 живых теста (кнопка «наверх», бегунок этапов/подменю); прогон **12/12 passed (49.0s)** на полигоне 37.
- `seg-thumb-animation` (web): живой замер 5 этапов и 4 подвкладок «Итога»: `deltaLeft` ≤ 0.5 px, `deltaWidth` ≤ 0.47 px, `transition-duration` 0.34s, `opacity` 1, `is-live` true; мобильный `.seg` не менялся (вне k2932).
- `scroll-top-btn`: на 390×844 `maxScroll` 137 (< порога 420 — штатные данные полигона порог не достигают); на 390×360 `maxScroll` 621 → скролл вниз 621, класс `is-on`, клик → `scrollY` 3 (<5). Работает, данные не менялись.
- **DnD (дефект, не исправлен):** живой drag на 390 (блюдо id 97, день 112→113) переставил строку в DOM (112: 1→0, 113: 0→1), но сетевых PATCH — **0**, после reload вернулось 112:1 / 113:0. Причина: `src/pages/tripDetail/useTripMutations.tsx:136-152` `handleMoveMeal`/`handleMoveManual` меняют только локальный state, не вызывая PATCH бэкенда (k3059) и не ставя в `syncQueue`. Нужна карточка на сохранение DnD после reload (в S3 не чинил — вне файлов среза; подписи владельца на локальное ограничение нет).
- Паритет-гейт 8 экранов: m-trip-menu 0/0/0; m-trip-itog 0/0/0; m-trip-checks пропусков 0 / расхождений 1 (`checks-lock-btn` w 95→98); m-trip-shop 0/1 (`shop-checkall` w 184→190); m-trip-sostav 0/0/0; trip-menu 0/4 (`head-actions 244→251`, `share 147→154`, `stages 390→400`, `stage-shopping 77→81`); trip-itog 0/2; trip-checks 0/2; наложений 0. Косметические ширины — записанные отклонения (отдельный срез вёрстки), пропусков ролей нет.
- `--full-tree` 8 экранов: структура matched/total (missing/extra): m-trip-menu 167/192 (25/38), m-trip-itog 32/58 (26/41), m-trip-checks 88/101 (13/39), m-trip-shop 81/96 (15/40), m-trip-sostav 114/127 (13/38), trip-menu 154/171 (17/77), trip-itog 54/76 (22/63), trip-checks 148/171 (23/97); controls matched: 39/39, 8/8, 15/15, 27/27, 25/25, 53/53, 20/23, 29/32 (3 «этапа» — role/attr, не отсутствие); consoleErrors 0, brokenImages 0, horizontalScroll 0 у всех. Структурные miss/extra — шум оболочек (mock `.phone/.shell/.side` vs app `.app-frame/.app-drawer/.app-shell`), классов/атрибутов и данных фикстуры, не пропавшие контролы; записано списком, не гейт.
- `tasks/mock-port-recheck-trips-2.md` не заводился: новой карточки нет, чтобы guard не ловил файл без карточки; результаты здесь и в `tasks/dead-trip-shopping-tab.md`.
- Полигон: `node scripts/polygon.mjs --reset` → «эталон: ДА» (чеки 0 · куплено 0 · исключено 0 · meals=1 · checklist=4 · facts=0 · cost=266.12).

## Файлы среза S4 («Продукты и каталог»)
файлы: src/components/recipes/DishGrid.tsx src/components/recipes/RecipeCategoryScreen.tsx src/components/recipes/RecipeCategoriesScreen.tsx src/components/recipes/RecipesMarketplace.test.tsx src/pages/RecipesMarketplaceView.tsx src/pages/RecipesMarketplaceView.test.tsx src/pages/RecipesPage.tsx src/pages/useProductsPage.tsx src/components/products/ProductsWebView.tsx src/components/products/ProductsWebView.test.tsx src/components/products/productsFilter.ts src/utils/text.ts src/utils/text.test.ts src/utils/recipesMarketplace.ts src/utils/recipesMarketplace.test.ts src/utils/recipesMarketView.ts e2e/recheck-products-catalog.spec.ts eslint-suppressions.json tasks/mock-port-recheck-epic.md

### Результаты S4 (coder-17, 16.12.2026)
- Сортировка по ux-rules 8.7 (решение владельца 07.12.2026): удалён селектор `dish-sort` и 4 режима сортировки (default/name/time/products) из `RecipeCategoryScreen.tsx` и `RecipesMarketplaceView.tsx`; `DishGrid` больше не экспортирует `DISH_SORT_OPTIONS`/`sortDishes`; `dishCards` и `categoriesForShowcase` всегда сортируют по алфавиту (`localeCompare('ru')`), в том числе showcase-категории; убраны `?sort=` из `RecipesMarketplaceView`, `marketReturnHref` и возврата `RecipesPage`. В `productsFilter.ts:146` сравнение строк переведено на `localeCompare('ru')` — 661 продукт сортируется по-русски (было: латинские K1735 в начале из-за raw `<`).
- Тексты: в `utils/text.ts` добавлен `dishesInWord` («в 1 блюде / в 2 блюдах / в 5 блюдах»); `ProductsWebView` title и оба отказа удаления в `useProductsPage.tsx` используют его вместо «в 1 рецепте»/хардкода «блюдах». Живой отказ: «Продукт используется в 1 блюде…», «…в 2 блюдах…».
- Пустой поиск: `RecipeCategoriesScreen` (общий поиск) и `RecipesMarketplaceView` (рейка) теперь передают `emptySearch`/`onResetSearch` для запроса — кнопка «Сбросить поиск» есть в категории, общем поиске, рейке и на мобиле; клик очищает запрос.
- Точечные тесты: 5 файлов / **65 passed**; `npm run test`: **313 файлов / 2475 passed, 0 failed**; `typecheck:all`: exit 0; `npm run lint`: exit 0 (0 errors, 181 warnings); `eslint-suppressions.json`: count `src/utils/recipesMarketplace.ts` 5→4; eslint по 17 изменённым файлам exit 0 (0 errors, 12 предупреждений старых).
- `e2e/recheck-products-catalog.spec.ts`: **5/5 passed (19.0s)**; `market.web.sort` — `sortSelects=0`, 836 блюд; products: 661 строк, 23 категории, dd 24; m-products 661, bound 191/unbound 470; market: 16 категорий/836 блюд, рейка 17/836, поиск «борщ» 12; m-recipes: 836, поиск 12; редактор открывается.
- Живой замер (стенд :5173, фикстура 50, полигон 37): products 661 / 23 категории, сортировка ru — true, первые «Абрикосы, Авокадо, Агар-агар», последние K1735; usage-title 1→«в 1 блюде», 2→«в 2 блюдах», 3→«в 3 блюдах»; отказ удаления 1/2 совпал. Recipes web: «16 категорий · 836 блюд», 16 плиток по алфавиту, 0 сортировок; категория 16 карточек по алфавиту; пустой поиск в категории/общем/рейке/мобиле даёт «Сбросить поиск», после сброса input пуст, в рейке снова 836 блюд.
- Паритет-гейт 6 экранов (stand-lock, 16.12): products 19/19 сопоставлено, пропусков 0, расхождений 2 (`dd`, `dd-btn` w 143→150); m-products 10/10, 0/0/0; market 10/10, 0 пропусков, 1 (`search` w 848→900); m-recipes-market 5/5, 0 пропусков, 2 (`title` w 210→318, `new` pad [0,0,0,0]→[1,6,1,6], exit 1); m-recipes 10/10, 0 пропусков, 2 (`topbar` h 81→126, `search` w 364→308); recipes 5/5, 0/0/0. Остаточные ширины/отступы — записанные косметические отклонения (отдельный срез вёрстки), пропусков ролей нет.
- **Найдено (данные, не чинил):** `GET /api/v1/recipe-categories` отдаёт 16 категорий, среди них id 16 с именем `\uFFFD\uFFFDупы` (U+FFFD ×2 + «упы»), 1 блюдо; в рейке/плитках видна как «��упы». Похоже на битую кодировку сида/импорта (дубль «Супы»); каталог общий, данные не менял — нужна отдельная карточка.
- Не проверял в S4: запись каталога (создание/редактирование/сохранение продукта и блюда — e2e только открывает формы, не сохраняет; общий каталог без очистки не мутировал); реальную отправку блюда в поход (проверены корзина и шаг 1 листа, POST в поход не слал — отдельный сценарий/карточка); импорт/ЕМИСС (вне S4); остаточные CSS-расхождения паритета (не чинил).
- `tasks/mock-port-recheck-products-2.md` не заводился: новой карточки нет, чтобы guard не ловил файл без карточки; план/результаты здесь. `tasks/reviews.jsonl` в S4 не менялся; коммит S4 — в coder-17.
- Полигон: `node scripts/polygon.mjs --reset` → «эталон: ДА» (чеки 0 · куплено 0 · исключено 0 · meals=1 · checklist=4 · facts=0 · cost=266.12). Vite :5173 остановлен, stand-lock снят.

## Файлы среза S5 (k3450, «Рецепты: редактор блюда»)
файлы: e2e/recheck-recipes-editor.spec.ts e2e/helpers/recheck-nav.ts tasks/mock-port-recheck-epic.md

### Результаты S5 (coder-35, 16.12.2026)
- Инвентаризация групп 1–5: 30/30 файлов истории лежат в `tasks/done/2026-12/`; группы 1 и 2 перепроверены S3/S4; группа 4 — S1 + 2/2 прогона, открыты мобильные пустые состояния и res-when (нет поля в контракте); группы 3 и 5 ни одного среза эпика не имели. «Не перенесён» по коду: 1 роль (res-when).
- Редактор блюда — веб: перепись 11/11 контролов; категории 16 = 15 категорий API + «Без категории»; Esc закрывает дропдаун, но не редактор (редактор 1); степперы у границ 0/1 и 1/2; отрицательное время — 1 ошибка, запроса нет; 500 — тост, редактор 1, имя и строка состава целы; офлайн — POST 1 (ERR_INTERNET_DISCONNECTED), запись на сервере 0, после online создано id 1072; отмена удаления — GET /recipes/{id} 200.
- Редактор блюда — мобильный: сохранение → POST 1 → deep link ?edit=<id> после reload показывает имя, 1 строку состава, «Шаг один».
- Паритет ×2 (числа стабильны): recipe-editor 11 ролей / 0 пропусков / 4 расхождения (modal h 810→880, head 84→82, body 651→723, save w 158→163); m-recipe-editor 7 / 0 / 4 (top и foot bg α .8→.72, body pad-bottom 104→24, save radius 18→12); recipes 5 / 0 / 0; m-recipes 10 / 0 / 2 (topbar 81→126, search 364→308); m-recipes-market 5 / 0 / 2 (title 210→318, new pad [0,0,0,0]→[1,6,1,6]). Причины: отступления вёрстки, записанные ещё S2; мобильный подвал relative, поэтому отступ 24 осознан (комментарий в CSS), не перекрытие.
- Живые прогоны: 7 passed × 2 (29.8 s, 29.4 s) на своём dev-сервере :5174 (Origin :5173 для CORS стенда через локальный прокси). Флейков нет, e2e/flakes.json не менялся.
- Офлайн-очереди для сохранения каталога НЕТ (очередь есть только у походных правок): в офлайне редактор показывает «Failed to fetch» и данные не теряет; это зафиксировано, а не выдано за очередь.
- Не проверял: тач-ветку зума (в проекте chromium-мышь, hasTouch нет); создание продукта из поиска (пишет в общий каталог — проверены только подсказка и счётчик кнопки); m-recipes в mock-режиме.
- Проверки кода: `npm run test` 313 файлов / 2475 passed; `npm run typecheck:all` exit 0; `npx eslint` по изменённым файлам 0 ошибок.
- Полигон: `node scripts/polygon.mjs --reset` → «эталон: ДА» (meals=1 · checklist=4 · facts=0 · cost=266.12).


