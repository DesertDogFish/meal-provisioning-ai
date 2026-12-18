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

## Заметки (coder-3a, 18.12.2026)

Сделано 1-5; п. 3 - в части CLI (guard.mjs вне файлов среза).

- Словарь колонок: `scripts/lib/board.mjs:52-73` - `SEMANTIC_COLUMN_IDS` (8 канонических), `COLUMN_SEMANTIC_IDS` (c3467→triage, c1→todo, c2→in_progress, c3→review, c4→done, c5287→archive), `semanticColumnId()`.
- `scripts/migrate-to-store.mjs`: колонка берётся только по семантике, фолбэк «в triage» удалён (`:269`); колонка без семантики - предупреждение (`:243`), карточки в ней - проблема и остановка прогона с именем колонки и числом карточек (`:368`); проблемы архива доски идут в общий план (`:769`, `:838`).
- Тесты (`scripts/migrate-to-store.test.mjs`): 37 passed (было 30; +7: Archive → archive, без Archive - как раньше, пустая неизвестная колонка - предупреждение, карточки в неизвестной - отказ, архив с неизвестной - отказ, словарь board.mjs ↔ store db.mjs не расходится, отказ на уровне runMigration: exit 1 и БД не создаётся).
- Полный `npm run test:scripts`: 156 файлов, 2516 passed, 2 skipped.
- Копия реальной доски (`--apply --db tmp/k5763-copy.db`, доска и журналы только чтение; временная БД удалена), на момент прогона: сверка N→N сошлась по всем 8 видам; в store archive 163, triage 8 (= triage доски), из 163 карточек Archive в triage 0.
- `node scripts/guard.mjs --strict`: 36 проверок, 1 проблема - dev впереди origin/dev (пуш делает оркестратор, вне среза).
- Не проверял: `npm run test` (фронтенд; изменений в src/ нет), typecheck (изменённых .ts/.tsx нет), jscpd.
- Вне среза: `docs/cutover-runbook.md:97` устарел после этой карточки; `dsh-orchestrator/lib/store/db.mjs` держит свою копию словаря - follow-up на реэкспорт из board.mjs (сейчас расхождение ловит тест).
