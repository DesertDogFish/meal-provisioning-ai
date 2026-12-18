# Задача: вложения - бэкенд

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4859
Источник: tasks/orchestrator-plugin-epic.md §6.5 (вложения) и §7.

## Что сделать
1. `scripts/lib/store/attachments.mjs` (или в cards.mjs): add(cardId, { name, mime, size, path }), list(cardId), get(id), remove(id) - метаданные в БД, файлы в `.dsh/attachments/<cardId>/`.
2. Лимиты §6.5: ≤10 на карточку, ≤5 МБ каждый, mime png|jpeg|webp|gif - отказ с понятной ошибкой.
3. Инструмент `card_attach({ id, path })` (копирует файл, пишет событие `attachment_added` с attachmentId/name/mime/size) и `card_detach({ id, attachmentId })`.
4. Удаление: файл удаляется, строка помечается удалённой (или удаляется) - решение задокументировать.
5. Тесты: лимиты, mime, add/list/remove, событие, файл реально появляется/исчезает.

## Файлы среза
файлы: scripts/lib/store/attachments.mjs scripts/lib/tools/attachments.mjs scripts/lib/tools/attachments.test.mjs tasks/attachments-backend.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/tools/attachments.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
