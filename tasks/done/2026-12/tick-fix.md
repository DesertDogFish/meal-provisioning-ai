# Задача: tick.mjs к v4.1

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4808
Полный список: tasks/revise-v41.md (Аудит 2, tick.mjs).

## Пункты
- kinds: card_reconcile, measure_reconcile, suspended_long, release_block_long, card_status → реестр O.2.
- rules_version в колонку события, не в payload.
- Статус карточки из cards.status, не из последнего card_status-события.
- TTL от первого start-замера (§13.2) или обоснование отклонения в спеке.
- Дефолты напоминаний 60/120 (release.blockRemindMin, suspended.remindMin).
- list({ open: true }) вместо лимита до JS-фильтра (tick.mjs:95-98) и убрать ложный комментарий.

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/tick.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
