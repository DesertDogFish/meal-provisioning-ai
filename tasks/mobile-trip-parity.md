# Задача: мобильный прод — точный перенос дизайна походов из макетов

Status: IN_PROGRESS
Created: 2026-12-10
Closed:
Связано: `tasks/parity/README.md` (правила по одному экрану на задачу), карточки
`tasks/parity/m-*.md` и `tasks/parity/modal-*.md`, макеты `provisions/design-lab/`
(коммит `ef2b28a6`), [recipe-categories-marketplace.md](recipe-categories-marketplace.md).

## Цель

Сделать мобильную версию прода **pixel-parity** с макетами: от списка и создания похода
до всех экранов похода и всех окон/модалок. Не «похоже», а ровно та же разметка, классы,
токены, отступы, радиусы, состояния и поведение.

Порядок по просьбе владельца — **походы и всё, что внутри них**; каталог блюд/категории
и экран синхронизации — отдельными задачами после этого.

## Источники правды

- `provisions/design-lab/m-trips.html` — список, фильтры, создание похода.
- `provisions/design-lab/trip2.html` — все stage похода: меню, состав, магазин, чеки, итог,
  модалки и нижние листы.
- Спецификации по элементам: `tasks/parity/m-trips.md`, `m-trip-menu.md`,
  `m-trip-sostav.md`, `m-trip-shop.md`, `m-trip-checks.md`, `m-trip-itog.md`,
  `modal-new-trip.md`, `modal-edit-trip.md`, `modal-add-meal.md`, `modal-add-product.md`,
  `modal-composition.md`, `modal-pick-product.md`, `m-sheet-*.md`, `m-datepicker.md`,
  `m-picker-date.md`, `modal-mark-all.md`, `menu-share-pdf.md`, `m-more.md`, `m-settings.md`.
- Правила сборки из `tasks/parity/README.md`: один экран/модалка = одна задача-карточка;
  монолит удаляется целиком и собирается заново; ни один файл > 300 строк, контейнер < 120;
  чего нет в макете — удаляется и записывается в «Удалено (на ревью)».

## Ключевые решения, уже принятые по макету

- Шапка мобильная: отступ сверху **фиксированный 28 px, без `env(safe-area-inset-top)`**;
  по краям 10 px; стекло `--bg-1` 34% + blur 14. Не добавлять `safe-area-inset-left/right` —
  в Capacitor полоса уедет влево.
- Общий фон-арт `body::after` — тот же, что в блюдах; в полосах ярче, к центру спад.
- Док внизу: `--bg-1` 28% + blur 12; фон виден, кнопки читаются.
- Кнопки в шапке — `.icon-btn`: прозрачные, 44×44, `--text-2`, hover `--accent`; три точки
  прижаты к правому краю (`topbar-row { width:100% }`).
- Поиск липнет под шапкой (`top: 81px`), стеклянный, инпут прозрачный.
- Модалки на мобильном — нижние листы на 390 px, скругление сверху 18, не центрированные
  веб-диалоги.
- Состав: чекбоксы как в магазине (`.cb`), количество кнопкой → инпут → коммит на `focusout`.
- Магазин: кнопки «Добавить продукт» в tools нет.

## Подзадачи (10)

- [x] 1. **Инвентарь и ревизия.** Свести все мобильные экраны и модальные окна в таблицу
  «макет → прод-файл → карточка parity → статус». Отметить уже сделанные и требующие
  переделки под обновлённый макет. Приёмка: таблица в Заметках, каждому пункту есть карточка.
- [x] 2. **Оболочка.** Перенести mobile-shell: topbar/dock/арт/фон/кнопки/стейты. Файлы:
  `src/styles/trip-mobile-shell.css` (новый, импорт последним в `src/index.css`),
  `src/components/TripActions.tsx` (заголовок + класс kebab), `src/pages/trip/TripDetailBody.tsx`
  (`data-trip-shell="mobile"`). Шапка 28 px без safe-area, стекло, док, поиск под шапкой.
  Приёмка: `typecheck:all` OK; `build` OK (3330 модулей, 1.85 s); таргетные тесты
  `TripDetailPage.headerGlass` + `TripsPage.cacheFirst` — 2 файла, 4/4. Полный
  `full-diff --screen m-trip-menu` ещё красный (131 расхождение) — это оставшиеся шаги,
  не регрессия шага 2. Desktop и safe-area-left не тронуты.
- [x] 3. **Походы: список и создание.** `m-trips.html` + `modal-new-trip.md`: фильтры,
  карточки походов, пустое состояние, модалка создания. Сделано CSR-только в
  `src/styles/trip-mobile-shell.css` (шапка 28 px, прозрачная «+» 44×44, стеклянный поиск,
  TripForm — нижний лист 390 px). Приёмка: typecheck OK, build OK, 4/4 теста;
  `full-diff m-trips` — 21/21 роль сопоставлена, 8 расхождений: 7 — ширина −10 px от
  скроллбара в headless, 1 — намеренная прозрачная «+» вместо акцентной из старого макета.
- [x] 4. **Поход — Меню.** `m-trip-menu.md`: дни, приёмы, «Добавить блюдо», быстрые
  действия, шапка. Сделано CSS-only в `trip-mobile-shell.css`: строка блюда 68 px,
  сетка 64/1fr/44, отступы 12/16, шрифт 15, иконки удаления 44×44, кнопки добавления
  с пунктирной рамкой. Обновлён тест `TripDetailComponents.test.tsx` (h1 в мобильной шапке
  теперь ожидается). Приёмка: typecheck OK, build OK, 25/25 тестов в 2 файлах.
- [x] 5. **Поход — Состав.** `m-trip-sostav.md`: чекбоксы как в магазине, кнопка-количество
  с редактированием по клику и коммитом на blur, исключения. Сделано: `TripSostavRow.tsx`
  ( чекбокс `.cb`, строка 57 px, qty button→input с локальным состоянием) и CSS в
  `trip-mobile-shell.css`. Приёмка: typecheck OK, build OK, 22/22 теста.
  **Не сделано:** связь qty с объёмом закупки/сервером — в `TripSostavRow` оставлен
  явный TODO; отдельная задача на мутацию данных.
- [x] 6. **Поход — Магазин.** `m-trip-shop.md`: чекбоксы, «Осталось N», «Отметить всё»,
  прогресс, количество, без кнопки «Добавить продукт» в tools. Сделано CSS-only в
  `trip-mobile-shell.css`: строки 57 px, qty справа, «куплено»-pill, tools 44 px,
  `MarkAllConfirmModal` — нижний лист. Приёмка: typecheck OK, build OK, 22/22 теста.
  Визуальный parity-замер не запускался — только код-ревью и сборка.
- [x] 7. **Поход — Чеки и Итог.** `m-trip-checks.md`, `m-trip-itog.md`, `modal-mark-all.md`,
  `menu-share-pdf.md`: ввод сумм, блокировка до конца закупки, итог, печать/поделиться.
  Приёмка: CSS для чеков/итога в `trip-mobile-shell.css`; исправлен хардкод
  «Куплено 0 из N» — теперь проп `boughtCount` из `d.checklistBought.size`.
  typecheck OK, build OK, 25/25 тестов. Визуальный parity-замер не запускался.
- [x] 8. **Все окна и модалки.** `modal-edit-trip`, `modal-add-meal`, `modal-add-product`,
  `modal-composition`, `modal-pick-product`, `m-datepicker`, `m-picker-date`, подтверждения
  удаления и прерывания. Сделано CSS-only в `trip-mobile-shell.css`: все `.modal` и
  `.modal-sheet` внутри мобильной страницы похода/списка — нижние листы 390 px с ручкой, head/body/foot по 16 px. Приёмка: typecheck OK, build OK, 37/37 теста в 3 файлах.
- [x] 9. **QA по макету.** Сравнение DOM/скринов 375/390/430, обе темы, reduced-motion,
  отсутствие горизонтального скролла, перекрытий dock/шапки. Playwright-замеры и скрины
  в `C:/Users/Oleg/AppData/Local/Temp/opencode/qa-mobile/` (9 комбинаций). Найдены и
  исправлены два расхождения с `trip2.html`: шапка была на 12 px ниже (`main` padding-top
  из fix7.css) и kebab 32×32 с рамкой — теперь 44×44, прозрачный, y=28. Итог: headY=0,
  shellY=0, kebab 44×44@y28 во всех 9 режимах; scrollW = clientW − 10 (скроллбар headless),
  горизонтального скролла нет; скрины показывают док внизу без перекрытия шапки.
  Capacitor WebView и реальные safe-area-инсеты не проверялись — только браузер.
- [ ] 10. **Гейты и тесты по процессу.** Критичные тесты (shell, qty, модалки) — сразу;
  остальное — отдельная задача на тесты после подтверждения владельцем (`skills/test-task.md`).
  Приёмка: `npm run lint`, `typecheck:all`, `test`, `build`, `check:coverage-include` с числами.

## Приёмка задачи

- Все экраны и окна из инвентаря (шаг 1) работают и совпадают с макетами по разметке,
  цветам, размерам и поведению.
- Ни одного веб-стиля в мобильном: центрированных модалок, рамок у иконок, скролла внутри
  `.phone`, `safe-area-inset-left`.
- Десктопная версия не изменена; мобильное приложение в соседнем репозитории не тронуто без
  просьбы владельца.

## Заметки

### Инвентарь (шаг 1, по состоянию карточек parity на 10.12.2026)

| Экран/окно | Карточка | Статус | Что делать |
|---|---|---|---|
| Походы: список/создание | `m-trips.md`, `modal-new-trip.md` | READY/отчёт, DONE | ревизия под обновлённый макет |
| Поход: меню | `m-trip-menu.md` | нет статуса | собрать/проверить |
| Поход: состав | `m-trip-sostav.md`, `modal-composition*.md` | DONE / IN_PROGRESS | ревизия чекбоксов и qty |
| Поход: магазин | `m-trip-shop.md`, `modal-add-product.md` | DONE | убрать кнопку в tools, ревизия |
| Поход: чеки | `m-trip-checks.md`, `modal-mark-all.md` | DONE / нет статуса | ревизия |
| Поход: итог | `m-trip-itog.md`, `menu-share-pdf.md` | IN_REVIEW / нет статуса | ревизия |
| Добавление блюда | `m-sheet-add-meal.md`, `modal-add-meal.md`, `m-add-meal-sheet.md` | READY/отчёт, IN_REVIEW, DONE | ревизия нижнего листа |
| Выбор продукта | `m-sheet-pick-product.md`, `modal-pick-product.md` | IN_REVIEW | ревизия |
| Состав блюда | `m-sheet-composition.md`, `m-composition-sheet.md` | READY/отчёт, DONE | ревизия |
| Даты | `m-datepicker.md`, `m-picker-date.md` | DONE, READY/отчёт | ревизия |
| Редактирование/удаление похода | `modal-edit-trip.md` | DONE | ревизия |
| Оболочка | `m-more.md`, `m-settings.md` | IN_REVIEW, PARTIAL | ревизия |

- [BOARD] Нужна карточка «Мобильный прод: походы по макетам» (Todo → In Progress → Review);
  файл — `tasks/mobile-trip-parity.md`. Дочерние карточки — по экранам/модалкам из инвентаря.
- Старые замеры в `tasks/parity/m-trip-menu.md` (topbar 113 px, `env(safe-area-inset-top)`)
  **устарели**: владелец решил фиксированные 28 px сверху без safe-area. При ревизии
  ориентироваться на обновлённый макет, а не на старый отчёт.
- По правилу больших задач: после подтверждения владельца код пишется по шагам, каждый шаг — отдельный коммит.
- Тестовая задача создаётся только после приёмки владельцем; критичные тесты — в шагах 2/5/8.
- Макеты закоммичены в `ef2b28a6`; исходник для переноса — этот коммит.
- QA sha: `2c5dfed6`, `6d0a23ba`, `405f1888`, `5d30197c`, `ce315258`, `c706dc2e`, `71082a02`
  (шаги 2–8); баг сьюта починен в `3c7b50ef` (пачка `tasks/bugs-composition-offline.md`).
- Полный `npm run test` до правки багов был красным: 7 падений в `useMealCompositionModal.offline`
  + 4 в `tripLoader*`. После фиксов — 180 файлов / 1392 теста зелёные.
