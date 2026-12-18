# Задача: семантический id у Archive

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5763
Найдено в k5754: колонка Archive (c5287) не имеет семантического id, который знает мигратор/CLI, поэтому 163 архивные карточки при миграции уезжают в triage. Это моё действие 18.12 (архив старых Done), и оно ломает данные при переходе на store.

## Что сделать
1. Определить семантические id колонок единым словарём (scripts/lib/board.mjs или process-config): done, archive, review, in-progress, todo, triage - и маппинг фактических id (c4, c5287, …) на них.
2. migrate-to-store: колонка берётся по семантике, а не по порядку/имени; архивные карточки попадают в archive (или done с флагом archived), не в triage.
3. CLI/guard: предупреждение, если в доске есть колонка без семантики (как Archive была).
4. Тест: доска с Archive → миграция даёт archive-N, а не triage; без Archive - как раньше; неизвестная колонка - отказ с именем.
5. Проверить на копии: расхождений 0, архивных в triage 0.

## Файлы среза
файлы: scripts/lib/board.mjs scripts/migrate-to-store.mjs scripts/migrate-to-store.test.mjs tasks/archive-column-semantic.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/migrate-to-store.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
