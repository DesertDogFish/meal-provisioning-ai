# Задача: cutover-чеклист

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4975
Источник: tasks/orchestrator-plugin-epic.md §12/F и Приложение M.

## Что сделать
1. `scripts/cutover-check.mjs` (read-only, --json):
   - БД существует и открывается;
   - `migration.complete` = true и counts совпадают с доской (карточки/комментарии/замеры) -`migration.counts`;
   - нет расхождений column↔Status файлов задач (guard-правило доски);
   - старая панель не пишет файл: файл доски не менялся за последние N минут (mtime) ИЛИ явно `--panel-off`;
   - все карточки In Progress имеют открытые замеры;
   - последний пуш CI зелёный (если есть статус; иначе warn).
2. Вывод: таблица «проверка → ок/warn/fail» и итог: `ГОТОВО` / `НЕ ГОТОВО: <что исправить>`; exit 1 при fail.
3. План переключения текстом: что нажать/перезапустить (панель), что закоммитить, как откатить (backup + restore).
4. Тест на фикстурах: полная БД → ГОТОВО; неполная → НЕ ГОТОВО с пунктами; panel-off флаг; битая БД.

## Файлы среза
файлы: scripts/cutover-check.mjs scripts/cutover-check.test.mjs tasks/cutover-checklist.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/cutover-check.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

## Заметки
- k4975: сделаны `scripts/cutover-check.mjs` и `scripts/cutover-check.test.mjs` (17 тестов). Скрипт только читает: БД открывается read-only соединением, доска и файлы задач не пишутся.
- Контракт маркера (чеклист его читает, не пишет): settings `migration.complete` = true и
  `migration.counts` = {cards, comments, measurements}. Карточки и комментарии сверяются с маркером И с доской,
  замеры - с таблицей measurements. Маркер пишет миграция при cutover; `migrate-to-store.mjs` его пока не пишет,
  ключей нет в реестре §6.6 - отдельная карточка.
- CLI: `node scripts/cutover-check.mjs [--json] [--panel-off] [--quiet-min N] [--db f] [--board f] [--ci-status f] [--root d]`.
  Порог тишины доски по умолчанию 10 минут; `--panel-off` - панель старой доски отключена явно, mtime не проверяется.
- Проверки: db, marker, counts, status-drift, panel, in-progress, ci. Итог `ГОТОВО` / `НЕ ГОТОВО: <пункты>`, exit 1 при fail; warn (нет статуса CI) готовность не блокирует.
