# Задача: обновить скилл оркестратора

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5155

## Что сделать
В `skills/dsh-orchestrator/SKILL.md` (раздел инструментов/цикла) добавить коротко:
1. `review-drain.mjs` - отчёт Review ↔ origin/dev: что готово к закрытию, что ждёт итерации/ревью/кода; массовое закрытие только с --confirm.
2. `cutover-check.mjs` - готовность переключения доски на store (полнота, маркер, дрейф Status, панель, In Progress, CI); exit 1 при fail.
3. `agent-report.mjs` - активность агента из store (события/замеры/ошибки по actor и arm за период).
4. Авто-ротация журналов в тике (`rotateJournals`) и `storage.retentionDays` - журналы и события больше не надо чистить руками.
5. Одна строка про то, что Review - очередь approve (review-drain это показывает).
Держать скилл коротким: одна строка на инструмент + ссылка на задачу/отчёт.

## Файлы среза
файлы: skills/dsh-orchestrator/SKILL.md tasks/orchestrator-skill-update.md

## Проверки
- node skills/dsh-orchestrator/scripts/check.mjs
- node scripts/guard.mjs --strict
