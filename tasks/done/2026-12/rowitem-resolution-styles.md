# Задача: стили .rowitem на экране разбора

Status: DONE
Closed: 2026-12-12
Created: 2026-12-12
Closed:
Источник: coder-a при правке гейта k1614 (12.12.2026).

## Симптом
На /resolution строка .rowitem получает браузерные умолчания: padding 0, font-size 16px, тогда как макет ждёт pad 12/20 и 14px. Причина: единственные правила .rowitem лежат в src/styles/recipes-web.css:42, а этот файл импортирует только RecipesWebView.tsx:6, не подключённый к маршруту.

## Подзадачи
- [x] 1. Перенести правила .rowitem (и .section-label для разбора) к владельцу экрана разбора (resolution.css), не ломая другие экраны.
- [x] 2. Прогнать гейт resolution: расхождения row по геометрии/шрифту должны уйти.
- [x] 3. Полный набор тестов + typecheck.

## Заметки
- Карточка: k1855

## Результаты (12.12.2026, coder-a)

### 1. Правила .rowitem и .section-label переехали к владельцу экрана

Добавлено в `src/styles/resolution.css` (в конец файла), со скоупом `.resolution-page`:
`.rowitem` (flex, gap 12, padding 12/20, border-bottom, font 14, min-height 52),
`.rowitem > div:first-child`, `.rowitem > .badge|button|a|.res-acts|.res-result`,
`.rowitem:last-child`, `:hover`, `b`, `small` (12/1.45, margin-top 2) и
`.section-label` (11.5/700, letter-spacing .07em, uppercase, --text-3, margin 20/0/8).

Значения сверены с макетом: `provisions/design-lab/web-app.css:87` (.rowitem) и `:79`
(.section-label).

**Почему копия, а не перенос:** `.rowitem` в `recipes-web.css:42` — ДРУГАЯ геометрия
(grid 1fr/auto/28px, pad 10/16, min-height 65) для экрана «Блюда»; перенос сломал бы его.
Остальные экраны уже скоупят так же: `.integrations-page`, `.trip-manual-modal`,
`[data-testid="trip-itog"]`. Проверено: гейт `--screen recipes` до и после — **24 расхождения
оба раза**, не изменился.

### 2. Гейт resolution: 5 → 4, `row` ушёл целиком

| роль | до | после |
|---|---|---|
| row | h 65→68; font 14px→16px; pad [12,20,12,20]→[0,0,0,0] | **совпал** |
| расхождений | 5 | **4** |

Остались (не про строку): `page` (сайдбар Layout), `head` h 65→63, `tabs` w 283→853
(6 табов против 2 в макете, k1697), `tab-first` color (text-1→text-2).

**Найденная по дороге причина 4 px:** при одинаковых pad/font/lh строка приложения была
69 против макетных 65. Оказалось — кнопки в `.res-acts`: 44 px против макетных 32
(12+44+12+1 = 69). Это ровно развилка 32/44, решённая владельцем (см. п.3).

### 3. Решение владельца 32/44: ВСЁ ПО МАКЕТУ — применено

Правило k1727 в `resolution.css` переписано: 44×44 теперь только в `@media (max-width: 767px)`
(WCAG 2.5.5 — грубая точность указателя, телефон). На вебе — макетные размеры:
`.subtabs button` = `--seg-btn-height` (36), `.rowitem .btn` = `--btn-height-sm` (32).

`e2e/resolution-measure.spec.ts` поправлен под решение, а не под старое требование:
порог зависит от ширины — `minTarget = vp.width <= 767 ? 44 : 32`. Прогон:
```
[390x844] buttons=18 min=44 smallest={"Назад",44,44} tooSmall=[]
[1440x900] buttons=35 min=32 smallest={"Создать продукт",136,32} tooSmall=[]
2 passed
```

### Гейты

- `node scripts/parity/full-diff.mjs --screen resolution` — **5 → 4**, `row` чистый.
- `node scripts/parity/full-diff.mjs --screen recipes` — **24 = 24** (не сломан).
- `e2e/resolution-measure.spec.ts` — **2 passed** (390 и 1440).
- `npm run typecheck:all` — **0 ошибок**.
- `npm run test` — **257 файлов / 2096 тестов passed**, 0 failed.
- `node --test scripts/parity/lib/parity.test.mjs` — **20/20 passed**.

### Отклонения от макета

Нет. После решения владельца веб полностью по макету; на телефоне 44 — это WCAG
(на него макет мобильного и рассчитан).

