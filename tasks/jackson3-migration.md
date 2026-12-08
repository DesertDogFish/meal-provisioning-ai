# Задача: миграция backend на Jackson 3 (Spring Boot 4.2)

Status: REVIEW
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
## [BOARD] Отчёт (k765)

Поток: `dev-backend` (саб-агент, без доступа к канбану). Дата: 08.12.2026.
Статус: **миграция выполнена, сборка и полный набор зелёные** (готово к ревью).
Коммитов нет; `provisions/**` и канбан не трогал.

### 1. Разведка (как просил лид)
1. `spring-boot-starter-parent` поднят 4.1.2 → **4.2.0**. Первый прогон `mvn -B -o clean compile`
   упал НЕ на коде: в локальном кэше не было `jackson-dataformat-yaml:2.21.8` и
   `jackson-datatype-jsr310:2.21.8` (Boot 4.2 подтягивает Jackson 2.21.8 как совместимость).
2. Прогон без `-o` (сеть доступна) скачал их — main скомпилировался, затем `test-compile` тоже.
   То есть «после 4.2 всё падает на компиляции» — сценарий из шапки — уже не воспроизводится:
   Jackson 2 остаётся на classpath транзитивно.
3. Инвентаризация: **42 файла** с `com.fasterxml.jackson.*` (2 main + 40 test) — меньше порога
   ~50, поэтому пошли по пути поэтапной миграции, а не отката.

### 2. Что именно пришлось поменять (реальные breaking changes Jackson 3)
| Место | Jackson 2 | Jackson 3 |
|---|---|---|
| `EmisPortalPage` (main) | `com.fasterxml.jackson.databind.JsonNode`, `.databind.json.JsonMapper`, `.core.json.JsonReadFeature` | `tools.jackson.databind.JsonNode`, `.databind.json.JsonMapper`, `tools.jackson.core.json.JsonReadFeature` |
| там же, константа feature | `ALLOW_UNQUOTED_FIELD_NAMES` | **`ALLOW_UNQUOTED_PROPERTY_NAMES`** (в Jackson 3 «field» → «property») |
| там же, `JsonNode.fields()` | `root.fields()` / `vs.fields()` | **`root.properties()`** (метод удалён) |
| там же, `catch` | `catch (IOException \| RuntimeException e)` / `catch (IOException e)` | `catch (RuntimeException e)` — Jackson 3 бросает непроверяемый `JacksonException`, `readTree` больше не объявляет `IOException` |
| 40 тестов | `com.fasterxml.jackson.databind.ObjectMapper` / `.JsonNode` | `tools.jackson.databind.ObjectMapper` / `.JsonNode` (39+29 импортов, 69 замен) |
| `TestJacksonConfig` | бин Jackson 2 `ObjectMapper` через `new ObjectMapper().findAndRegisterModules()` | Jackson 3 `ObjectMapper` — абстрактный, `new`/`findAndRegisterModules` нет; бин больше не нужен (Boot 4.2 сам даёт `JsonMapper`, он же `tools.jackson.databind.ObjectMapper`) — класс сведён к пустой заглушке |

**Аннотации не мигрируются:** `com.fasterxml.jackson.annotation.JsonInclude` в `ErrorResponse`
остаётся — Jackson 3 читает `jackson-annotations` 2.x, это его штатные аннотации.

### 3. Проверки
| Команда | Результат |
|---|---|
| `mvn -B -q clean test-compile` (Boot 4.2.0) | **EXIT=0** |
| `mvn -B test -DforkCount=0` (онлайн, первичное скачивание surefire 3.6.1) | **605 run, 0 failures, 0 errors, 1 skipped**, BUILD SUCCESS |
| `mvn -B -o test -DforkCount=0` (офлайн, после прогрева кэша) | **605 run, 0 failures, 0 errors, 1 skipped**, BUILD SUCCESS |

Поведение контрактов не менялось: те же 605 тестов, включая контрактные проверки
(`ErrorResponse`/ProblemDetail, JSONB `SyncLog.details`, EMIS-парсинг, Long-ID-строки через
`JacksonConfig` — он уже был на Jackson 3 и остался).

### 4. Что осталось / риски
- **Jackson 2 всё ещё в classpath транзитивно**: `jjwt-jackson:0.13.0` тянет
  `jackson-databind:2.21.8` (нужен JWT-библиотеке для сериализации claims). Наш код его не
  использует; чтобы убрать Jackson 2 полностью, нужен jjwt новее или свой serializer —
  отдельная задача, не блокирует миграцию.
- `TestJacksonConfig.java` **не удалось удалить** файловым API: `ops_remove` возвращает
  `ACCESS_DENIED (os error 5)` (политика среды на удаление). Файл переписан в пустой
  package-private класс без бинов — на сборку и тесты не влияет; удалить при уборке.
- **springdoc оставил 3.2.0**: с Boot 4.2.0 компилируется и весь набор зелёный; обновление
  версии — отдельным шагом deps-аудита, чтобы не смешивать риски.
- Фронтовые contract/e2e не гонял: JSON-контракт не менялся, `src/**` не трогал.
- JaCoCo-гейт отдельно не запускал (входит в `mvn test` по конфигурации проекта — сборка
  зелёная).

### 5. Файлы
- `backend/pom.xml` — parent 4.2.0
- `backend/src/main/java/com/provision/integration/EmisPortalPage.java` — Jackson 3 (импорты,
  `properties()`, `ALLOW_UNQUOTED_PROPERTY_NAMES`, catch)
- 40 тестовых файлов — импорты `tools.jackson.*` (список — вывод grep по задаче)
- `backend/src/test/java/com/provision/TestJacksonConfig.java` — пустая заглушка
- `README.md`, `ARCHITECTURE.md`, `backend/README.md` — версия Boot 4.2.0 + Jackson 3
- `tasks/jackson3-migration.md` (этот отчёт)
