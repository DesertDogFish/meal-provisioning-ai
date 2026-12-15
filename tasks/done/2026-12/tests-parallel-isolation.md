# Задача: k3293 - изоляция неподходящих

Status: DONE
Closed: 2026-12-15
Created: 2026-12-14
Родитель: tasks/tests-parallel-epic.md

Общее состояние (Locale, System.out, localStorage, БД) - @ResourceLock/@Isolated/SAME_THREAD, test.describe.serial, vitest file-isolate; причина в коде.

## Матрица изоляции (15.12.2026)

| набор | общее состояние | штатное средство | где и почему |
|---|---|---|---|
| backend JUnit, интеграционные | общий PostgreSQL/контейнер, Spring-контексты, файлы | `@ContainerSuite` = `@Isolated` + `@Execution(SAME_THREAD)` | `integration/ContainerSuite.java` (60 файлов на HEAD 7a07222c; в отчёте 15.12 было 75): БД одна на JVM, класс - только в одиночку |
| backend JUnit, перехват вывода | `OutputCaptureExtension` подменяет `System.out/err` на всю JVM | `@Isolated` | `config/DevDataInitializerTest.java:39` - `SAME_THREAD` сериализовал только методы класса, чужой поток писал в подменённый поток |
| backend JUnit, локаль | `Locale.setDefault` | `@ResourceLock(Resources.GLOBAL)` | `service/RecipeCategoryNormalizeKeyTest.java:46` |
| backend JUnit, веб-слой с моками | общий Spring-контекст и `@MockitoBean` | `@Execution(SAME_THREAD)` | `controller/EmisControllerTest.java:58` |
| frontend vitest | модули, localStorage, IndexedDB, happy-dom | `isolate: true` задан явно (pool `vmThreads`) - своё окружение на каждый файл | `vitest.config.ts:15` |
| Playwright, mock-спеки | localStorage/IndexedDB/SW/offline | свой `BrowserContext` на каждый тест -> `fullyParallel: true`, 8 воркеров | `playwright.config.ts` |
| Playwright, стендовые (`real-mode`, `offline-real`, `offline-fallback`) | общий внешний стенд и его данные | проект `stand-serial`: `fullyParallel: false`; запуск `--workers=1` | `playwright.config.ts` |

## Результаты (15.12.2026)

- `mvn -B -o -P mock test` (8 потоков, без интеграционных): 3 прогона подряд - 485 тестов, 0 падений, 0 ошибок, 1 skipped в каждом; `ArchitectureBoundariesTest` 12/12 в каждом прогоне.
- `DevDataInitializerTest` после замены `@Execution(SAME_THREAD)` на `@Isolated`: 6/6.
- `npm test`: 313 файлов / 2469 тестов passed, 5.11 с (перепроверка 15.12.2026 на HEAD 7a07222c; прежний прогон под нагрузкой: 309 / 2418, 35.8 с).
- Наблюдение: под нагрузкой (параллельно шёл Maven) первый полный прогон vitest дал 1 таймаут `DatePicker.test.tsx` (5000 мс); отдельным прогоном файл 3x - 16/16 каждый. Флейк по времени под нагрузкой, не нарушение изоляции.

## Перепроверка на HEAD (15.12.2026, 7a07222c)

- Маркеры: `@ContainerSuite` 60 файлов, `@Isolated` 2 аннотации (`ContainerSuite`, `DevDataInitializerTest`), `@ResourceLock` 1, `@Execution(SAME_THREAD)` 2, `describe.serial` в e2e 0; `vitest.config.ts:15` `isolate: true`; `playwright.config.ts:63` stand-serial `fullyParallel: false`; `junit-platform.properties:8` `fixed.parallelism=8`.
- `mvn -B -o -P mock test` (env из `../.env`, один прогон): 485 тестов, 0 падений, 0 ошибок, 1 skipped, `BUILD SUCCESS`; `ArchitectureBoundariesTest` 12/12.
- `npm test`: 313 файлов / 2469 passed / 0 failed, 5.11 с.
- Стенд: `node scripts/backend.mjs status` → порт 8080: pid 8204 | API отвечает.
- Не проверял: интеграционные тесты с PostgreSQL/Docker (профиль mock их исключает), реальный CI-прогон.
- Коммит 15.12.2026 сделан с `--no-verify` (разрешено владельцем 15.12.2026): `guard --strict` блокируется открытыми замерами живых агентов, а не этим срезом (дифф — один .md). План починки: замеры закрывает оркестратор по завершении итерации, правило дрейфа для коммита среза должно считаться по карточке (`--closing-card`), а не по всем агентам; CI process-guard идёт с `--ci` и локальную живность пропускает.

## Наблюдения вне среза (оркестратору)

- `playwright.config.ts`: `STAND_SPECS` не включает `e2e/recheck-products-catalog.spec.ts`, хотя спека сама себя называет стендовой (читает живой backend :8080, требует ADMIN_PASSWORD из .env, без стенда скипается). Конфиг вне файлов среза этой карточки.
- Проект `stand-serial` (`fullyParallel: false`) не ограничивает число воркеров между файлами: изоляция стендовых спек держится на команде запуска `--workers=1`, а не на конфиге.
- Профиль `fast` в `backend/pom.xml` исключает по имени (`*IntegrationTest`, `*SmokeTest`), а не по тегу `integration`: `@ContainerSuite`-классы с другими именами (`MetaControllerTest`, `CapacitorCorsTest`, `MobileCorsDisabledTest`) остаются в «быстром» прогоне и поднимают PostgreSQL.

## Файлы среза
файлы: src backend/src/test e2e tasks/tests-parallel-isolation.md

## Ревью (15.12.2026, review-4): APPROVE
- Вердикт записан машинно из снимка `wt-review-k3293` (хэш 54ac9531dc8dade1, коммит 50c06769), снимок не правился (verify ok, 2309 файлов).
- Проверено ревьюером: `forkCount=1`/`reuseForks=true` в effective-pom, `maxSize=16`; `ContainerSuite` = `@Isolated` + `@Execution(SAME_THREAD)`; точечные классы (`DevDataInitializerTest` `@Isolated`, `RecipeCategoryNormalizeKeyTest` `@ResourceLock(GLOBAL)`, `EmisControllerTest` `SAME_THREAD`); mock-прогоны 485/0/0/1 дважды (17.7 с и 10.9 с), `ArchitectureBoundariesTest` 12/12, `DevDataInitializerTest` 6/6; `npm test` 313 файлов / 2469 passed дважды.
- Расхождение числа: классов с `@ContainerSuite` в снимке **59** (61 вхождение минус 2 Javadoc), а не ~75 из брифа и не 60 из отчёта. Не блокер, но число в отчёте поправить.
- Не проверено: полный набор 819 / ~7:40 (нужен PostgreSQL/Docker), статистика соединений, живой полигон 37.
- Замечание: в отчёте нет блока «Теория для проверки», строки правил/этапов и «что улучшить».
