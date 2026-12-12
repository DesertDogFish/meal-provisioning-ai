# Задача: архитектурные границы как исполняемые правила

Status: DONE
Closed: 2026-12-12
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
- [x] 1. Зафиксировать правила в `ARCHITECTURE.md` (ADR) или `docs/architecture-rules.md`.
- [x] 2. Backend: ArchUnit-тест с правилами и baseline-исключениями на текущие нарушения.
- [x] 3. Frontend: eslint-plugin-boundaries с картой слоёв и теми же правилами, baseline.
- [x] 4. Сокращать baseline-исключения отдельными PR до нуля (backend: 2 → 0, 10.12.2026).
- [x] 5. Подключить в CI (frontend job и backend job).
- [x] 6. Сослаться из `AGENTS.md`/`skills/coding-rules.md`, чтобы правило было одно.

## Заметки
- Агент соблюдает то, что падает на CI, и хуже — то, что «написано в документе».
- Не добавлять новых зависимостей без записи в этой задаче (см. `skills/research-tools.md`).
- 10.12.2026 (подзадачи 1/2/6): ADR 18 записан в `ARCHITECTURE.md`. Добавлена только
  одна зависимость — `com.tngtech.archunit:archunit-junit5:1.5.1` (scope test, версия
  зафиксирована этой задачей; в офлайн-кэше она resolve-ится). Тест
  `backend/src/test/java/com/provision/ArchitectureBoundariesTest.java` — 6 ArchRule
  на `JavaClasses` из `new ClassFileImporter().importPackages("com.provision")`.
- RED-прогон до baseline: 6 тестов, 2 провала: правило 1 — 3 нарушения
  (`MediaController` → `MediaAssetRepository`), правило 4 — 123 нарушения при формулировке
  «controller не зависит от entity» (в основном `@AuthenticationPrincipal User` в параметрах,
  неreturns). Поэтому правило 4 сужено до **типа возврата** (raw + generic), где реальное
  нарушение одно: `EmisController.prices → List<EmisPrice>`.
- GREEN-прогон с узким baseline: **Tests run: 6, Failures: 0, Errors: 0, BUILD SUCCESS**
  (`cmd.exe /c "mvn -B -o test -DforkCount=0 -Dtest=ArchitectureBoundariesTest
  -DfailIfNoSpecifiedTests=false"`, env из `..\.env` подгружен). Исключений ровно 2:
  `MediaController` (правило 1) и `EmisController.prices` (правило 4) — оба по имени,
  `allowEmptyShould` не использован. Остальные 4 правила (service → controller,
  @Transactional, integration → controller, ацикличность слоёв) проходят без исключений.
- Проверено: `mvn test` по этому классу; полный `mvn test`, frontend и e2e НЕ запускались.
- Шаг 5 (CI) не тронут: `.github/` вне зоны этой правки, тест в CI пока не подключён.
  Шаг 3 (frontend eslint-boundaries) — за владельцем в рамке переделки фронта.
- 10.12.2026 (шаг 4, backend, подзадача саб-агента): оба backend-исключения устранены.
  `MediaController` теперь зависит только от нового `MediaAssetService` (он владеет
  `MediaAssetRepository` и возвращает record `mime/sha256/bytes`), HTTP-контракт
  `GET /api/v1/media/{id}` сохранён побайтно (404 с тем же текстом, MIME, Cache-Control 365 d
  public immutable, ETag `"sha256"`, тело — байты). `EmisController.prices` и
  `EmisCatalogService.prices` возвращают `EmisPriceDto` — те же 8 полей JSON, включая
  вычисляемое `effectiveFrom`; путь `/api/v1/admin/emis/products/{code}/prices` не менялся.
  Из `ArchitectureBoundariesTest` удалены оба исключения (правила не тронуты,
  `allowEmptyShould` не применён). ADR 18 в `ARCHITECTURE.md` обновлён: backend-baseline = 0;
  `backend/README.md` дополнен описанием DTO-ответа цен.
- GREEN-прогоны (env из `..\.env`, `cmd.exe /c "mvn -B -o test -DforkCount=0 ..."`):
  `ArchitectureBoundariesTest,EmisControllerTest,EmisCatalogServiceTest`
  — **Tests run: 32, Failures: 0, Errors: 0** (из них ArchUnit 6/6, EmisController 7/7,
  EmisCatalogService 19/19); `RecipeImageIntegrationTest` (Testcontainers, PostgreSQL)
  — **Tests run: 5, Failures: 0, Errors: 0**. Итого 37/37. Полный `mvn test`, frontend и e2e
  НЕ запускались. RED-прогон специально не воспроизводился: оба исключения сняты одновременно
  с исправлением кода (предыдущий RED зафиксирован в заметках выше).

## Результаты (заполнить при закрытии)

### k1655, coder-b2, 12.12.2026 (frontend-границы + CI)

**Вердикт: СДЕЛАНО** (подзадачи 3 и 5; бэкенд-часть была готова раньше).

**Зависимость (сеть проверена, решение записано здесь)**
- `eslint-plugin-boundaries@7.4.5` в devDependencies (`package.json`, `package-lock.json` +226 строк).
- Проверка ДО добавления: `npm ping` → `PONG 323ms` (реестр доступен); `npm view eslint-plugin-boundaries version peerDependencies` → `7.4.5`, `{ eslint: '>=6.0.0' }` (наш ESLint 10.13 подходит).
- Установка: `npm install -D eslint-plugin-boundaries@7.4.5` → exit 0.

**Карта слоёв и правила (`eslint.config.js`, +69 строк)**
- Слои по каталогам `src/`: pages, components, hooks, api, db, repositories, offline, sync, utils, types, data, routes, pwa, ui.
- `boundaries/dependencies` (v7-API: `policies`, default `disallow`), правила черновика: pages → hooks/components/api/repositories (+ листья); components НЕ db/repositories/pages; utils — лист; api НЕ components/pages/hooks; db/repositories НЕ pages/components.
- Разрешение импортов без расширений: `import/resolver: { node: { extensions: ['.js','.jsx','.ts','.tsx','.mjs','.cjs'] } }`. Без него target не резолвился и правило молчало (проверено пробой: `./fileSize` → unknown, `../pages/RecipesPage.tsx` → pages).
- Тестовые файлы исключены: `boundaries/dependencies: off` для `src/**/*.{test,spec}.{ts,tsx}` и `src/test/**`.

**Baseline (ratchet, как backend в ADR 18)**
- **83 нарушения в 40 файлах** → `eslint-suppressions.json` одной командой `npx eslint src --ext ts,tsx --suppress-rule boundaries/dependencies`; после — **0 неподавленных**.
- Разбивка по парам слоёв: components→sync 14, utils→api 12, pages→sync 11, utils→components 7, utils→sync 7, components→offline 6, pages→db 6, repositories→sync 4, repositories→api 3, sync→repositories 3, utils→offline 3, components→db 2, остальные 5 пар по 1.
- Уменьшение baseline: `--prune-suppressions`; только уменьшается.

**CI (подзадача 5)**
- Frontend: `.github/workflows/ci.yml:424` уже запускает `npm run lint` в job `frontend`; `npm ci` ставит plugin; baseline в репозитории → новое нарушение = error и красный job. Отдельный шаг не добавлял (дубль того же прогона).
- Backend: job `backend` гоняет `mvn test` / `coverage-gate verify`, а `ArchitectureBoundariesTest` — обычный JUnit-тест → ArchUnit уже блокирующий.
- Изменений в `ci.yml` не потребовалось.

**Проверки**
| Проверка | Результат |
|---|---|
| `npx eslint src --ext ts,tsx` (с baseline) | **exit 0**, 0 errors (только pre-existing warnings) |
| `npm test` | **256 файлов / 2093 теста passed**, exit 0 |
| `npm run typecheck:all` | **exit 0** |
| `npm run lint` | красный по легаси: **21 error / 188 warning**, все в `scripts/**` (не мои файлы); boundary-ошибок нет |

**Не проверял**: прогон в GitHub Actions (локально — те же команды, что в workflow); backend не перезапускал (Java не менялась).
