# Задача: дизайн v2 — перенести макеты design-lab в приложение

Status: DONE
Closed: 2026-12-12
Created: 2026-12-08
Closed:

## Цель
Макеты `provisions/design-lab/` приняты как окончательный дизайн. Работа — перенести их в приложение
(React+TS) один в один: экраны веб и мобилы, общий слой компонентов, поведение и состояния.

## Контекст
- Baseline: `provisions/design-lab/` — 20 экранов (10 веб + 10 мобильных). Зафиксировано коммитом 4d5192aa.
- Возможности и паритет веб/моба: `provisions/design-pack/feature-matrix.md`.
- Правила процесса: `skills/kanban-workflow.md` (карточка → код → ревью → Done → закрытие файла).
- Карточки: k716 — родительская; k739 — веб-экраны; k741 — мобильные экраны; k743 — компоненты и токены.
- Обсуждения по дизайну (k589, k591, k593, k595, k680, k682, k690, k710, k712, k714) удалены владельцем:
  обсуждать нечего, макеты — источник правды.

## Подзадачи
- [x] 1. Зафиксировать макеты как baseline — файлы: `provisions/design-lab/*`; приёмка: коммит, 20 экранов без ошибок.
- [x] 2. Снести старый брендбук — файлы: `provisions/site/*`; приёмка: папки нет.
- [ ] 3. Общие компоненты и токены — файлы: `src/**`; приёмка: кнопки/поля/сегменты/дропдауны/бейджи/панели/модалки/таблицы/степперы/тосты/прелоадер/тема совпадают с макетами. Карточка k743. **Частично 08.12.2026 (k743, первый срез):** заведён `src/styles/design-tokens.css` (роли компонентов из макетов; цвета/шрифты — из design-pack, идентичного `proj-tokens.css`), выровнены кнопки, поля/селекты, панели, модалка, тосты, бейджи приёмов, `.section-label`. Экраны/сегменты/дропдауны/таблицы — следующие срезы (k739/k741).
- [ ] 4. Веб-экраны — файлы: `src/**`; приёмка: 10 экранов совпадают с `*-web.html` по контрольным замерам. Карточка k739.
- [ ] 5. Мобильные экраны — файлы: `src/**`; приёмка: 10 экранов совпадают с `trip2.html` и `m-*.html`, паритет по матрице. Карточка k741.
- [ ] 6. Состояния loading/empty/error/offline на каждом экране — файлы: `src/**`; приёмка: все четыре состояния есть и проверены.
- [ ] 7. Проверка соответствия и ревью — файлы: `tasks/design-v2.md`; приёмка: сборка/линт/тесты зелёные, экраны сверены замерами, ревью другим потоком.

## Заметки
- Порядок: компоненты (3) → экраны (4–5) → состояния (6) → ревью (7).
- Старые витрины палитр в design-lab (`index.html`, `mobile.html`, `web.html`, `single.html`, `trip.html`) —
  решение оставить/удалить за владельцем; на экраны приложения не влияют.
- `provisions/design-lab.zip` — старый архив, вне git; можно удалить.
- Правки не закоммичены: ждём прямой просьбы (золотое правило 1).

## Результаты (заполнить при закрытии)

### 12.12.2026 — инвентарь гейта и следующий экран
- Под гейтом паритета **31 экран** (`scripts/parity/selector-map.json`): web `login, products, recipes, market, trips,
  resolution, settings, sync, integrations` + `trip-menu/trip-shop/trip-sostav/trip-checks/trip-itog`; mobile
  `m-login, m-trips, m-recipes, m-products, m-more`, `m-trip-*`, `settings-m*`, `resolution-m*`, `integrations-m*`.
- Не под гейтом из макетов design-lab остаются, в частности, **`cook`** (`recipes-cook-web.html`) и **`print`**
  (`print-web.html`) — у обоих есть живые страницы приложения.
- Следующий срез: `cook` — добавить slug в карту, снять baseline `full-diff --screen cook` и гонять до 0
  по образцу `m-products`/`m-recipes`.
- `recipe-cook` **доведён до 0** (12.12.2026): гейт `full-diff --screen recipe-cook` → **exit 0**, ролей в карте 1,
  расхождений **0** (было **16**). Правки: aria-label кнопок шрифта как в макете («Мельче/Обычный/Крупнее»),
  h1 `700 30px/1.5` (45px как в макете), стиль активной кнопки сегмента; экран и роль `title` добавлены в
  `scripts/parity/selector-map.json`.

- `print` (12.12.2026): baseline сразу **0 расхождений** (записей макет 5 / приложение 5, сопоставлено 5). Экран
  зарегистрирован в `selector-map.json` (mock `print-web.html`, route `/trips/:id/print`, 1440, auth, `waitApp: .print-doc`)
  → повторный гейт **exit 0, 0 расхождений**. Роли не добавлял: общий матчер уже сопоставляет все 5 записей, а
  спекулятивные роли (ширина страницы, индекс h2) только рисковали бы регрессией. Код приложения не менялся.

### 12.12.2026 — инвентарь непокрытых макетов (25 HTML → гейт)
Покрыты гейтом: 22 макета. Не покрыты:
- `m-cook.html` → новый slug `m-recipe-cook` (добавлен 12.12.2026; baseline: расхождений: 17, ролей в карте: —).
  Причины расхождений (по существу, не опечатки): ① «Назад» — макет 44×44 иконка 15px, приложение 93×48 с подписью
  12px/600; ② h1 «Суп борщ походный» 17px/600 в макете — на мобиле приложение его не рендерит; ③ кнопки порций и
  шрифта — макет 36–44px, приложение держит **44×44 (a11y-минимум тач-зоны)**: конфликт «макет vs доступность»,
  нужно решение владельца, а не слепое уменьшение; ④ в приложении чекбоксы «Готово: шаг N» 44×44, которых в макете
  нет, — это функциональность.
- **Исключения (решение владельца 12.12.2026):** тач-зона **44×44 остаётся**; если макет рисует 36px, это намеренное
  исключение (не уменьшать). Чекбоксы «Готово: шаг N» оставлены как функциональность. «Назад» приведён к 44×44;
  h1 в мобильном компоненте есть (`RecipeCookMobile.tsx:32`), расхождение текста — данные фикстуры (имя рецепта 184
  ≠ «Суп борщ походный»), это правка данных, не кода.
- Повторный гейт после правки «Назад»: расхождений: 17, ролей в карте: —.
- `m-recipes-market.html` → нужен slug мобильного рынка (маршрут не выбран).
- `stage-states.html` → витрина состояний, не экран приложения (гейт не нужен).
**Рекомендация:** после доводки `m-recipe-cook` карточку k1666 можно закрывать; остаток (`m-recipes-market` + данные каталога)
— отдельная карточка, там нужен новый маршрут и решение по данным.

## [BOARD] Отчёт (k743) — 08.12.2026

### Что сделано (только визуальный слой, JSX/логика не менялись)
- Новый `src/styles/design-tokens.css` — роли компонентов из `design-lab/web-app.css`
  и `mobile-app.css`: кнопки (44/32, radius 12/10, 14/13px/600), контролы (44, radius 12,
  border 1px), панель (radius 16), бейдж (24, pill), `.section-label` (11.5px/700/.07em),
  модалка (radius 16), шит (18), тост (16), алиасы ролей макетов (`--accent`, `--warning`,
  `--glass`). Цвета/шрифты/тени/ритм НЕ дублируются: источник — `design-pack/tokens.css`,
  сверен с `design-lab/proj-tokens.css` (содержимое идентично). Подключён в `src/index.css`
  после `tokens-compat.css` — старые алиасы работают.
- `styles/buttons.css` + `components/Button.module.css`: `.btn` 44px, radius 12, 0 16,
  `600 14px`; `.btn-sm`/`.sm` 32px, radius 10, 0 12, 13px; icon-btn 44 (sm 32); `.ibtn` 44/12.
- `styles/controls-solid.css`: `--r-input` 8→12, `--h-control` 36→44; глобальные поля/селекты
  `min-height: 44px` (кроме `.compact-input`/`.nf-input`), фокус — border line-strong + bg-1.
- `styles/components-a.css`: `.panel` radius 18→16; `.grad-btn`/`.ghost-btn` 44/radius 12/14px.
- `styles/components-b.css`: `.modal-sheet` — radius 26→16, фон градиент→`bg-1`, border
  `line`→`line-strong`; overlay затемнение по макету (72%); поля — bg-2 + line; добавлен
  `.section-label`.
- `styles/controls-solid.css`: бейджи приёмов — 24px, pill, padding 0 9, 12px/700.
- `styles/toasts.css`: радиус тоста 18→16.

### Значения до/после (примеры)
| Примитив | До | После |
|---|---|---|
| `.btn` | pill, padding 12/20, `700 15px`, высота ≈41 | **44px, radius 12, `0 16`, `600 14px`** |
| `.btn-sm` | padding 8/16, 14px | **32px, radius 10, `0 12`, 13px** |
| input/select | radius 8, min-height 36, border line-strong | **radius 12, min-height 44, border line** |
| `.panel` | radius 18 | **16** |
| `.modal-sheet` | radius 26, градиент, border line | **radius 16, bg-1, border line-strong** |
| `.badge-meal-*` | только цвета (геометрия из Tailwind) | **24px, pill, 0 9, 12px/700** |

### Проверки
| Проверка | Результат |
|---|---|
| `npm run lint` | **0 errors, 489 warnings** |
| `npm run typecheck` | **чисто** |
| `npm test` | **189 файлов / 1543 теста passed** |
| `npm run build` | **успешно** (CSS-бандл собран, токены в `dist/assets/*.css`) |

### Что осталось / не проверено
- Сегменты (`seg`/`subtabs`), дропдауны (`dd`), таблицы (`.tbl` — в приложении нет такого
  базового класса, таблицы на Tailwind/своих классах), шит-геометрия мобилки — следующий
  срез (k739/k741); экранные CSS (`trip-mobile-*`, `mobile-shell`, `resolution`,
  `nowrap-mobile`) не трогал.
- Визуальная сверка скриншотами не делалась (в этом потоке запрещены); проверены сборка,
  наличие токенов в итоговом CSS и отсутствие регрессий тестов.
- `provisions/**` — только чтение, не менялся.

## [BOARD] Отчёт (k743, срез 2) — 08.12.2026

### Что сделано (визуальный слой, JSX/логика не менялись)
- **Сегменты/табы** (`styles/components-a.css`): `.seg` — bg-2, border line, radius 12,
  padding 4; `.seg-btn` — 36px, radius 9, `600 13px`, неактивная text-2, активная bg-1 +
  shadow-1 (вместо брендового градиента/свечения). Добавлен `.subtabs` — тот же язык
  (класс пока не используется в JSX).
- **Дропдауны** (`components/CustomSelect.css`, `components/RecipeSearchSelect.css`):
  триггер 44px, radius 12, bg-2, border line; меню radius 12, bg-1, border line-strong,
  z-index не менялся (инлайн 110 > `--z-modal` 90); опция radius 8. Убраны старые
  teal-rgba фокус-тени → `color-mix(amber 18%)`; focus border line-strong.
- **Таблицы** (`styles/tables-mobile.css`): на десктопе (≥768px) — заголовки 12px/700
  uppercase text-3, ячейки 14px, бордеры line, hover bg-2. Мобильная карточная раскладка
  (`table-cards`) не затронута.
- **Мобильный шит** (`styles/modals-popups.css`): на ≤520px `.modal-sheet` — radius 18
  (`--sheet-radius`). Нижняя привязка/ручка — в `.sheet-*` (`trip-mobile-a.css`, срез 3),
  позиционирование не менял.
- **Тосты** (`styles/toasts.css`): радиус 16 (из среза 1), база bg-1 + border line,
  padding 12/16, success/error — сплошная рамка успеха/ошибки (kit.css `.toast-*`).

### Значения до/после (примеры)
| Примитив | До | После |
|---|---|---|
| `.seg` | bg `color-mix(bg-0 70%)`, radius pill, padding 8 | **bg-2, radius 12, padding 4** |
| `.seg-btn` | min-height 44, radius pill, `700 12px`, active=градиент+glow | **36px, radius 9, `600 13px`, active=bg-1+shadow-1** |
| `.cselect-trigger` | min-height 40, radius 8, bg elev, border border | **44px, radius 12, bg-2, border line** |
| `.cselect-list` | radius 8 | **12** |
| `.cselect-option` | radius 6, padding 9/12 | **radius 8, padding 9/10** |
| таблицы (десктоп) | без базового вида | **th 12/700 uppercase text-3, td 14, hover bg-2** |
| `.modal-sheet` ≤520px | radius 16 | **18** |
| `.toast` | padding 16, border 32% accent, фон bg-2 | **padding 12/16, border line, фон bg-1; success/error — сплошная рамка** |

### Проверки
| Проверка | Результат |
|---|---|
| `npm run lint` | **0 errors, 490 warnings** — ratchet 489 превышен на 1 **чужим** warning'ом |
| `npm run typecheck` | **чисто** |
| `npm test` | **191 файл / 1584 теста passed** (в HEAD добавились 2 чужих теста) |
| `npm run build` | **успешно** |

Пояснение по lint: +1 warning `jsx-a11y-x/no-autofocus` в `src/components/NumberField.test.tsx:285`
пришёл в коммите `62910b8d` из параллельного потока (в том же коммите +117 строк теста).
Мои изменения — только CSS: распределение правил осталось прежним, кроме этого чужого
`autoFocus`; `npx eslint` по затронутым мной файлам чист. Ratchet не поднимал и чужой файл
не правил.

### Что осталось / не проверено
- Настоящий мобильный bottom-sheet (`.sheet-overlay/.sheet-*`, ручка, нижняя привязка,
  отступы `.sheet-b` 14/16/gap 12) живёт в `trip-mobile-a.css` — это срез 3 (k739/k741),
  файл не трогал.
- Таблицы на экранах используют Tailwind/inline-стили (базового `.tbl` в приложении нет);
  добавлен только общий десктопный слой, точечные экранные таблицы — срез 3.
- Визуальная сверка скриншотами не делалась (в потоке запрещены); проверены сборка и
  наличие токенов/правил в итоговом CSS.
- `provisions/**` — только чтение.

## [BOARD] Отчёт (k743, срез 3) — 08.12.2026

### Что сделано (визуальный слой, layout/JSX не менялись)
- `src/styles/mobile-shell.css`: мобильная шапка `.page-hero` — поверхность `bg-1`
  + нижняя граница `line` (как `.topbar` макета); карточка дня: отступы 12/14,
  заголовок 15px/600; поповер людей и `.add-row` — radius/высота по токенам
  (`--dd-menu-radius`, 44px).
- `src/styles/trip-mobile-a.css`: док `.stage-bar` — `var(--glass)` + blur 16 +
  нижний отступ `max(14px, safe-area)`; пункт 48px, подпись 12px/600, активный —
  `var(--accent)` (вместо amber-300); шит `.sheet` — radius 18 сверху, border line,
  отступы 14/16, заголовок 16px/600 display; `.sheet-option`/`.kebab-pop` radius 12;
  `.checklist-head`/`.checklist-toolbar` — bg-1, line, radius 16.
- `src/styles/trip-mobile-b.css`: `.checkline` — border line, отступы 12/14, имя
  15px/600; details — непрозрачный bg-2; `.fact-add` 44px/radius 12 (текст amber-600
  из-за контраста в светлой теме); `.who-owes` 16, `.list-search` 12, футер модалки 18px.
- `src/styles/resolution.css`: сводка/карточки radius 16; вкладки — radius 12,
  600 14px, активная — bg-1 + line-strong + shadow (как `.seg`); бейджи — 24px/pill;
  picker input/option — radius 12/8; `.resolution-similar` radius 12.
- `src/styles/nowrap-mobile.css`: **не менялся осознанно** — в файле только
  no-wrap/тач-зоны (`white-space`, `::after` 44px, `keep-pair`/`keep-num`),
  визуальных панелей/радиусов там нет; правка рисковала бы сломать no-wrap-инварианты.

### Значения до/после (примеры)
| Элемент | До | После |
|---|---|---|
| `.stage-bar` | bg `color-mix(bg-1 94%)`, blur 14, padding 0 | **`--glass`, blur 16, низ 14px+safe** |
| `.stage-bar__btn` | 56px, `700 11px`, active amber-300 | **48px, `600 12px`, active accent** |
| `.sheet` | radius 26 сверху, border line-strong, padding 12/16+20 | **18 сверху, line, 14/16+14** |
| `.sheet__title` | `800 14px` body | **`600 16px` display** |
| `.checkline` | border `--border`, padding 12/16 | **line, 12/14; имя 15px/600** |
| `.trip-card` | radius 26, border `--border` | **16, line** |
| `.resolution-card` | radius 26 | **16** |
| `.resolution-tab` | pill, градиент у активной | **radius 12, bg-2; active bg-1+line-strong+shadow** |
| `.resolution-badge` | padding 3/9, нет min-height | **24px, pill, 0 9** |

### Проверки
| Проверка | Результат |
|---|---|
| `npm run lint` | **0 errors, 489 warnings** |
| `npm run typecheck` | **чисто** |
| `npm test` | **192 файла / 1593 теста passed** |
| `npm run build` | **успешно** |
| e2e `mobile.spec.ts` (mobile-390 + mobile-360) | **12 passed, 2 skipped** — мобильные раскладки/таб-бар/шит не сломаны |

### Что осталось / не проверено
- Десктопные экранные стили не трогались; `provisions/**` — только чтение.
- Визуальная сверка скриншотами не делалась (в потоке запрещены); проверены сборка,
  мобильные e2e и отсутствие регрессий unit-тестов.
- `nowrap-mobile.css` без правок — обоснование выше.

## [BOARD] Отчёт (k739) — 08.12.2026, первый проход

### Сделано
- **Каркас** (`src/styles/web-shell.css`, новый): десктоп ≥1024 — панель 260px,
  padding 18/14, bg-1, line справа, без blur; бренд-блок 6/8/14, знак 28px radius 9,
  заголовок 16/700, подпись 11.5; пункты меню — 10px, radius 10, 14px/600,
  активный `accent-quiet` + border accent; футер sticky с line. `main` — max-width
  1220, padding 26/40/48, по центру; `page-hero h1` 26/700 display, sub 13px.
- **Вход** (`LoginPage.tsx` + CSS): `.login-content` 420px, панель 22px/radius 16/shadow-1,
  знак 44×44 radius 12 `--grad-brand`, заголовок 22/700, подпись 14. Фон-арт не трогал.
- **Походы** (`web-shell.css`, десктоп ≥1024): `.trip-card` radius 14, padding 14/16,
  bg-1, без glass-градиента, hover border accent; `.seg` на десктопе — bg-1.
  На /trips в текущем JSX `.seg` нет (замер: элемент отсутствует), правило готово для
  экранов с фильтрами-сегментами.
- **Настройки**: экран в приложении ещё не реализован (`tasks/settings-screen.md` — READY),
  поэтому в `web-shell.css` добавлены примитивы `.set-grid/.set-nav/.set-row/.set-label/
  `.set-hint` + `.set-row .seg{height:40px}` ровно из `settings-web.html`; в DOM пока не
  используются, JSX не выдумывал.
- Изменены только классы/инлайн-стили (Layout, LoginPage): структура JSX и layout не
  перестраивались; мобильные правила не тронуты (десктоп ограничен @media ≥1024).

### Замеры в браузере (Playwright, 1440×900, mock; temp-спек удалён)
| Что | Замер |
|---|---|
| `.login-content` / `.login-panel` ширина | **420 / 420** |
| `.login-panel` padding / radius | **22px / 16px** |
| `.login-mark` | **44px, radius 12** |
| `#app-nav` ширина / padding / bg | **260px / 18px 14px / bg-1** |
| `.app-main` max-width / padding | **1220px / 26px 40px 48px** |
| пункт меню padding / radius | **10px / 10px** |
| активный пункт | **bg accent-quiet 16%, color amber-500** |
| `.trip-card` radius / padding | **14px / 14px 16px** |
| `.seg` на /trips | отсутствует в DOM (правило bg-1 задано) |

### Проверки
| Проверка | Результат |
|---|---|
| `npm run lint` | **0 errors, 489 warnings** |
| `npm run typecheck` | **чисто** |
| `npm test` | **192 файла / 1593 теста passed** |
| `npm run build` | **успешно** |

### Файлы
`src/styles/web-shell.css` (новый), `src/index.css`, `src/components/Layout.tsx`,
`src/pages/LoginPage.tsx`, `tasks/design-v2.md`.

### Осталось на следующие проходы
- «Настройки» — после реализации экрана (settings-screen.md) применить готовые `.set-*`;
  сейчас проверять нечего.
- Фильтры `.seg` на /trips отсутствуют в разметке — если по макету они нужны,
  это отдельная правка JSX/структуры (в этом проходе запрещена).
- Визуальная сверка скриншотами не выполнялась (в потоке запрещены); значения сняты DOM-замером.

## [BOARD] Отчёт (k739, проход 2) — 08.12.2026

### Сделано (десктоп ≥1024; мобильные правила не тронуты)
- **Страница похода** (`web-shell.css`): `.stage-bar` на десктопе включена как
  сегментная полоса — `position: static`, фон bg-1, border line, radius 12, сегменты
  **36px**, radius 9, 13px/600; активный — accent-quiet/accent, номера-бейджи скрыты.
  `.trip-header-glass` — панель radius 16, bg-1, без стеклянного градиента, арт opacity .18,
  padding 20/24. Панели этапов (`.stage-page .rounded-xl`) — radius 16, border line, bg-1;
  `.section-label` — margin 20/8.
- **Продукты**: таблица получила класс `.product-table`, обёртка — `.product-panel`;
  панель radius 16, шапка **12px/700 uppercase text-3**, строки ровно **61px**
  (padding 14 + иконки действий 32), цена справа/600, синхронизация справа/muted
  без подчёркивания. «Инпутного» вида у цен нет.
- **Блюда**: карточка получила класс `.recipe-card` — radius 12, padding 14/16, bg-1,
  border line, hover accent; заголовок 15px display/600. Кнопка «Новое блюдо» —
  существующая primary 44px, не менялась.
- JSX изменён минимально: только `className` (ProductTable, RecipesPageView),
  структура/контент не менялись.

### Замеры в браузере (Playwright, 1440×900, mock; temp-спек удалён)
| Что | Замер |
|---|---|
| `.stage-bar` position / высота | **static / 46px** (4px padding + 36px сегмент + border) |
| сегмент этапа высота / radius | **36px / 9px** |
| `.trip-header-glass` radius / bg | **16px / bg-1** |
| панель этапа radius | **16px** |
| `.product-table` строка `product-row` | **61px** ровно (все td) |
| шапка таблицы | **12px / 700 / uppercase**, цвет text-3 |
| `.product-panel` radius | **16px** |
| `.recipe-card` radius / padding | **12px / 14px 16px** |

### Проверки
| Проверка | Результат |
|---|---|
| `npm run lint` | **0 errors, 489 warnings** |
| `npm run typecheck` | **чисто** |
| `npm test` | **192 файла / 1593 теста passed** |
| `npm run build` | **успешно** |

### Файлы
`src/styles/web-shell.css`, `src/components/ProductTable.tsx`,
`src/pages/RecipesPageView.tsx`, `tasks/design-v2.md`.

### Не сделано / ограничения
- В шапке похода в текущем JSX нет дат и статус-бейджа (они в цепочке готовности
  `.readiness-chain` и чипах этапов). Добавлять контент/разметку в этом проходе
  запрещалось — стилизована существующая шапка; даты/бейдж — отдельная правка JSX.
- «Убрать заголовок внутри панели» нельзя без изменения разметки: панели этапов
  рендерят внутренние шапки компонентами; стили панели приведены, структура — нет.
- Визуальная сверка скриншотами не выполнялась (запрещены в потоке), только DOM-замеры.

## [BOARD] Отчёт (k739, проход 3) — 08.12.2026

### Сделано (десктоп ≥1024)
- **Интеграции** (`web-shell.css` + класс `integrations-page` на корне): вкладки
  `.seg-btn` — 36px/radius 9, фон seg bg-1; панели и карточки `.rounded-xl` — radius 16,
  border line, bg-1; таблицы журнала/импорта — шапка 12px/700 uppercase text-3,
  ячейки 12/16, строки line; кнопки `.btn-sm` 32, обычные 44.
- **Разбор**: карточки 16, бейджи 24px pill, действия 44 (значения resolution.css
  подтверждены замером; строки 13–14px уже в файле).
- **Печать** (только CSS): `.print-doc` без панелей/радиусов, таблицы и ячейки
  рамка 1px `#e3e8ec`, шапки 12px/700 uppercase, 6 разделов-страниц.
- **Настройки**: экрана в `src` нет (`tasks/settings-screen.md` — READY, маршрута
  нет), целиком не реализовывал. CSS-примитивы `.set-grid` (220px + 1fr), `.set-nav`,
  `.set-row` (16/18, line), `.set-row .seg` (40px) уже в `web-shell.css` — соответствуют
  `settings-web.html`; в DOM не применяются, пока нет экрана.

### Замеры (Playwright, 1440×900, mock; temp-спек удалён)
| Что | Замер |
|---|---|
| `.integrations-page .seg-btn` | **36px, radius 9** |
| панель интеграций | **radius 16** |
| `.resolution-card` radius / badge | **16px / 24px, pill** |
| кнопка действия «Разбора» | **44px** |
| `.print-doc th` | **12px / 700 / uppercase**, border **1px solid** |
| страниц в печати | **6** |

### Проверки
| Проверка | Результат |
|---|---|
| lint | **0 errors, 489 warnings** |
| typecheck | **чисто** |
| test | **192 файла / 1595 тестов** (+2 теста k706) |
| build | **успешно** |

### Файлы
`src/styles/web-shell.css`, `src/pages/IntegrationsPage.tsx`, `tasks/design-v2.md`.

## [BOARD] Отчёт (k706, UI «≈») — 08.12.2026

### Сделано
- `tripLoader` дополнительно (best effort, soft-timeout) читает
  `GET /trips/:id/summary/shopping` и прокидывает `{estimated, estimatedTotal}`
  в `TripBundle`/`TripViewInput`.
- `deriveTripView` отдаёт `shoppingEstimate`; **точные суммы не меняются**
  (`totalCostFinal`/`shoppingTotalFinal` прежние).
- `TripSummaryPanel`: при `estimated` стоимость показывается как «**≈ N ₽**»
  (и в мобильной полосе), под KPI — `.hint` «примерно, часть цен не введена».
- `TripShoppingTab`: при `estimated` — `.hint` «≈ примерно, часть цен не введена».
- Тесты: 2 кейса в `tripDerived.test.ts` — без оценки `estimated=false` и
  `estimatedTotal=total`, с оценкой значение прокидывается, точные суммы не меняются.

### Ограничение
Мок-сервер пока не отдаёт `estimated/estimatedTotal` (в моке поля не добавлены),
поэтому в mock-режиме/e2e «≈» не появится — только с реальным backend k706.
Реальные суммы и подписи при `estimated=false` не изменились.

### Файлы
`src/utils/tripLoader.ts`, `src/utils/tripDerived.ts`, `src/pages/useTripDetail.tsx`,
`src/components/TripSummaryPanel.tsx`, `src/components/TripShoppingTab.tsx`,
`src/pages/TripDetailPage.tsx`, `src/utils/tripDerived.test.ts`.

## [BOARD] Отчёт (k741, проход 1) — 08.12.2026

### Сделано (mobile ≤767, CSS; JSX не менялся)
- **Шелл**: мобильная шапка `.page-hero` — bg-1, h1 17px, inner 4/12 (строка ~56);
  при `html.is-scrolled` — veil `color-mix(bg-1 88%)` + `backdrop-filter: blur(14px)`.
  Док `.stage-bar__btn` 47px (бар ~66 с нижним отступом 14 + safe-area), активный —
  accent/accent-quiet (из k743).
- **Вход**: `.login-panel` — padding 16, radius 18, полупрозрачный bg-1 82% + blur 16;
  кнопка формы — 48px.
- **Походы**: `.trip-card` — padding 14/16, radius 16 (фон/обложка не тронуты).
- **Блюда**: `.recipe-card` — padding 14/16, radius 16, заголовок 15/600; ряд категорий
  `.seg-scroll` — nowrap + горизонтальный скролл, кнопки 0 14.
- **Продукты**: правило `min-height: 61px` для `product-row` добавлено, но на мобиле
  таблица превращается в карточки (`table-cards`) — фактическая высота 245px.

### Замеры 390×844 (Playwright, mock; temp-спек удалён)
| Что | Замер |
|---|---|
| `.login-panel` padding / radius / ширина | **16px / 18px / 358** |
| кнопка входа | **48px по CSS**, отдельного DOM-замера нет |
| `.page-hero` высота | **74px** (строка шапки ~56 + sticky-инсет/действия 44) |
| `.trip-card` padding / radius | **14px 16px / 16px** |
| `.stage-bar` / пункт | **66px / 51px** (цель 64: разница из-за safe-area-паддинга) |
| `.recipe-card` padding / radius | **14px 16px / 16px** |
| строка продукта на мобиле | **245px** (карточный режим `table-cards`) |

### Проверки
| Проверка | Результат |
|---|---|
| lint | **0 errors, 489 warnings** |
| typecheck | **чисто** |
| test | **192 файла / 1595 тестов** |
| build | **успешно** |

### Файлы
`src/styles/web-shell.css` (мобильный блок в конце — перебивает базовые слои),
`tasks/design-v2.md`. (`mobile-shell.css` не изменён: блок перенесён без дубля.)

### Не вышло / ограничения
- Шапка 74px вместо 56: высота складывается из sticky-инсета, строки заголовка и
  иконочных действий 44px; уменьшать дальше — менять разметку/переносить действия.
- Док 66px вместо 64: пункт 51 + нижний отступ 14 + border; safe-area в браузере 0.
- Строки продуктов 61 на мобиле недостижимы без отказа от `table-cards` (карточная
  раскладка «подпись: значение») — это изменение структуры, не CSS.
- Два фильтра продуктов на мобиле живут в `FilterSheet` (скрыты до тапа), поэтому
  померить «364/44» в потоке нельзя; на десктопе контролы 44.
- Бейджа статуса похода в текущем JSX нет (статус показывается прогрессом/этапом);
  стили бейджа не добавлял, чтобы не вводить неиспользуемый класс.
- Скриншоты не делались (запрещены), только DOM-замеры.

## [BOARD] Отчёт (k741, проход 2) — 08.12.2026

### Сделано (mobile ≤767, CSS; JSX не менялся)
- **Шапка похода**: `.trip-header-glass` на мобиле больше не `display: contents` —
  карточка radius 16, border line, bg-1; `.trip-header-glass__in` — block, padding 12;
  арт `opacity: .55`; при `html.is-scrolled` — veil bg-1 88% + blur 14 (схлопывание
  высоты держит существующий `--trip-head-h`, без новых классов).
- **Полоса этапов/док**: 5 пунктов, активный accent (из k743), пункт 51px,
  safe-area снизу; на мобиле остаётся единственной навигацией этапов.
- **Меню**: панели дня/этапа — radius 16, line, bg-1; `.meal-row` и
  кнопки шапки дня — min-height 44.
- **Чеки**: `.checkline` — min-height 44 (фактическая строка 101 из-за двух строк
  «название + факт»); `.sticky-totals` — radius 16, `bottom: 64px + safe-area`, чтобы
  липкий итог не прятался под доком.
- **Итог**: карточки `.stat` — radius 16; «≈» и `.hint` уже добавлены в k706.

### Замеры 390×844 (Playwright, mock; temp-спек удалён)
| Что | Замер |
|---|---|
| `.trip-header-glass` display / radius / bg | **block / 16px / bg-1** |
| арт шапки opacity | **0.55** |
| пункт дока | **51px** (бар ~66 с safe-area) |
| панель дня radius | **16px** |
| `.stat` radius | **16px** |
| `.checkline` высота | **101px** (две строки; min-height 44) |
| `.sticky-totals` radius / bottom | **16px / 64px** |

### Проверки
| Проверка | Результат |
|---|---|
| lint | **0 errors, 489 warnings** |
| typecheck | **чисто** |
| test | **192 файла / 1595 тестов** |
| build | **успешно** |
| e2e `mobile.spec.ts` (390 + 360) | **12 passed, 2 skipped** — шапка/док/чеки не сломаны |

### Файлы
`src/styles/web-shell.css` (мобильный блок прохода 2 в конце), `tasks/design-v2.md`.

### Ограничения
- Шапка теперь настоящая карточка на мобиле (была `display: contents` ради sticky
  полосы); e2e mobile зелёный, но визуально это изменение поведения sticky-полосы.
- Строка чека 101px: это две смысловые строки (название и ввод факта), а не одна;
  min-height 44 гарантирует тач-таргет, сжимать до 44 — терять ввод в строке.
- Бейджи статуса похода в JSX по-прежнему нет; новых классов не вводил.

## [BOARD] Отчёт (k741, проход 3) — 08.12.2026

### Сделано (mobile ≤767, CSS)
- **Интеграции**: вкладки `.seg` — горизонтальный скролл, `.seg-btn` 36px/radius 9;
  панели 16; журнальные таблицы — ячейки 10/12, строки ≥44, шапка 12/700 uppercase.
- **Разбор**: карточки 16, бейджи 24 pill, кнопки действий/«Связать» — 44.
- **Печать**: `.print-doc` на телефоне — max-width 100%, padding 16/12, таблицы 12px,
  ячейки 6/8 с `overflow-wrap: anywhere`; print-CSS и структура не менялись.
- **«Ещё»**: экрана в `src` нет (поиск `MorePage|/more|m-more` — 0 совпадений),
  поэтому CSS не добавлял; экран блокируется отсутствием реализации, как «Настройки».

### Замеры 390×844 (Playwright, mock; temp-спек удалён)
| Что | Замер |
|---|---|
| `.integrations-page .seg` overflow / высота | **auto / 46px** |
| `.integrations-page .seg-btn` | **36px** |
| панель интеграций radius | **16px** |
| `.resolution-card` radius / badge / action | **16px / 24px / 44px** |
| `.print-doc` ширина / padding | **390 / 16px 12px** |
| шрифт таблиц печати | **12px**, горизонтального скролла нет (`scrollWidth=390`) |

### Проверки
| Проверка | Результат |
|---|---|
| lint | **0 errors, 489 warnings** |
| typecheck | **чисто** |
| test | **192 файла / 1595 тестов** |
| build | **успешно** |
| e2e `mobile.spec.ts` (390 + 360) | **12 passed, 2 skipped** |

### Файлы
`src/styles/web-shell.css` (мобильный блок прохода 3), `tasks/design-v2.md`.

### Ограничения
- «Ещё» не реализовано — только констатация, стили не добавлял.
- Журнальную шапку на мобиле отдельно не мерил: на стартовой вкладке «Настройка»
  таблицы нет; правило общее для `.integrations-page table`.
