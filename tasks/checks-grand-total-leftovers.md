# Чеки: остатки общей суммы чека

Status: IN_PROGRESS (кодер coder-checks, 12.12.2026) — два дефекта воспроизведены и исправлены, третий не воспроизводится (уже закрыт).

Из приёмки k1659 (коммит `01dff7fc`, файл-родитель `tasks/done/2026-12/checks-grand-total.md`), 11.12.2026.

## Что осталось

1. **`PUT /checks-grand` с 0 → 400 вместо очистки.** Ожидается: `0` = снять общую сумму (как `DELETE`). Либо явно задокументировать, что 0 недопустим, и вернуть понятную ошибку.
2. **Печать без дневной разбивки факта при общей сумме чека.** На бумаге видна только общая цифра; нужно либо разбить по дням, либо явно подписать, что разбивки нет, потому что введена общая сумма.
3. **Мок-персистентность общей суммы:** не переживает reload в мок-режиме. Проверить и починить (MockDB/state).

## Критерий

Каждый пункт либо исправлен с тестом, либо закрыт решением «не будем» с причиной в этом файле.
Гейты `m-trip-itog` и `m-trip-checks` остаются 0/0/0.

## Вердикт и результат (12.12.2026, кодер)

| # | Дефект | Вердикт | Доказательство |
|---|---|---|---|
| 1 | `PUT /checks-grand` 0 → 400 вместо очистки | **воспроизведён → исправлен** | RED: `ChecksGrandTotalIntegrationTest` 6 тестов, 1 failure `expected: 204` (PUT 0 → 400); GREEN после фикса: **6/6**. Контракт мока тоже стал 0 = снять. |
| 2 | Печать: при общей сумме нет дневной разбивки факта и нет объяснения | **воспроизведён → исправлен** | `PrintDocumentView.test.tsx`: RED — нет `print-grand-total-hint`, GREEN — подпись печатается; `printModel` уже считал `hasGrandTotal`, но хук не отдавал его в документ. |
| 3 | Мок-персистентность общей суммы не переживает reload | **не воспроизведён**: уже закрыт в k1645/k1646 (IndexedDB) | `mockPersistence.test.ts` PERSIST-01 (после «перезагрузки» `checksGrandTotal=5000`) и PERSIST-05 (значение уже в документе сразу после ответа) — 11/11; e2e `mock-persistence.spec.ts` k1645 покрывает сумму после reload в браузере (в этой сессии не прогнан: Playwright webServer не стартует в среде). Кода не менял. |

### Что сделано

1. **PUT 0 = очистка (как DELETE).** `ChecksGrandTotalRequest`: `@DecimalMin("0.0")` (0 допустим,
   отрицательная по-прежнему 400). `TripService.setChecksGrandTotal`: при `amount.signum()==0` вызывает
   `clearChecksGrandTotal` (та же запись, что DELETE). Мок `mockTripsPart1.ts`: `amount < 0` → 400, 0 → `null`.
   ARCHITECTURE.md: контракт `сумма≥0: 0 снимает, как DELETE`.
2. **Печать подписывает отсутствие дневной разбивки.** `useTripPrintPage` отдаёт `hasGrandTotal`,
   `PrintDocumentView` печатает под таблицей дней: «Общая сумма чека введена одной цифрой (N ₽) —
   дневной разбивки факта нет, она учтена в итогах целиком» (`data-testid=print-grand-total-hint`).
   Разложить сумму по дням нельзя, не выдумывая данные, поэтому выбран второй путь из задачи.
3. **Мок-персистентность** проверена существующими тестами; дефекта нет, новый код не нужен.

### Числа проверок

- Backend `ChecksGrandTotalIntegrationTest`: RED **5/6** (1 failure), GREEN **6/6** (Testcontainers PostgreSQL, `mvn -B -o test -DforkCount=0`).
- Frontend targeted (mockChecksGrand, PrintDocumentView, printModel, TripChecksWeb, mockPersistence, mockStateSnapshot): **43/43** (6 файлов).
- `npm run test`: **252 файла, 2010/2010 passed**.
- `npm run typecheck:all`: exit 0.
- `npm run lint`: 4 предсуществующих error в `scripts/*.mjs` (guard/iterations/kanban/metrics-report — не мои файлы) + «unpruned suppressions»; в моих файлах **0 errors** (в PrintDocumentView — прежние warnings про неиспользуемые импорты).
- `npm run build`: exit 0 (см. отчёт кодера).

### Не проверено / требует стенда

- **Гейты паритета `m-trip-itog`, `m-trip-checks`** и `node scripts/polygon.mjs --reset`:
  dev-бэкенд на :8080 не поднимается в этой среде — `mvn spring-boot:run` падает на
  `password authentication failed for user "provision"` (креды dev-БД из .env не совпадают с
  живой PostgreSQL). Это среда/креды, а не код: интеграционный тест на Testcontainers зелёный.
  Фронт :5173 поднят. Гейты не прогонялись, «0/0/0» в этом отчёте не заявляется.
