# Эпик: перепроверить и переписать все переносы моков за 13-14.12

Status: IN_PROGRESS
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


