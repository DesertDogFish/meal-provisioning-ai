# Задача: типизировать мок-слой фронтенда (убрать `any`)

Status: DONE
Created: 2026-11-06
Closed: 2026-12-03

## Цель
В `src/` **425** вхождений `: any` / `as any`. Больше всего — в мок-слое, который
изображает ответы API: именно там `any` маскирует расхождения с реальными DTO,
и такие расхождения ловятся только руками (или вообще не ловятся).
Привести ключевые мок-файлы к типам из `src/types` и включить проверку.

## Подзадачи
- [x] 1. `src/api/mockCatalog.ts` (30) — типизировать фабрики данных по DTO каталога; приёмка: 0 `any` в файле, `npm run typecheck` чист, `npm test` зелёный.
- [x] 2. `src/api/mockComposition.ts` (28) — то же для состава блюда; приёмка: 0 `any`, typecheck+tests чистые.
- [x] 3. `src/api/mockTripsPart1.ts` (24) — типизировать поход/дни/приёмы; приёмка: 0 `any`, тесты `TripDetail*`/`trips*` зелёные.
- [x] 4. `src/api/mockTripProgress.ts` (18) — типизировать прогресс; приёмка: 0 `any`, typecheck чист.
- [x] 5. `src/api/mockServer.ts` (14) + `mockSnapshot`/`mockRecipesCrud`-тесты — типизировать роутер и хелперы; приёмка: суммарно 0 `any` в этих файлах, `npm test` зелёный.
- [x] 6. Включить гейт: в `package.json` добавить скрипт `typecheck:no-any` (grep по `: any` с явным allowlist) или правило eslint `@typescript-eslint/no-explicit-any: warn` с порогом; приёмка: скрипт падает на новом `any` в `src/api/`.

## Заметки
Замер 06.11.2026: `grep -rc ": any\b\|as any\b" --include='*.ts' --include='*.tsx' src` →
425 всего; топ: `mockCatalog.ts` 30, `mockComposition.ts` 28, `mockTripsPart1.ts` 24,
`mockTripProgress.ts` 18, `checklist.test.ts` 18, `mockServer.ts` 14.
Правило R9 (`skills/coding-rules.md`) запрещает `any` в новом коде — старый слой остался.
Не трогать тестовые `any` в этой задаче (они дешёвые для чтения), только `src/api/mock*` и `mockServer`.

## Результаты (заполнить при закрытии)

### 03.12.2026 — подзадачи 1-6 выполнены

Замер `: any` / `as any` в `src/api/`:

| Файл | было | стало |
|---|---|---|
| `mockCatalog.ts` | 34 | 0 (одно вхождение осталось в док-комментарии) |
| `mockComposition.ts` | 39 | 0 |
| `mockTripsPart1.ts` | 30 | 0 |
| `mockTripProgress.ts` | 22 | 0 |
| `mockServer.ts` | 29 | 0 |
| `mockTrips.ts` / `mockTripsPart2.ts` / `mockTripsPart3.ts` (сверх списка: иначе части роутера оставались на `any`) | 3 / 5 / 7 | 0 / 0 / 0 |

Введены типы в тех же файлах: `MockError`, `CatalogServer`, `CatalogProductResponse`,
`CompositionServer`/`CompositionResponse`, `TripsServer` + `TripsPart1Result`/`TripsPart3Result`,
`TripWithProgress`, `TripPriceRow`, `asRouteResult<T>`; `mockTripsPart2Types.ts` разрывает цикл импортов.

Гейт: `npm run typecheck:no-any` → `scripts/check-no-any.mjs`. Скрипт писался с allowlist для ещё
не типизированных файлов; после типизации устаревшие записи убраны. Скрипт исправлен — раньше
ловил `as any` внутри комментариев (ложные срабатывания), теперь комментарии пропускаются со
сквозным учётом блочных.

Проверено: `tsc --noEmit` → exit 0; `node scripts/check-no-any.mjs` → exit 0; самопроверка гейта
(временный файл `(x: any)` → exit 1, после удаления → exit 0).

Проверено прогоном (03.12.2026, после выдачи полного доступа к среде):
`npx vitest run` → **153 файла, 1171 тест, все passed**; `npx tsc --noEmit` → exit 0;
`node scripts/check-no-any.mjs` → exit 0.

Хвост: `src/api/__gate_selftest.ts` — файл самопроверки гейта (`export {}`). На момент
записи удаление блокировалось правами; далее удалён командой `rm -f` в режиме
danger-full-access. В дереве файла нет.
