# Задача: убрать импорты api из components (16 → 0)

Status: IN_PROGRESS
Created: 2026-12-14
Источник: владелец 14.12.2026: «снизить бюджет dep: components-not-to-api до 0».

## Проблема
scripts/dep-budget.json: components-not-to-api = 0, факт 16. Компоненты импортируют слой api напрямую; бюджет - ratchet вниз, поднимать нельзя.

## Что сделать
- node scripts/dep-budget.mjs и найти 16 рёбер (grep по src/components: from '../api/...');
- вынести доступ к api из компонентов: в hooks/ или контейнеры страниц; компонент получает данные пропсами/callback;
- типы из api - в общий слой типов среза, если правило считает и type-only импорты;
- тесты компонентов, которые импортируют api как фикстуру, переписать на фабрики/моки (если правило считает тесты).

## Приёмка
- node scripts/dep-budget.mjs exit 0 при бюджете 0;
- npm run test и npm run typecheck:all зелёные;
- рёбра 16 → 0 с числами в карточке.

## Файлы среза
файлы: src/components src/hooks tasks/dep-components-to-api.md
