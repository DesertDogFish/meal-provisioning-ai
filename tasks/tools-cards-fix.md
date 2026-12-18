# Задача: tools/cards.mjs к v4.1

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4806
Полный список: tasks/revise-v41.md (Аудит 2, tools/cards.mjs).

## Пункты
- ACTORS = user|lead|agent|system (есть agent).
- kinds из реестра O.2 вместо card_create/card_update/card_comment/card_status.
- Поля карточки пишутся в колонки, не снимком state в payload.
- move пишет manual_move/flow_transition (не только column_leave/enter).
- release_block (подчёркивание), не release-block.
- Настройки - через setting_change и свитч automation.agentCannotChangeSettings (дефолт true), не update({settings}).
- requires_ack в card_comments.requires_ack, а не в payload; добавить card_ack.
- agent: не actor; actor и rulesVersion передаются в колонки (сейчас actor='system', rules_version='').

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/tools/cards.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
