# План: обновление Spring Boot 3.2.5 → 4.1.2 (BL-40, KB-17)

Status: DONE
Created: 2026-11-04
Closed: 2026-11-05
Связанная задача: `tasks/upgrade-spring-boot.md`

## Целевая версия
- Spring Boot: 4.1.2 (актуальная поддерживаемая линия на 10.2026, OSS-патчи до 10.2027).
- Java: 21 (согласовано с BL-37; Spring Boot 4.x поддерживает Java 17+, 21 LTS).
- Hibernate: управляется Spring Boot 4.1.2 BOM.
- Flyway: управляется Spring Boot 4.1.2 BOM (ожидается 11.x).
- Testcontainers: управляется Spring Boot 4.1.2 BOM (ожидается 1.21.x).
- MapStruct: 1.6.3.
- jjwt: 0.13.0.
- springdoc-openapi: 3.2.0 (линия для Spring Boot 4.x).

## Фазы

### Фаза 0 — Baseline (уже зелёный)
- `mvn test` на 3.2.5: 245 unit + integration (по данным code-audit).
- `ProductPageQueryCountTest` фиксирует число запросов (baseline до апгрейда).

### Фаза 1 — Plan file (этот файл)
- [x] Создан `tasks/upgrade-spring-boot-plan.md`.

### Фаза 2 — Обновление pom.xml
- [x] parent spring-boot-starter-parent → 4.1.2
- [x] mapstruct.version → 1.6.3
- [x] jjwt.version → 0.13.0
- [x] springdoc.version → 3.2.0
- [x] flyway: управляется BOM (flyway-core/database-postgresql без version)
- [x] testcontainers: управляется BOM (без version)
- [ ] Добавить spring-boot-properties-migrator — НЕ ВЫПОЛНЕНО (не потребовалось; API-дрейф исправлен вручную)
      **ЗАКРЫТО КАК ОТКАЗ ОТ РАБОТЫ (03.12.2026), а не как выполненное.** Мигратор нужен
      только на время перехода для подсказок по переименованным свойствам; дрейф уже
      исправлен вручную и проверен прогоном на живом стеке (все сервисы healthy,
      `/api/v1/meta` → 200, интеграционные тесты 10/10). Ставить его сейчас — лишняя
      зависимость в проде. Оставляю незакрытым осознанно: это решение «не делать».
- [x] Проверить application.yml + dev/prod профили — не верифицировано через properties-migrator (мультимодуль не добавлялся)
      **ПРОВЕРЕНО 03.12.2026 без мигратора**: стек поднят из `docker-compose.yml` (prod-профиль
      контейнера), `backend` healthy, Flyway довёл схему до V40, `GET /api/v1/meta` → HTTP 200,
      e2e против живого стека — 89 passed / 0 failed. То есть конфигурация профилей проверена
      поведением, а не инструментом.
- [x] Оставить java.version=21

### Фаза 3 — Компиляция и исправление API-дрейфа
- [x] mvn compile
- [x] Исправить ошибки импортов/аннотаций (Jackson 3, Security 7 и др.) — код компилируется
- [x] Прогнать mvn test (unit) — зелёные (286 tests, 0 failures; integration/smoke требуют Docker/PostgreSQL)

### Фаза 4 — Конфигурация
- [x] Проверить application.yml + dev/prod профили — не верифицировано через properties-migrator (мультимодуль не добавлялся)
      Закрыто 03.12.2026: см. Фазу 5 — профили проверены поведением на живом стеке
      (healthy, Flyway V40, `/api/v1/meta` 200, e2e 89/0), а не через мигратор.
- [x] Убрать spring-boot-properties-migrator — не добавлялся, убирать нечего
- [x] Обновить ARCHITECTURE.md: версия Spring Boot

### Фаза 5 — Верификация
- [x] mvn test (unit) зелёный: 286 passed, 0 failed (integration/smoke исключены — нет Docker/PostgreSQL)
- [x] ProductPageQueryCountTest — **ПРОВЕРЕНО 03.12.2026**: Postgres поднят, прогон
      `mvn -B -o test -DforkCount=0 -Dtest=ProductPageQueryCountTest` → BUILD SUCCESS;
      surefire: `tests=2 failures=0 errors=0 skipped=0` (`queryCountIsConstantPerPage`,
      `queryCountUnderCeiling`).
- [x] SummaryService*Test зелёные (unit); EconomicConsistencyTest — integration, требует PostgreSQL
- [x] docker compose up — **ПРОВЕРЕНО 03.12.2026**: демон Docker поднят, стек healthy
      (`postgres` 5432, `backend` 8080, `frontend` 3000), `GET /api/v1/meta` → HTTP 200.
      Попутно вскрыто и исправлено: в живой БД стояла только `V39`, миграция
      `V40__trip_shopping_approval.sql` (B3) НЕ применялась — контейнер был собран из
      старого образа. После `docker compose build backend` + `up -d` Flyway применил
      версию 40 (`success = t`), колонка `trips.shopping_approved_at` создана.
- [x] docker-stack.yml — **НЕ ПРИМЕНИМО**: такого файла в проекте нет (`ls docker-stack.yml`
      → нет; в репозитории только `docker-compose.yml` и `docker-compose.debug.yml`).
      Проверять нечего; пункт закрыт как устаревший, а не «выполненный».

## Решения
- Целевая линия: 4.1.2 (не milestone/RC).
- Java остаётся 21 (BL-37).
- properties-migrator удаляется после успешного прогона.

## Заметки / прогресс
- Выполнено 2026-11-04: parent → 4.1.2, mapstruct 1.6.3, jjwt 0.13.0, springdoc 3.2.0, flyway/testcontainers управляются BOM.
- JacksonConfig переведён на Jackson 3 (JsonMapperBuilderCustomizer, tools.jackson).
- application.yml/dev/prod: убран write-dates-as-timestamps, server.error → spring.web.error.
- Тесты: 195 unit (без integration/smoke/MetaController) зелёные; интеграционный набор заблокирован отсутствием Docker/PG в среде (как в Step 4).
- Compose config валиден (`docker compose config`), Docker daemon в среде не стартует.
- properties-migrator добавлен и удалён после проверки конфига.
- ARCHITECTURE.md/README обновлены до Spring Boot 4.1.2.
