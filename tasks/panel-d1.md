# Задача: D1 - панель-каркас и доска

Status: READY (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4734
Источник: UI-SPEC.md (S1/S2/S7) + tasks/orchestrator-plugin-epic.md §17. Прочитать оба.

## Что сделать
1. Статический макет панели (HTML + CSS, без бэкенда) в `provisions/orchestrator-panel/`:
   - S1 каркас: хедер 56, табы «Доска · Метрики · Журнал · Настройки», справа проект, колокол, аватар;
   - S2 доска: тулбар с рычагами (Режим Канбан/Релиз, Приём из Triage, Ручной режим, Авто-пуш, Авто-мерж, Стоп), поиск, фильтры; 8 колонок (Triage, Todo, In Progress, Review, Testing, Pre-release, Done, Archive) с демо-карточками;
   - карточка в колонке: полоска типа, точка критичности, обводка эпика, иконка статуса, id/title/agent/C/прогноз;
   - стек эпика с бейджем числа детей и раскрытием;
   - S7 боковая панель (380): пул сверху, компактная доска, Triage и Done/Archive выезжают по клику, рычаги внизу;
   - DnD на JS (без библиотек): перетаскивание между колонками и внутри, подсветка зоны.
2. Тёмная и светлая темы на CSS-переменных (токены из UI-SPEC §2).
3. Данные - мок-массив в JS (не бэкенд).
4. Никаких guard-проблем в боковой панели (владелец: guard не отсвечивает).

## Файлы среза
файлы: provisions/orchestrator-panel/index.html provisions/orchestrator-panel/app.css provisions/orchestrator-panel/tokens.css provisions/orchestrator-panel/app.js provisions/orchestrator-panel/mock.js tasks/panel-d1.md

## Проверки
- Открыть макет локально (скриншот/проверка глазами владельца)
- node scripts/guard.mjs --strict
