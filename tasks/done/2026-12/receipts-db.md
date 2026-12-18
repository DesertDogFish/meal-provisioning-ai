# Задача: receipts в реальной БД

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5199
Повод (k5163): в .dsh/orchestrator.db главного checkout 0 строк command_receipts при 172 карточках доски и работающих мутациях через store.receipts.

## Что сделать
1. Диагностика: найти, куда реально пишутся receipts (все *.db под .dsh/, tmp/, worktree; SELECT COUNT по command_receipts; опечатка в пути открытия store? отдельная БД на писателя?).
2. Записать в отчёт таблицу «БД → строк receipts → размер → mtime» и вывод: один писатель или несколько.
3. Починить причину: если CLI/панель открывают другой файл - привести к одному пути (источник правды - scripts/process-config.json или session settings).
4. receipts-audit CLI по умолчанию смотрит в реальную БД (через openStore, а не свой путь), предупреждает, если 0 receipts при карточках > 0.
5. Тест: пустой журнал при непустой доске - предупреждение, не молчаливый зелёный.

## Файлы среза
файлы: scripts/receipts-audit.mjs scripts/lib/store/receipt-audit.mjs scripts/lib/store/receipt-audit.test.mjs tasks/receipts-db.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/receipt-audit.test.mjs (Git-bash в PATH)
- node scripts/receipts-audit.mjs --json
- node scripts/guard.mjs --strict

## Заметки

- 18.12.2026, диагностика (coder-1bf, 11:20 MSK): таблица `command_receipts` есть ровно в одной БД - `.dsh/orchestrator.db` главного checkout: 0 строк, 299008 байт, mtime 08:17 UTC. В backup `.dsh/backups/2026-12-18T05-31-15-556Z.db` тоже 0 строк (47 карточек). В worktree и `tmp` второго журнала нет: probe-*.db - тестовые файлы без `command_receipts`. Единственный похожий журнал - `wf_command_receipts` (7 строк) workflow-плагина канбана в `~/.dsh/profiles/desktop/workflow-poc/workflow.sqlite`: другая таблица и другой домен, не `command_receipts` проекта.
- Причина 0 receipts: в главном checkout store - не доска, а журнал интеграции. 70 карточек (все в колонке review), 251 событие `integrate_*`, `settings` пуст → маркера `migration.complete` нет → `kanban.mjs` работает по файлу доски. Мутаций через `store.receipts` в этой БД не было: `integrate.mjs` пишет cards/events напрямую. Теория k5163 «писать могут в другую БД» не подтвердилась - второй БД нет, журнал просто пуст.
- Фикс: CLI `receipts-audit.mjs` берёт реальную БД через `openStore` (read-only соединение на аудит); `auditReceipts` предупреждает, если receipts 0 при карточках > 0 (раньше выводил молчаливый «проверено 0, расхождений 0»). Тест: 2 новых кейса (12 passed).
