# Задача: ядро в пакет

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5672
Контекст: рекомендация внешнего агента, поправленная мной: host-пакет dsh-orchestrator/ в корне (канон режима - skills/, см. k5070).

## Что сделать
1. Перенести (или переэкспортировать) ядро внутрь пакета: `dsh-orchestrator/lib/{store,tools,services,guard-rules?}` - так, чтобы импорт из пакета НЕ тянул `scripts/`.
   - Порядок: сначала тонкие реэкспорты/обёртки с путями внутри пакета, тесты зелёные, потом физический перенос.
2. `package.json`: `files` включает ядро, `exports` для "./lib/store" и т.п.; проверка `npm pack` - tar -tzf содержит ядро и не содержит scripts/.
3. Тест независимости: в temp-каталоге (без checkout) `node -e "import('@local/dsh-orchestrator/lib/store')"` работает (npm install tarball в temp).
4. Все существующие тесты проекта остаются зелёными (перенос не меняет поведение).
5. НЕ менять профиль DSH, НЕ добавлять orchestrator-mode.

## Файлы среза
файлы: dsh-orchestrator/package.json dsh-orchestrator/lib/** scripts/lib/** (реэкспорты) scripts/*.test.mjs (фикстуры копируют пакет в temp) tasks/plugin-core-package.md

## Проверки
- npm pack + tar -tzf (ядро есть, scripts нет)
- temp-install тест независимости
- npx vitest run --config vitest.scripts.config.ts (полный scripts)
- node scripts/guard.mjs --strict
