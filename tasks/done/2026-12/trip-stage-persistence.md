# Задача: стадия похода не сбрасывается (per-trip ключ, URL, активный сегмент)

Status: DONE (11.12.2026) — реализовано в 7765ab2e (per-trip ключ trip:<id>:lastStage, приоритет URL, миграция старого ключа); проверено coder-stagefix: 22/22 теста, typecheck 0
Created: 2026-12-10
Closed:
Источник: жалоба владельца «дошёл до чеков, вышел из похода — всё скинулось»,
воспроизведение оркестратором (Playwright, 390×844, реальный бэкенд), карточка стадии.
Связанные: `skills/port-mock.md` (§5 интерактив, §6 DoD), `skills/design-parity.md`,
`provisions/design-lab/trip2.html` (`.dock`, `b[data-cur="1"]`, `b[data-done="1"]`).

## Цель

Открытие похода восстанавливает ЕГО стадию (а не стадию последнего открытого похода),
адрес похода самодостаточен (`?stage=`), активный сегмент этапов видно и он размечен
(`.active` + `aria-current`), пройденные этапы остаются зелёными.

## Факты (10.12.2026, до правок)

1. Ключ стадии был общий: `src/pages/useTripDetail.tsx` — `LOCAL key trip:lastStage` один на
   все походы. Открыт `/trips/2?stage=checks` → затем `/trips/1` открывался на «Чеках».
2. Из списка поход открывался без `?stage=` в адресе (стадия бралась из localStorage) —
   ссылку нельзя сохранить/переслать, на другом устройстве «Меню».
3. В баре этапов активный сегмент не был размечен (`aria-current`/класс), хотя в макете
   `b[data-cur="1"]` подсвечен (accent + accent-quiet).

## Подзадачи

- [x] 1. `src/utils/tripStage.ts` — чистый модуль: ключ `trip:<id>:lastStage`, чтение/запись,
      приоритет URL, одноразовая миграция старого `trip:lastStage` с удалением.
- [x] 2. `src/pages/useTripDetail.tsx` — стадия из `resolveStage(id, ?stage)`; запись per-trip;
      удаление старого общего ключа после первого открытия; канонический `?stage=<текущая>`
      через `replace`; пересчёт стадии при смене `:id` без размонтирования.
- [x] 3. `src/pages/TripsPage.tsx` — карточка похода ведёт на `/trips/<id>` (без `?stage=`),
      канонический адрес дописывает сама страница (сохранённая/пересланная ссылка работает).
- [x] 4. `src/components/StageTabBar.tsx` — активный сегмент: класс `.active` (был) +
      `aria-current="step"` (было `page`), `.done` не тронут.
- [x] 5. Тесты: `src/utils/tripStage.test.ts` (новый, 9) + `src/components/StageTabBar.test.tsx`
      (активный класс/`aria-current="step"`, active+done) + `vitest.config.ts` (coverage.include).
- [x] 6. Гейты паритета ×2 на экран, typecheck, vitest затронутых, интерактив Playwright.
- [x] 7. **Правки ревью 10.12.2026 (обязательные):**
      (а) смена `:id` больше не пишет стадию старого похода в ключ нового — стадия хранится
      вместе с походом-владельцем (`{tripId, stage}`), запись только когда `stageState.tripId === id`
      и поход загружен; (б) `SidebarTrips` ведёт на `/trips/<id>` без `?stage=menu`.
      Плюс «среднее»: `?stage=` принимается при любом переходе/popstate (URL главнее, а не
      только при монтировании), алиасы (`?stage=checklist`) канонизируются, ключ не создаётся
      для несуществующего похода.
- [ ] 8. Повторное ревью (файл не закрывать: коммит не разрешён).

## Изменённые файлы

- `src/utils/tripStage.ts` (новый) — per-trip ключ, приоритет URL, миграция.
- `src/utils/tripStage.test.ts` (новый) — 9 тестов.
- `src/pages/useTripDetail.tsx` — стадия хранится парой `{tripId, stage}`; эффекты: смена
  похода, миграция, URL-главнее + канонизация, запись per-trip (только для своего похода
  и загруженного похода).
- `src/pages/useTripDetail.stage.test.tsx` (новый) — интеграционный тест на смену `:id`,
  URL-главнее после монтирования, алиас, несуществующий поход.
- `src/pages/TripsPage.tsx` — ссылка карточки `/trips/<id>` (мобильная и десктопная ветки).
- `src/components/shell/SidebarTrips.tsx` — ссылка `/trips/<id>` без `?stage=menu`.
- `src/components/StageTabBar.tsx` — `aria-current="step"` + комментарий про `.active`.
- `src/components/StageTabBar.test.tsx` — ожидания `step`, проверка активного класса.
- `vitest.config.ts` — `src/utils/tripStage.ts` в `coverage.include`.
- `tmp/stage-persistence.mjs` — интерактивная проверка (Playwright, реальный бэкенд).
- `tmp/stage-fixes.mjs` — проверка правок ревью (смена `:id`, сайдбар 1440, сценарий A/B/A).
- Скриншоты: `tmp/stage-checks-a.png`, `tmp/stage-b-menu.png`, `tmp/stage-a-return.png`,
  `tmp/stage-a-reload.png`, `tmp/stage-url-only.png`, `tmp/stage-fix-popstate.png`,
  `tmp/stage-fix-sidebar.png`.

## Проверено (числа, после правок ревью 10.12.2026)

- `npm run typecheck` — чисто (0 ошибок).
- `npx vitest run` по затронутому: **11 файлов, 51/51 passed**
  (`tripStage` 9, `StageTabBar` 9, `StageNextCta` 7, `StageNextCta.shopping` 7,
  `useTripDetail.stage` 4 — новый интеграционный, `TripDetailPage.addMealDeepLink` 2,
  `TripDetailPage.retry` 2, `TripDetailPage.backgroundReload` 3,
  `TripDetailPage.headerGlass` 3, `TripDetailPage.k201` 4, `TripsPage.cacheFirst` 1).
  До правок ревью набор был 10 файлов / 47 тестов — прошлая цифра «9/43» в отчёте
  была неполной (в прогон не попал `TripDetailPage.k201`).
- `npx eslint` по изменённым файлам — **0 errors**, 5 warnings (все прежние:
  4 в `TripsPage.tsx` + 1 в `useTripDetail.tsx`; новых предупреждений нет).
- Гейт `scripts/parity/full-diff.mjs` (кэш авторизации), по 2 прогона:
  - после правок ревью: `m-trip-menu` 0/0/0, 0/0/0; `m-trip-sostav` 0/0/0, **флейк**
    (пропусков 10, расхождений 0 — страница не на этапе в момент замера), 3 повтора —
    3/3 0/0/0; `m-trip-checks` 0/0/0, 0/0/0; `m-trips` 0/0/0, 0/0/0.
  - ранее в этой задаче: `m-trip-shop` один флейк (пропусков 12, расхождений 0),
    6 повторов — 6/6 0/0/0; `m-trip-itog` 2/2 0/0/0.
  - сводка ревью: флейков **3 из 26**, и они есть не только у `m-trip-shop`, но и у
    `m-trip-menu` (тот же класс: роли не найдены, расхождений 0 — «страница не
    догрузилась к замеру», повтор проходит). На мои правки не списываю, но в отчёте
    считаю флейком гейта, а не регрессом.
- `npm run check:coverage-include` — **красный до этой задачи** (38 файлов, не мои);
  `src/utils/tripStage.ts` в списке отсутствующих НЕТ (зарегистрирован в `coverage.include`).

## Интерактив (реальный бэкенд, 390×844) — 19/19 PASS

Сценарий владельца: поход A → «Чеки» → в список → поход B («Меню») → назад в A → «Чеки»;
reload в A; скопированный URL; цвет активного сегмента; миграция старого ключа.

| Проверка | Факт |
|---|---|
| карточки списка | `href="/trips/1"`, `href="/trips/2"` (без `?stage=`) |
| A из списка | URL заменён на `/trips/1?stage=menu` (replace) |
| A активный сегмент | `stage-bar__btn active` + `aria-current="step"`, цвет `rgb(255, 196, 107)` |
| A → «Чеки» | URL `/trips/1?stage=checks`, активны «Чеки» |
| активный vs неактивный | `rgb(255, 196, 107)` / accent-quiet 0.15 против `rgb(169, 190, 201)` / прозрачный |
| пройденные этапы | «Меню», «Состав» — `rgb(87, 199, 184)` (зелёный `.done` сохранён) |
| ключи localStorage | `["trip:1:lastStage"]`, затем `["trip:2:lastStage","trip:1:lastStage"]` |
| B из списка | `/trips/2?stage=menu` (НЕ «Чеки» похода A) |
| возврат в A | `/trips/1?stage=checks`, активны «Чеки», на экране чеки |
| reload в A | URL и «Чеки» сохранились |
| скопированный URL | после удаления `trip:1:lastStage` адрес всё равно открыл «Чеки» |
| миграция | `trip:lastStage=ready` применён при первом открытии (активен «Итог»), ключ удалён, второй поход получил «Меню» |

### Правки ревью — `tmp/stage-fixes.mjs` (8/8 PASS, бэкенд :8080)

| Проверка | Факт |
|---|---|
| A → «Чеки» | `/trips/1?stage=checks`, активны «Чеки» |
| B → «Меню» | `/trips/2?stage=menu` (не стадия A) |
| назад в A | `/trips/1?stage=checks`, активны «Чеки» |
| смена `:id` без `?stage=` (pushState + popstate) | URL `/trips/1?stage=store`, ключ `trip:1:lastStage` остался `store` (не `checks`) |
| сайдбар 1440 | ссылки `["/trips/2","/trips/1","/trips/32"]` — без `?stage=menu`; клик по походу 1 открыл `/trips/1?stage=checks`, ключ остался `checks` |
| скриншоты | `tmp/stage-fix-popstate.png`, `tmp/stage-fix-sidebar.png` |

## Не подтверждено

1. **Факт 3 в постановке («в DOM нет активного класса/aria-current») на текущем коммите не
   воспроизвёлся:** `.stage-bar__btn.active` и `aria-current` уже были в `StageTabBar.tsx`
   (замер до правок: `cls="stage-bar__btn active "`, `cur="page"`, цвет `rgb(255,196,107)`).
   Реально исправлено: `aria-current="page"` → `"step"` по постановке; добавлена проверка
   активного класса тестом, чтобы регрессия ловилась.
2. **Одно устройство ≠ другое:** сохранённая стадия живёт в localStorage устройства; на
   «чистом» устройстве без `?stage=` откроется «Меню». Самодостаточен только адрес со
   `?stage=` — это и требовалось. Между устройствами стадию не синхронизировал (вне задачи).
3. **Флейки гейтов** (сводка ревью: **3 из 26**, и `m-trip-shop`, и `m-trip-menu`; в моих
   прогонах — `m-trip-shop` 1/18, `m-trip-sostav` 1/8): «пропусков карты N, расхождений 0» —
   страница в момент замера ещё не на этапе; повторы проходят. К правкам не отношу, но это
   шум гейта, а не «зелено» — при закрытии фиксировать.
4. **`npm run test:coverage` не запускался** (не требовалось постановкой; порог perFile
   затронут только новым файлом `tripStage.ts`, который покрыт тестами). `npm run build`
   запускался в карточке прогресс-бара (успешно), в этой — не требовался.
5. **`npm run check:coverage-include` красный** (38 чужих файлов) — до задачи тоже был
   красным; мой файл зарегистрирован. К задаче не отношу, но при закрытии учесть.

## Заметки

- `.active` + `.done` одновременно: прод красит в accent (у `.active` в `trip-mobile-menu.css`
  выше специфичность и `!important`), макет `trip2.html` ставит `data-done` только ПРОЙДЕННЫМ
  (текущий сегмент `data-done=0`) и красит `data-cur` в accent — поведение совпадает.
  Зелёный `rgb(87,199,184)` у пройденных, не-активных сегментов на месте (замер выше).
- [BOARD] Статус карточки: в работе; файл задачи `tasks/trip-stage-persistence.md`.
  Ревью и перенос в `tasks/done/` — после разрешения на коммит (не коммитил).
- Макеты не правил (`provisions/design-lab/**` без изменений).
