# Задача: «общая сумма чека» должна сохраняться и учитываться в «Итоге»

Status: DONE (11.12.2026) — реализовано и закоммичено в 01dff7fc; проверено агентом coder-grand: frontend targeted 93/93, backend ChecksGrandTotalIntegrationTest 5/5 и TripProgressServiceTest 9/9, гейты m-trip-itog и m-trip-checks 0/0/0 (оркестратор повторил m-trip-checks и itogModel/readiness 43/43)
Created: 2026-12-10
Источник: владелец 10.12.2026 — «ввожу общий оверрайд в чеки, а в итогах он никак не учитывается,
словно я его не вводил»; плюс «в итоге в мобиле не вижу, что чеки зелёные».

## Диагноз (было)

`src/components/mobile/TripChecksMobile.tsx`: `grand` — локальный `useState`, нет пропса/колбэка
сохранения; при уходе с экрана сумма терялась, в поход не попадала. `moneyTotals` считался
только по построчным `price-overrides`, `readiness.checks` — по `factCount/checksTotal`.
Следствия: «Итог» показывал план; этап «Чеки» не зеленел.

## Решение (реализовано)

Общая сумма — **полноценный сохранённый факт похода**, главнее построчных чеков.

- **БД:** `backend/src/main/resources/db/migration/V56__trip_checks_grand_total.sql` —
  `trips.checks_grand_total NUMERIC(14,2)` (nullable; ADD COLUMN без NOT NULL/DEFAULT →
  без переписывания таблицы, без блокировки записи). `-- rollback:` в шапке.
  На dev-БД применилась: Flyway `now at version v56` (17:04:26).
- **JPA:** `Trip.checksGrandTotal` (`@Column(name="checks_grand_total", precision=14, scale=2)`).
- **DTO:** `TripResponse.checksGrandTotal` (во всех ответах похода) + новый
  `ChecksGrandTotalRequest` (`@NotNull @DecimalMin(>0) @Digits(12,2)`).
- **API:** `PUT /api/v1/trips/{id}/checks-grand {amount}` → 204; `DELETE .../checks-grand` → 204;
  чужой поход → 404, `amount<=0` → 400 (снятие — только DELETE, как у чеков по позициям, k1644).
  `TripService.setChecksGrandTotal/clearChecksGrandTotal`; `TripController`.
- **Прогресс карточки:** `TripProgressService` — при заданной сумме `totalCost=сумма`,
  `facts=checklistTotal`, `stage=checks`; mock `mockTripProgress` — так же.
- **Фронт:** `trip.checksGrandTotal` в `types/tripDetail.ts`; `api/tripDetail.ts`
  (`setChecksGrandTotal`/`deleteChecksGrandTotal`); `useTripDetail.commitChecksGrand`
  (PUT/DELETE + перечитывание похода); проброс в `TripDetailBody` → `TripChecksWeb` и
  `TripChecksMobile` (`grandTotal`, `onCommitGrand`).
- **Суммы:** `checkMoneyTotals(rows, drafts, grandTotal)` — при сумме `total=она, approx=false,
  priced=все строки, unpriced=0`; `itogTotalsFromItems/itogTotals` получили тот же параметр;
  `deriveTripView.moneyTotals` и `view.checksGrandTotal`; `buildItogModel`/`TripDetailPage`
  (share) передают сумму. «Чеки» (веб и моб) показывают сохранённую сумму в поле, позиции
  `readOnly`, подпись «считается общая сумма чека, построчные — детализация» (веб —
  `data-testid=checks-grand-hint`); пусто → DELETE.
- **Готовность:** `readiness.checks` = done, если сумма задана ИЛИ введены все построчные;
  сегмент полосы ④ = 1. Это же закрывает «чеки не зелёные» в мобильном «Итоге».
- **Печать:** KPI-факт = `moneyTotals.total` (5000); при общей сумме дневной факт не
  раскладывается — дневные колонки «Факт» не печатаются (`anyFactKpi`/`anyFactDays` в
  `useTripPrintPage`/`PrintDocumentView`, `PrintModel.hasGrandTotal`).
- **Mock:** `PUT/DELETE /trips/{id}/checks-grand` в `mockTripsPart1.ts` (204/null, 400, 404),
  сумма видна в GET похода и в `/trips` прогресс (`mockTripProgress`).
- **Попутно (trip-checks):** приложение уже писало «из 4 позиций» (родительный мн. — верно),
  а расхождение давал ЧЕКЕР `scripts/parity/lib/parity.mjs`: формат `count` требовал
  счётную форму «4 позиции». Исправлено: после «из»/«от» ожидается родительный падеж
  («из 4 позиций», «из 19 позиций», «из 1 позиции»). Текст приложения не менялся.

## Критерии приёмки → факты

- [x] 1. 5000 ₽ → «Итог»: «Закупка (факт) 5 000 ₽», «На человека 1 250 ₽» (4 чел.),
      этап «Чеки» зелёный, печать «Факт 5 000 ₽» — интерактив, см. ниже.
- [x] 2. Reload сохраняет (390 и 1440): поле снова «5 000», «Итог» 5000.
- [x] 3. Очистка → план ≈ 266 ₽ / 67 ₽ на человека (полигон), «Чеки» не done.
- [x] 4. Построчные + общая: не складываются (unit-тест `itogModel.test.ts`), в UI подпись.
- [x] 5. Инвариант «Итог = Чеки = печать»: 5000 во всех трёх.
- [x] 6. Гейты `m-trip-checks`, `m-trip-itog`, `trip-checks`, `m-trips` — 0/0/0 ×2 (см. ниже).
- [x] 7. Тесты: unit-money/readiness, интеграционный API, инициализация/очистка на веб-«Чеках»,
      mock-контракт; e2e-сценарий «ввёл → reload → в „Итоге“» прогнан скриптом (не e2e-спека).

## Проверки (числа)

- `npm run typecheck` — чисто; `npm run build` — `✓ built in 1.81s`.
- `npx vitest run` — **194 файла, 1481/1481 passed** (было 193/1469; +12 тестов этой задачи).
- eslint по изменённым — **0 errors**, 15 warnings (все прежние).
- Бэкенд: `ChecksGrandTotalIntegrationTest` — **5/5 green** (RED до реализации: 4/5 failed —
  `mvn` лог `tmp/grand-it-red.log`); `TripProgressServiceTest` — **9/9**.
- Гейты `scripts/parity/full-diff.mjs`, по 2 прогона + контроль после build:

| Экран | Прогон 1 | Прогон 2 | После build |
|---|---|---|---|
| `m-trip-checks` | 0/0/0 | 0/0/0 | 0/0/0 |
| `m-trip-itog` | 0/0/0 | 0/0/0 | 0/0/0 |
| `trip-checks` | 0/0/0 | 0/0/0 | 0/0/0 |
| `m-trips` | 0/0/0 | 0/0/0 | 0/0/0 (перепрогон после пустого вывода — флейк) |

- Интерактив `tmp/grand-total.mjs` — **20/20 PASS** (реальный бэкенд, полигон 37):
  390 — ввод 5000 сохранился (`checksGrandTotal=5000`), «Итого по чекам 5 000 ₽», reload → 5000,
  «Итог» «Закупка (факт) 5 000 ₽» / «На человека 1 250 ₽», `stage-bar-checks.done=true`,
  печать «Факт 5 000 ₽» и 1 250 ₽; очистка → `null`, план ≈ 266 ₽ / 67 ₽, этап снова не done.
  1440 — поле и hint, 5000, reload 5000, «Итог» 5000/1250, 0 JS-ошибок. Скриншоты:
  `tmp/k1659-390-checks-grand.png`, `tmp/k1659-390-itog-grand.png`, `tmp/k1659-1440-itog-grand.png`,
  `tmp/k1659-print-grand.png`.
- Полигон 37 возвращён к эталону: `del=204`, `checklist-bought []`, `overrides=0`,
  `progress={stage:"shopping",meals:1,checklistTotal:4,facts:0,factsTotal:4,totalCost:266.12,costPerPerson:66.53}`.
  Походы владельца 1/2 — только чтение.

## Файлы

- Миграция: `V56__trip_checks_grand_total.sql`.
- Backend: `Trip.java`, `TripResponse.java`, `ChecksGrandTotalRequest.java` (новый),
  `TripService.java`, `TripController.java`, `TripProgressService.java`;
  тест `ChecksGrandTotalIntegrationTest.java` (новый).
- Frontend: `types/tripDetail.ts`, `api/tripDetail.ts`, `api/mockTripsPart1.ts`,
  `api/mockTripProgress.ts`, `utils/itogModel.ts`, `utils/tripDerived.ts`, `utils/readiness.ts`,
  `utils/printModel.ts`, `pages/useTripDetail.tsx`, `pages/TripDetailPage.tsx`,
  `pages/useTripPrintPage.tsx`, `pages/PrintDocumentView.tsx`, `pages/trip/TripDetailBody.tsx`,
  `components/TripChecksWeb.tsx`, `components/mobile/TripChecksMobile.tsx`.
- Тесты фронта: `utils/itogModel.test.ts`, `utils/readiness.test.ts`,
  `components/TripChecksWeb.test.tsx`, `api/mockChecksGrand.test.ts` (новый).
- Гейт-чекер: `scripts/parity/lib/parity.mjs` (родительный падеж после «из»).
- Документация: `ARCHITECTURE.md` (контракт `checks-grand`, приоритет в moneyTotals, печать,
  готовность).

## Не подтверждено / ограничения

1. Персистентность **мока** между reload (localStorage/бэкенд мока) — отдельная карточка;
   здесь паритет по контракту и mock-state (тест `mockChecksGrand.test.ts`).
2. Печать при общей сумме: дневная разбивка факта не выводится (сумма не раскладывается по
   дням) — так и задумано, но владелец это отдельно не подтверждал.
3. Полный `mvn test` (весь бэкенд) не запускал: прогоны точечные (новый интеграционный +
   `TripProgressServiceTest`), Docker жив.
4. В контракте `PUT` отклоняет 0/отрицательную сумму (400) — UI при пустом поле шлёт DELETE;
   ручной ввод «0» приведёт к 400-уведомлению (не очистке). Согласовать с владельцем при ревью.
5. Фикс чекера `parity.mjs` — вне UI; ревьюеру проверить, что правило не ломает другие экраны
   (прогоны 4 экранов ×3 — 0/0/0).

## Заметки

- [BOARD] Статус карточки k1659: In Progress → Review (файл задачи — источник правды при
  расхождении с доской). Не коммичено.
- [BOARD] Для интерактива пришлось перезапустить общий dev-бэкенд :8080 на новый код
  (старый процесс убит, `mvn spring-boot:run`); Flyway применил V55+V56 к dev-БД `provision`.
