# Задача: attachment_added в O.2

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5082
Долг из ADR 0001: мигратор (k4951/k5002) пишет событие attachment_added, а в реестре O.2 его нет.

## Что сделать
1. `scripts/lib/store/events.mjs` (или реестр O.2): добавить тип `attachment_added` с payload-схемой {attachmentId, cardId} (сверить с тем, что реально пишет migrate-to-store).
2. Валидатор payload - как у остальных типов.
3. Тест: реестр содержит тип; payload без cardId отклоняется; мигратор проходит со своим payload.
4. Обновить docs (если есть таблица O.2).

## Файлы среза
файлы: scripts/lib/store/events.mjs scripts/lib/store/events.test.mjs tasks/attachment-event.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/events.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
