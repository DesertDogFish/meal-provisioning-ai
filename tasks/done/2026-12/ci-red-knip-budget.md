# Задача: ci-red - knip-бюджет мёртвого кода превышен

Status: IN_PROGRESS (генерируется, не править руками)
Created: 2026-12-16
Источник: красный job Frontend Tests на CI (run 49879582248, dev d7d98da6): node scripts/knip-budget.mjs - exports 100 > бюджета 99; types 31 > бюджета 30.

## Проблема
Бюджет мёртвого кода (ratchet, scripts/knip-budget.json) превышен на 1 export и 1 type. Тесты (315/2485) и coverage при этом зелёные - красный именно knip-гейт.

## Диагноз (16.12.2026)
В src/pages/mobile/integrations/syncTime.ts:15,17 экспортированы алиасы `SyncTimeParts` (type) и `syncTimeParts` (const), у которых нет ни одного потребителя (grep по src даёт только определения). Живые `formatSyncTime`/`formatSyncTimeComma` используются в LogsCard.tsx и AutoSyncCard.tsx.

## Что сделать
1. Удалить мёртвые экспорты `SyncTimeParts` и `syncTimeParts` (строки 15 и 17), не трогая живые алиасы.
2. Если после этого knip снова зелёный - зафиксировать числа.

## Проверки
- node scripts/knip-budget.mjs - зелёный: exports 99, types 30 (или ниже).
- npm run test - все тесты passed.
- npm run typecheck:all - exit 0.
- npx eslint по изменённым файлам - 0 ошибок.
- node scripts/guard.mjs --strict - 0 проблем.

## Файлы среза
файлы: src/pages/mobile/integrations/syncTime.ts

## Заметки
- [BOARD] Заведено оркестратором 16.12.2026, потому что Frontend Tests красный на dev и main.