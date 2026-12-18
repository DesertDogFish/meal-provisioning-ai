# Задача: глобальный поиск в шапке

Status: REVIEW (генерируется, не править руками)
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

## Заметки
- 2026-12-18 · coder-2az (ветка coder-2): глобальный поиск в шапке панели.
  - `src/api/search.ts`: контракт `card_search` (аргументы query/limit; результат {cardId, title, column, matchType id|title}), мок-транспорт с каталогом в памяти, ранжирование «точный id → префикс id → текст заголовка», протокол {ok,...}, потолок 8, `matchParts` для подсветки, отмена устаревшего запроса через AbortSignal.
  - `src/components/GlobalSearch.tsx`: combobox в шапке, debounce 200 мс, отмена устаревших запросов, ↑↓/Enter/Esc, подсветка `<mark>`, «ничего не найдено», тихая ошибка строкой в списке, не больше 8 строк; Enter открывает drawer карточки и ставит фильтр доски по её id (переход на `/board`).
  - `src/components/ShellHeader.tsx`: поиск в левой колонке шапки. Справа он перекрывал табы («Журнал»/«Настройки») - правая колонка grid уже занята проектом и иконками.
- Проверки: `npx vitest run` в `provisions/orchestrator-panel-app` - 29 файлов, 275 passed / 0 failed; `npm run build` (tsc --noEmit + vite build) - ok; `npx playwright test` - 13 passed / 0 failed; интерактив в Chromium: «поиск» → 3 строки, ↓↓+Enter → drawer k4603 и фильтр «Поиск: k4603», Esc закрывает, «k4» → 8 строк, «zzz» → «ничего не найдено», ошибок консоли нет.
