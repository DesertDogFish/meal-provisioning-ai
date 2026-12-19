# Задача: comment_deleted в O.2

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5229
Повод: k5216 - удаление комментария пишет card_updated с changes.commentDeleted, потому что kind comment_deleted в O.2 отсутствует.

## Что сделать
1. Реестр O.2 (scripts/lib/store/events.mjs EVENT_PAYLOADS): добавить `comment_deleted` с payload {cardId, commentId, author?}.
2. kanban.mjs deleteComment: писать comment_deleted (вместо card_updated с changes.commentDeleted); совместимость: если реестр ещё не знает kind - fallback на card_updated (не падать).
3. Миграции не нужны: старые события остаются card_updated (история не переписывается).
4. Тесты: событие пишется как comment_deleted, payload валиден; в клиенте/отчётах оба вида читаются как «удалён комментарий».
5. Обновить docs/acceptance.md, если там таблица событий.

## Файлы среза
файлы: scripts/lib/store/events.mjs scripts/lib/store/events.test.mjs scripts/kanban.mjs scripts/lib/store/cards.test.mjs tasks/comment-deleted-kind.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/events.test.mjs scripts/lib/store/cards.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
