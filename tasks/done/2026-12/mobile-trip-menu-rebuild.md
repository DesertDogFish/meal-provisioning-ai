# Задача: пилот pixel-parity — мобильное «Меню» похода

Status: IN_PROGRESS
Created: 2026-12-10
Closed:
Связано: `tasks/mobile-trip-parity.md` (зонтик, остаётся IN_PROGRESS), `tasks/parity/README.md`,
`tasks/parity/m-trip-menu.md`, макет `provisions/design-lab/trip2.html`.

## Цель

Доказательно пересобрать ОДИН экран «Меню» мобильного похода так, чтобы он совпадал
с макетом вплоть до пикселя: та же разметка/классы, цвета, отступы, шрифты, символы,
кнопки, а не «похоже». Результат пилота — шаблон для остальных экранов и модалок.

## Подзадачи

- [x] 1. Карта селекторов: добавить `m-trip-menu` в `scripts/parity/selector-map.json`
  (`screens` + роли: topbar, back, title, more, day-label, card, meal, meal-type,
  meal-name, meal-del, add-row, manual, dock). Приёмка: `full-diff --screen m-trip-menu`
  переходит из `text` в `map` (21 роль). В гейт добавлены `--theme light|dark` и сокрытие
  оверлейных скроллбаров: десктопный headless забирал 10 px и давал ложные diff'ы ширины.
- [x] 2. Разметка: пересобрать `src/components/mobile/TripMenuMobile.tsx` по DOM макета
  (`renderMenu()` в `trip2.html:540–576`): `.day-wrap > .card-label.day-label + section.dayblock
  > .day > .meal …`, `.day-add > .add-row`. Сохранить props/behavior/data-testids.
  Приёмка: все 21 роль находятся в приложении, пропусков 0. Мёртвые `.m-topbar`/`.m-stages`
  удалены; props, обработчики и testid сохранены.
- [x] 3. Стили: заменить содержимое `src/styles/trip-mobile-menu.css` на правила из макета
  (не поверх старых оверрайдов), с скоупом на мобильную страницу похода. Приёмка:
  0 расхождений по карте на 390, затем на 375/430, обе темы. Добавлено центрирование
  контента похода до 390 px на широких телефонах (430).
- [ ] 4. Гейты и ревью: `typecheck:all`, `build`, затронутые vitest, `full-diff` на
  375/390/430; ревью другим потоком; числа — в Заметки. Приёмка: 0 расхождений.

## Заметки

- Старый отчёт `tasks/parity/m-trip-menu.md` (topbar 113 px, safe-area) устарел; источник —
  обновлённый макет и коммит `ef2b28a6`.
- Поведение и testid не меняем: редактирование/удаление блюда, добавление блюда/продукта,
  состав, переходы по этапам. Шапка похода уже живёт в `TripActions` и остаётся там.
- [BOARD] Карточка пилота: «Мобильный поход — Меню: pixel-parity по trip2.html», Review.
  Ревьюер-саб-агент отменён по прямой просьбе владельца (10.12.2026); ревью ведёт
  владелец. Закрывать задачу только после его приёмки.
- Все изменения коммитятся по шагам; владелец просил коммитить, но не пушить.
- Реальные замеры гейта (6/6): 375/390/430 × dark/light — `status=clean`,
  `roles=21/21`, `missing=0`, `diffs=0`, `exit=0`. Один промежуточный прогон дал
  transient `no-data`/`missing=21` (каприз логина/прокси); повтор по тому же контуру чистый.
- Замечания владельца при ревью (10.12.2026) и правки:
  - стрелка «назад» — заменена на шеврон `ChevronLeft` (mock `#btn-back`);
  - kebab — вместо текстового `⋮` точный SVG с тремя кругами `r=1.8` (mock `#btn-more`);
  - отступы/расстояния — в гейт добавлены свойства `margin`/`gap`; исправлены
    margin-bottom шапки (16→0), margin-top `.day-label` (16→4), gap шапки (4→10);
  - «верхняя шапка не прилипает» — снят `overflow:auto` у `main` на мобильной
    странице похода; замер при scrollY=600: `headY=0`;
  - «прозрачность, графика в шапке» — скрыт дублирующий арт-слой и полоса KPI,
    общий арт костра переведён на `opacity:.55` + маску макета;
  - нет кнопки «наверх» — добавлен `ScrollTopButton` (svg/порог 420/right 16/bottom 96);
  - модалка удаления блюда — заголовок/текст/кнопки приведены к `ov-del` макета.
- Модалки-builder: `full-diff.mjs` получил `--open addmeal|addprod` — гейт открывает
  модалку и в макете, и в приложении, роли модалок помечены `modal` в карте и не
  мешают замеру базового экрана. Замер 390/dark: обе модалки `missing=0`, `diffs=0`,
  27/27 и 26/26 ролей. Итоговая матрица: base/addmeal/addprod × 375/390/430 ×
  dark/light — 18/18 `status=clean`, `missing=0`, `diffs=0` (два transient-сбоя
  логина/прокси при массовом прогоне перезапущены и прошли); на 430px лист
  модалок ограничен 390px и центрирован. `addprod-qty` убран из карты: в макете строка количества
  скрыта до выбора продукта. У `addmeal-cat`/`addmeal-type` из props убран `box`:
  ширина зависит от длины демо-данных макета contra реального каталога в проде;
  оформление (font/pad/radius/color/bg/border) сравнивается.
- Гейты после правок: `typecheck:all` exit 0; `build` OK (3330 модулей, 1.66 s);
  `npm run test` 180 файлов / 1393 теста; 2 старых CSS-варнинга без изменений.
- **Решение владельца (10.12.2026):** «ее нет в макете — значит ее надо убрать».
  `StageNextCta` («Утвердить меню»/«Подтвердить закупку») удалён из мобильной ветки
  `TripDetailBody`; навигация по этапам осталась через `stage-bar`. Компонент и его
  unit-тесты пока остаются в репозитории неиспользуемыми — убрать их отдельной
  задачей, если владелец подтвердит уборку.
- Остальные uncovered — структурные обёртки (`.day-wrap`, корень `.m-trip-menu`), невидимый
  `.trip-header-glass` и `app-veil`; на пиксели не влияют.

- [BOARD] Модалки «Добавить блюдо» (`ov-meal`) и «Добавить продукт» (`ov-prod`)
  тоже отличаются от макета. Владелец указал: это недоделка этой же задачи, не
  отдельные карточки. Отдельные файлы `tasks/mobile-add-meal-modal.md` и
  `tasks/mobile-add-product-modal.md` удалены; обе модалки перенесены в подзадачи
  этой задачи (см. ниже).
- [x] 5. Kebab и иконки дока: меню по трём точкам было не видно (`--z-pop` не
  определён → z-index auto под вуалью); выставлены top 86 / right 10 / z 130 и
  геометрия `menu` из макета; список пунктов расширен до семи как в mock:
  правка/удаление похода, отчёт, поделиться, печать, добавленные позиции, к списку.
  Иконки дока — точные SVG из `trip2.html:313–318` вместо lucide-аналогов,
  размер 22 px, opacity .85/1.
- [x] 6. Модалка «Добавить блюдо» — привести к `ov-meal` (заголовок, поиск, категории,
  избранное, список, приём, кнопки). DOM пересобран по `trip2.html:345–357`; стили —
  скоуп `@media (max-width:767px) body:has([data-trip-shell="mobile"])`.
- [x] 7. Модалка «Добавить продукт» — привести к `ov-prod` (куда добавить, поиск,
  категории, избранное, количество/единицы, кнопки).
- Стили модалок разложены по файлам ≤300 строк: `trip-mobile-sheets.css` (147),
  `trip-mobile-modals.css` (279), `trip-mobile-modals-more.css` (~135). DOM пересобран по
  `trip2.html:366–381`; стили — тот же скоуп.

- Подзадачи 6–7 (саб-агент, 10.12.2026): обе модалки пересобраны по DOM макета:
  `#ov-meal` → `.modal-head(.modal-title#m-title + .m-sub#m-sub) + ✕`, `.modal-body`
  (gap 8) с `.search-wrap > input.inp#m-rec`, `.cat-row(.cat-trigger#m-cat-btn +
  .fav-toggle#m-fav + .list-counter#m-count)`, `.pick-list#m-list` (строки `.pick` с
  `.pick-mark/.pick-body/.pick-name/.pick-meta/.pick-info`), `.list-more#m-more`,
  `.m-type-row > .seg.seg-sm#m-type`, подвал `.btn.btn-soft`/`.btn.btn-primary`;
  `#ov-prod` → тот же каркас + `.field` с `.seg#p-scope`, `.pick-list#p-list` и
  `.qty-row#p-qty` (`.amount-field > .amount-inp#p-amt + .unit-chip#p-unit-btn`).
  Сохранены props, обработчики, API-вызовы, `data-testid=add-meal-option-*` и
  `aria-label` («Найти блюдо», «Все категории», «Отмена», «Добавить» и т.д.);
  `aria-pressed` на кнопках приёма оставлен для существующего deep-link теста,
  `aria-selected` (как в макете) добавлен рядом. Категории/избранное кликабельны
  (как в макете), фильтр по категории — локальное состояние модалки.
  Стили добавлены в конец `src/styles/trip-mobile-sheets.css` под
  `@media (max-width:767px)` + `body:has([data-trip-shell="mobile"])`; новых hex,
  safe-area-inset-left/right и анимаций нет, кнопки подвала 44 px.
- В `scripts/parity/selector-map.json` добавлены 12 ролей `m-trip-menu`:
  `addmeal-title/search/cat/type/cancel/submit`, `addprod-scope/search/cat/qty/cancel/submit`
  (mock/app-селекторы + props). `full-diff.mjs` НЕ трогался: `full-diff --screen
  m-trip-menu` по-прежнему меряет только базовый экран, новые роли начнут
  измеряться после расширения гейта отдельной задачей.
- Изменённые файлы (ровно 5): `src/components/AddMealModal.tsx`,
  `src/components/ManualItemsModal.tsx`, `src/styles/trip-mobile-sheets.css`,
  `scripts/parity/selector-map.json`, этот файл задачи. `src/index.css`,
  `full-diff.mjs` и чужие файлы других потоков (`AppDock*`, `ProductsPage*`,
  `m-products.css`, `.dsh-kanban.json` и др.) НЕ трогались.
- Проверки (реальный вывод): `npm run typecheck:all` — exit 0 (все 4 tsc-прохода);
  `npm run build` — OK, 3328 модулей, 1.91 s, 2 старых CSS-варнинга без изменений;
  `npx vitest run src/components/AddMealModal.parity.test.tsx
  src/components/TripDetailComponents.test.tsx` — 2 файла / 26 тестов, все passed;
  `npx vitest run` (весь набор) — 181 файл / 1396 тестов, все passed, exit 0
  (в логе безобидный `AbortError` от happy-dom teardown, на результат не влияет).
  Полный `npm run lint` по указанию владельца НЕ запускался; коммит НЕ делался.
- Ограничение честно: числового pixel-diff по открытым модалкам нет — гейт пока
  умеет только базовый экран, роли добавлены «на вырост». Фактическое совпадение
  обеспечено переносом классов/структуры и computed-значений макета в CSS, но
  замером 0 diff на 375/390/430 это пока НЕ подтверждено.

## Результаты (заполнить при закрытии)
