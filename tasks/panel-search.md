# Задача: глобальный поиск в шапке

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5148

## Что сделать (аддитивно в provisions/orchestrator-panel-app/src)
1. `src/api/search.ts`: тип результата {cardId, title, column, matchType id|title}, контракт card_search с мок-транспортом; поиск по k-id (точный и префикс) и по тексту заголовка.
2. Компонент GlobalSearch в ShellHeader: input с иконкой, выпадающий список (максимум 8), клавиатура (↑↓, Enter, Esc), подсветка совпадения, «ничего не найдено», ошибка тихо в списке, переход по Enter в /card/:id (или /board с фильтром).
3. Дебаунс 200 мс, отмена устаревших запросов.
4. Тесты: поиск по id, по тексту, клавиатура, пусто, ошибка, debounce.

## Файлы среза
файлы: provisions/orchestrator-panel-app/src/api/search.ts provisions/orchestrator-panel-app/src/components/GlobalSearch.tsx provisions/orchestrator-panel-app/src/components/GlobalSearch.test.tsx provisions/orchestrator-panel-app/src/components/ShellHeader.tsx tasks/panel-search.md

## Проверки
- npx vitest run (в provisions/orchestrator-panel-app)
- npm run build
