# Задача: пробелы бэкфилла миграции

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5002
Повод: репетиция k4989 показала, что мигратор не переносит часть данных.

## Что перенести
1. **stage-start** записи (4 шт. в доске) - как events/measurements или таблицу, чтобы история этапов не терялась.
2. **Ретро-карточки k4386, k4413** - в cards (их нет в .dsh-kanban.json, но они в журналах/ретро) или в events как iteration_closed с пометкой.
3. **Итоги минут итераций 112/113** - totalMin в iteration_closed (сейчас null у 80 из 81).
4. **release.*** - импорт релизов из process-config/доки (сейчас release_id null везде): создать releases из пометок Done/Archive и привязать карточки.

## Требования
- Идемпотентно (receipts), сверка N→N по каждому виду с числами в отчёте.
- --dry-run по умолчанию; отчёт «источник → план → в БД».
- Тест на фикстурах: повторный импорт не дублирует; данные не теряются.

## Файлы среза
файлы: scripts/migrate-to-store.mjs scripts/migrate-to-store.test.mjs tasks/migrate-gaps.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/migrate-to-store.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
