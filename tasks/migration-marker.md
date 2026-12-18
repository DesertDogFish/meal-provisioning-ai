# Задача: маркер полноты миграции

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4971
Повод: k4951 - гейт полноты по сравнению чисел карточек эвристика; маркер в settings честнее.

## Что сделать
1. Ключ `migration.complete` (bool) + `migration.at` (ISO) + `migration.counts` ({cards, comments, measurements}) в реестре settings (O.6-совместимо: новый ключ с валидацией).
2. `scripts/migrate-to-store.mjs --apply`: после успешной сверки N→N записать маркер в той же транзакции (атомарно: либо всё, либо ничего).
3. `scripts/kanban.mjs`: гейт полноты читает маркер в первую очередь; сравнение чисел - вторичная страховка для БД без маркера (легаси).
4. `board_import` тоже ставит маркер (полный импорт).
5. Тесты: маркер ставится только при совпадении N→N; CLI по маркеру; БД без маркера - эвристика; маркер false - файл.

## Файлы среза
файлы: scripts/lib/store/settings.mjs scripts/migrate-to-store.mjs scripts/kanban.mjs scripts/kanban.test.mjs tasks/migration-marker.md scripts/lib/tools/board-io.mjs scripts/lib/tools/board-io.test.mjs scripts/migrate-to-store.test.mjs scripts/lib/store/store.test.mjs

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/kanban.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict