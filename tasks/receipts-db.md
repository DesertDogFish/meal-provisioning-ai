# Задача: receipts в реальной БД

Status: READY (генерируется, не править руками)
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
