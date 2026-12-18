# Задача: каркас регистрации инструментов плагина

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5666
Повод: бандл dsh-orchestrator (k5035) - пустой каркас; инструменты живут в scripts/ + MCP. Владелец спрашивал, что нужно, чтобы работать через плагин.

## Что сделать (по DSH-докам, skill dsh-doc)
1. `dsh-orchestrator/index.js`: `export function apply(ctx)` регистрирует:
   - один инструмент-пример `orchestrator_status` через документированный API хоста (ctx.tool / ctx.command - как в DSH-доках этого checkout);
   - сервис-заглушку (ctx.service?) если канон требует.
2. Схема аргументов инструмента (JSON Schema) и исполнитель, который возвращает реальные числа из проекта (например, число карточек из `.dsh-kanban.json` через fs - без зависимостей от scripts/).
3. Тест на стабе ctx: apply регистрирует ровно один инструмент с именем и схемой; исполнитель читает доску и возвращает числа; ошибка чтения - понятный текст, не исключение.
4. Проверить `npm pack` (файлы в tarball) и `node --check`.
5. Документировать в README плагина, как добавить следующий инструмент.

## Файлы среза
файлы: dsh-orchestrator/index.js dsh-orchestrator/index.test.mjs tasks/plugin-tools-skeleton.md

## Проверки
- node --test dsh-orchestrator/index.test.mjs
- npm pack (в dsh-orchestrator)
- node scripts/guard.mjs --strict
