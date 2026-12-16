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

