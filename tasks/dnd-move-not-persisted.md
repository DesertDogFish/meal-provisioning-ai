# Задача: DnD перестановка блюд не сохраняется на сервер

Status: IN_PROGRESS
Created: 2026-12-16
Источник: живая проверка S3 k3450 (coder-17)

## Проблема
На mobile-390 живой drag переставил блюдо id 97 из дня 112 в 113, но PATCH-запросов к бэкенду было 0; после reload вернулось 112:1 / 113:0.
Причина: src/pages/tripDetail/useTripMutations.tsx:136-152 - handleMoveMeal/handleMoveManual меняют только локальный state, не вызывая бэкенд-PATCH (k3059) и syncQueue.

## Что сделать
- В handleMoveMeal/handleMoveManual вызывать тот же путь сохранения, что у остальных мутаций приёма (PATCH + syncQueue), с оптимистичным откатом при ошибке.
- Тест: перестановка -> PATCH ушёл -> reload сохраняет; ошибка сервера -> откат.
- e2e: живой drag на mobile-390 + reload.

## Проверки
- npx vitest по затронутым тестам; npm run test
- e2e mobile drag (если стенд поднят)
- node scripts/polygon.mjs --reset
