# Задача: мёртвый код после k1846

Status: READY
Created: 2026-12-12
Closed:
Источник: отчёт coder-b2 по k1846 (12.12.2026).

## Цель
Убрать остатки, которые стали неиспользуемыми после удаления RecipesWebView/RecipesMobile, не ломая поведение.

## Кандидаты
- src/pages/mobile/RecipeListRow.tsx - не импортируется нигде.
- RecipesPageVm (src/pages/RecipesPage.tsx:26) - больше не используется.

## Подзадачи
- [x] 1. Подтверждено 12.12: ops_grep по src+e2e — RecipeListRow только своё определение (src/pages/mobile/RecipeListRow.tsx:7), RecipesPageVm только объявление (src/pages/RecipesPage.tsx:26). Импортов нет.
- [ ] 2. Удалить подтверждённое; если используется косвенно (тест, экспорт) - оставить с причиной в этом файле.
- [ ] 3. typecheck + полный набор + market-гейт.

## Заметки
- Карточка: k1891

## Результаты (заполнить при закрытии)
