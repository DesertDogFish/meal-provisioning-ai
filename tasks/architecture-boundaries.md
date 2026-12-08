# Задача: архитектурные границы как исполняемые правила

Status: READY
Created: 2026-12-08
Closed:
Источник: `tasks/audit-round-2.md` (08.12.2026).
Связанные: `oversized-files.md`, `frontend-lint-debt-2.md`.

## Цель
Превратить архитектурные правила из прозы в падающие тесты: backend — ArchUnit, frontend —
eslint-plugin-boundaries. Тогда агент не сможет тихо продавить слои.

## Кандидаты (websearch 08.12.2026)
- **ArchUnit 1.5.1** (`com.tngtech.archunit:archunit-junit5`, Maven Central).
- **eslint-plugin-boundaries** (JS Boundaries) или **dependency-cruiser 18.9.0**.
- Рекомендация: начать с eslint-plugin-boundaries (живёт в текущем ESLint и ratchet),
  dependency-cruiser — опционально для визуализации графа.

## Правила (черновик)
Backend:
- controller не зависит от repository;
- controller → service → repository;
- `@Transactional` только в service;
- entity не возвращается из controller;
- service не зависит от controller;
- integration не импортирует controller.

Frontend:
- pages: hooks/components/api/repositories;
- components: НЕ db/repositories/pages;
- utils: лист (types и другие utils);
- api: НЕ components/pages/hooks;
- db/repositories: НЕ pages/components.

## Подзадачи
- [ ] 1. Зафиксировать правила в `ARCHITECTURE.md` (ADR) или `docs/architecture-rules.md`.
- [ ] 2. Backend: ArchUnit-тест с правилами и baseline-исключениями на текущие нарушения.
- [ ] 3. Frontend: eslint-plugin-boundaries с картой слоёв и теми же правилами, baseline.
- [ ] 4. Сокращать baseline-исключения отдельными PR до нуля.
- [ ] 5. Подключить в CI (frontend job и backend job).
- [ ] 6. Сослаться из `AGENTS.md`/`skills/coding-rules.md`, чтобы правило было одно.

## Заметки
- Агент соблюдает то, что падает на CI, и хуже — то, что «написано в документе».
- Не добавлять новых зависимостей без записи в этой задаче (см. `skills/research-tools.md`).

## Результаты (заполнить при закрытии)
