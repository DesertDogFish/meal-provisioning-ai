# Задача: lite-поток для простых не-UI задач (настройка, без ревью)

Status: IN_PROGRESS (генерируется, не править руками)
Created: 2026-12-16
Решение владельца (16.12.2026): «не UI задача идет с упрощенным брифом, без карточки и без ревью. Задача снизить время фикса и кодинга простых задач до минимума. Давать только правила кодинга, чтобы не говнокодил, что мы текстом выдаем. Никаких ссылок на доки, только если этот док нужен для задачи. Никаких ссылок на карточки. Давать минимум нужный для конкретной проблемы.»

## Цель
Простая не-UI задача (фикс, мелкий код) идёт lite-потоком: минимальный бриф, агент не знает про карточку, ревью не требуется. Время до результата - минимум.

## Что сделать
1. **Настройка** в scripts/process-config.json (её подхватит process-settings):
   `"liteWork": { "enabled": true, "skipPlan": true, "skipReview": true, "brief": "minimal", "nonUiOnly": true, "maxFiles": 3, "maxLines": 40 }`
2. **brief.mjs --lite** (или --mode minimal): в брифе ТОЛЬКО
   - текст проблемы/задачи (--task-text или цель из файла задачи),
   - список файлов среза,
   - правила кодинга ТЕКСТОМ (те же строки, что печатаются сейчас как правила; без ссылок на skills/*.md),
   - «не коммить в main: коммит в ветку <branch> через slice.mjs commit».
   НИЧЕГО больше: без инжекта правил, без списка скиллов, без номера карточки, без гипотезы.
3. **spawn-guard**: разрешить запуск без карточки, когда liteWork.enabled, задача не-UI и объём меньше maxFiles/maxLines; записывать tmp/dispatch-<agent>.json с `lite: true`. Для всех остальных проверки не ослаблять.
4. **dispatch.mjs --lite**: путь без --card, тот же файл dispatch с lite:true и task-text.
5. **Документы**: AGENTS.md (правило lite-потока), skills/orchestrator.md (когда lite, когда полный поток), skills/subagent-brief.md (состав минимального брифа).
6. **Тесты**: brief --lite не содержит 'skills/' и номеров карточек; spawn-guard пропускает lite без карточки и отказывает обычному запуску без карточки; настройка читается (enabled=false возвращает старое поведение).

## Файлы среза
файлы: scripts/brief.mjs scripts/brief.test.mjs scripts/spawn-guard.mjs scripts/spawn-guard.test.mjs scripts/dispatch.mjs scripts/process-config.json AGENTS.md skills/orchestrator.md skills/subagent-brief.md tasks/lite-workflow.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/brief.test.mjs scripts/spawn-guard.test.mjs
- node scripts/process-settings.mjs --key liteWork
- node scripts/guard.mjs --strict; npx eslint по изменённым
- Ручная проба: node scripts/brief.mjs --lite --task-text "..." --files a.mjs -> grep 'skills/' пусто, 'k[0-9]' пусто

## Примечание
Правка spawn-guard.mjs по правилу владельца 13.12 идёт через ревьюера - ревьюер проверяет только guard-часть, lite-бриф и настройку ревьюить не нужно.
