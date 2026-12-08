# Задача: миграция backend на Jackson 3 (Spring Boot 4.2)

Status: READY
Created: 2026-12-08
Closed:
Источник: `tasks/audit-2026-12-deps-updates.md` (подзадача 7) — попытка обновить Spring Boot 4.1.2 → 4.2.0.
Связанные: `audit-2026-12-deps-updates.md`, `ARCHITECTURE.md` (API-контракт/ошибки).

## Цель
Spring Boot 4.2.0 приносит Jackson 3 (`tools.jackson.*`), а backend целиком на Jackson 2
(`com.fasterxml.jackson.*`): после обновления parent сборка падает на компиляции
(`package com.fasterxml.jackson.databind does not exist`, `JsonMapper` в `EmisPortalPage`).
Нужно осознанно мигрировать на Jackson 3, а не откатывать Boot навсегда.

## Подзадачи
- [ ] 1. Инвентаризация: все импорты `com.fasterxml.jackson.*` в `backend/src/main` и `backend/src/test` (grep), плюс места, где тип Jackson протекает в API/DTO. Файлы: отчёт в этой задаче.
- [ ] 2. Обновить parent Spring Boot до 4.2.x (сейчас откатано на 4.1.2) и springdoc до актуального; зафиксировать точные версии в `backend/pom.xml`.
- [ ] 3. Перевести main-код на `tools.jackson.*`: `ObjectMapper` → `JsonMapper` там, где это требуется API Jackson 3, импорты `JsonNode`/`JsonProcessingException`/`JsonMapper`. Файлы: по инвентаризации (минимум `integration/EmisPortalPage`, конфиг ObjectMapper, JSONB-маппинг).
- [ ] 4. Перевести тесты на Jackson 3 (тестовые импорты, `ObjectMapper` в тестах).
- [ ] 5. Проверить сериализацию контрактов: ProblemDetail/ErrorResponse, `SyncLog.details` JSONB, EMIS/SDMX-парсинг, `@JsonInclude`.
- [ ] 6. Полный backend-набор с PostgreSQL (`mvn -B test`, сейчас 547 тестов) зелёный; JaCoCo-гейт не упал.
- [ ] 7. Обновить `ARCHITECTURE.md`, если меняется API-описание/ошибки; закрыть подзадачу 7 в deps-аудите.

## Заметки
- 08.12.2026: обновление Boot 4.2.0 пробовали в этом дереве; сборка упала на компиляции, `backend/pom.xml` откатан к 4.1.2/springdoc 3.2.0. Рабочее дерево после отката чистое.
- Не смешивать с другими обновлениями зависимостей: миграция Jackson затрагивает много файлов и контракты.
- Фронтенд не затронут (там свой стек), но контракт JSON общий — после миграции прогнать contract/e2e.

## Результаты (заполнить при закрытии)
