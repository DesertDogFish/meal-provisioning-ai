# Skill: тесты и проверки (копии команд, не изобретай свои)

Здесь только команды прогонов; когда и какие тесты писать — процессный скил бандла `test-task`.

## Ограничения среды агента (проверяй, а не предполагай)
- `docker info` отвечает → полный `mvn test` и e2e можно гонять. PostgreSQL для тестов поднимает
  Testcontainers (`postgres:15-alpine`, один контейнер на JVM, БД на класс) — локальный PG не нужен.
- Docker недоступен → полный `mvn test` может упасть OOM (137); backend-тесты гоняй per-class ниже.
  Сначала попробуй поднять: `powershell -NoProfile -Command "Start-Process 'C:\Program Files\Docker\Docker\Docker Desktop.exe'"`,
  затем `wsl -l -v` (`docker-desktop` Running) и `docker info` (`Server Version`); обычно 30–60 с.
  Не поднялось — так и пиши в отчёте, не обходи проверку.
- Не жди вслепую: бэкенд ~9 с, Docker Desktop ~60 с. Фоновый процесс, который держит сервер, не завершается никогда — проверяй готовность пробой (`curl .../actuator/health`, `netstat`), а не `wait` на job.
  Отдельно установленного PostgreSQL в окружении НЕТ: `LocalPgFallback` требует `initdb`/`pg_ctl`
  и здесь не работает — на него не рассчитывать.
- Без Docker НЕ запускать классы с `@ContainerSuite`/Testcontainers и тяжёлые:
  `UserPricesIntegrationTest`, `EconomicConsistency*Test`, `DockerStackSmokeTest`.
  В отчёте: «не запускались: нет Docker и локального PostgreSQL / лимит памяти» — это НЕ «упали».
- Playwright/e2e: браузеры ставятся `npx playwright install chromium webkit` (mobile-390 — webkit); стенды и порты — `docs/e2e.md`.

## Быстрый прогон: параллельность и замеры (15.12.2026)

Все наборы идут в 8 потоков; изоляция не отключается.

| набор | как | время |
|---|---|---|
| frontend `npm run test` | vitest `pool: vmThreads`, `isolate: true`, локально авто по ядрам, в CI `maxWorkers: 8` (`VITEST_MAX_WORKERS`) | 5.8–6.2 с (было 22.7–24.9 с на forks), 309 файлов / 2416 тестов |
| frontend `npm run test:coverage` | то же | 9.4 с (было 24.0 с), per-file порог проходит |
| backend полный набор | JUnit 8 потоков (`backend/src/test/resources/junit-platform.properties`), surefire `forkCount=1 reuseForks=true` (параллельность и `@Isolated` действуют только внутри одной JVM), `spring.test.context.cache.maxSize=16` | 819 тестов ≈ 7:40–7:44; mock-полоса 485 тестов ≈ 12.3 с (тёплый кэш Maven) |
| e2e `npm run test:e2e` | Playwright `fullyParallel: true`, `workers: 8`; спеки общего стенда — отдельный `playwright.stand.config.ts` (`workers: 1`), запуск `npm run test:e2e:stand` | 116 тестов 50–53 с (было 225.9 с), 2 чистых прогона; повтор 16.12: 108 тестов chromium 163 с → 42.2/44.5 с (≈3.9×) |

- Не глушить изоляцию ради скорости: vitest `isolate: false` валит 100–111 файлов, `pool: 'threads'` падает с «window is not defined».
- В CI: backend — строка о числе потоков в step summary; frontend — `VITEST_MAX_WORKERS=8`; e2e — матрица 2 шарда × 4 воркера и job `e2e-stand` (1 воркер).
- Сравнительные числа хранятся в карточках k3198, k3287, k3289, k3291, k3295.

## Перед коммитом и пушем (локальные хуки — те же проверки, что в CI)
`scripts/install-hooks.mjs` ставит три хука (автоматически через `npm ci` / `prepare` / `worktree add`):
- **pre-commit:** `check-staged-scope`, `guard --strict` (включая `coverage-include` и свежесть `docs/spec-drift.md`), `lint-budget`, `coverage-gate`, `dep-budget`, `dup-budget` (по продуктовым путям), сид-валидатор.
- **commit-msg:** Conventional Commits (`type(k####): описание`).
- **pre-push:** всегда `guard --strict --ci` (в `--ci` судится только закрытое состояние, живая работа кодеров не красит). Продуктовые проверки — только если пуш-диапазон трогает `src/`, `backend/` или `e2e/` (решает `push-scope.mjs`, то же правило, что у pre-commit k5889): `node scripts/check-coverage-include.mjs` (BL-34 R5: новые файлы `src/utils|api|components` обязаны быть в `coverage.include` или `scripts/coverage-include-legacy.txt`) и `node scripts/ci-local.mjs`: lint с бюджетом из `package.json`, фронтенд-тесты с `VITEST_MAX_WORKERS=8`, CI-гейт `scripts/pre-push.mjs`. `--e2e` добавляет e2e. Процессный/бандловый диапазон (`dsh-orchestrator/**`, `tasks/**`, `docs/**`, `skills/**`, `scripts/**`) продукт не трогает и `--no-verify` не требует (k5905).

Быстрая локальная проверка перед пушем, если хуки не сработали/обойдены:
```bash
npm run ci:local     # CI-шаги до пуша: lint (бюджет из package.json) + тесты + guard --strict --ci; --e2e ещё e2e
npm run check:coverage-include && node scripts/guard.mjs --strict --ci
npm run gate:local   # typecheck:all + lint + check:coverage-include + test:scripts + guard --strict
```
`ci:local` печатает запас lint-бюджета (`warnings N из 192`) и падает с именем шага; бюджет не хардкодится в скрипте — меняешь `--max-warnings` в `package.json`, меняется и проверка.
Ошибка «New files … missing from coverage.include» на стороне CI значит, что файл добавлен в `src/utils|api|components`, но не внесён в `include` `vitest.config.ts` — исправляется там, а не повтором пуша.

## Backend: прогон одного класса (копировать как есть)
```bash
cd backend
MAVEN_OPTS="-Xmx400m -XX:MaxMetaspaceSize=256m -XX:+UseSerialGC -XX:ReservedCodeCacheSize=64m -XX:+EnableDynamicAgentLoading -Xshare:off -Dfile.encoding=UTF-8" \
JWT_SECRET=ci-test-secret-key-for-jwt-tokens-must-be-at-least-256-bits-long-hs256-ok \
mvn -B -o test -DforkCount=0 -Dtest='ИмяКласса' -DfailIfNoSpecifiedTests=false
```
- `-o` (offline) — в песочнице без сети обязателен (иначе Maven виснет); при рабочей сети можно без него.
- `-DforkCount=0` обязательно — форк без него OOM.
- **На Windows/git-bash `mvn` из PATH не стартует** (`ClassNotFoundException:
  org.codehaus.plexus.classworlds.launcher.Launcher`) — запускать `cmd.exe /c "mvn ..."`,
  а переменные брать из `.env`: `set -a; . ../.env; set +a` (подробнее — `AGENTS.md`,
  «Грабли окружения»).
- Несколько классов: `-Dtest='A,B,C'` (в песочнице суммарно ≤ 3 Spring-классов за прогон).
- PowerShell: `$env:MAVEN_OPTS = '-Xmx400m -XX:MaxMetaspaceSize=256m -XX:+UseSerialGC -XX:ReservedCodeCacheSize=64m -XX:+EnableDynamicAgentLoading -Xshare:off -Dfile.encoding=UTF-8'`.

## Backend: архитектурные правила (ArchUnit)
```bash
# из backend/, тем же окружением, что выше
cmd.exe /c "mvn -B -o test -DforkCount=0 -Dtest=ArchitectureBoundariesTest -DfailIfNoSpecifiedTests=false"
```
- 12 правил, ~2 с, без Spring и Docker: 6 жёстких (слои, `@Transactional`, entity в контроллере)
  должны давать **0 нарушений**; 6 «замороженных» (`FreezingArchRule`) падают только на новом коде.
- Baseline — `backend/src/test/resources/archunit_store` (коммитится). Только уменьшается;
  `-Darchunit.freeze.refreeze=true` — осознанный refreeze с ревью, а не способ протащить нарушение.
- Правила и политика — ADR 18 в `ARCHITECTURE.md`; что писать в коде — процессный скил бандла `coding-rules`.

## Между прогонами
- С Docker чистить БД вручную не нужно: `SharedPostgres` держит один контейнер на JVM и
  останавливает его shutdown-хуком; базы создаются заново, Flyway-чексуммы не залипают.
- Если прогон в IDE завис — `docker ps` и остановить только тестовый контейнер вручную.
- `LocalPgFallback` (без Docker) здесь не использовать: локального PostgreSQL нет.

## Ловушка: stale-ресурсы в target/classes
После ПЕРЕИМЕНОВАНИЯ/УДАЛЕНИЯ файлов миграций `mvn test` НЕ убирает старые копии из
`backend/target/classes/db/migration/` → Flyway видит дубль («more than one migration with
version N») при чистом исходном дереве. Лечить: `rm target/classes/db/migration/<старый>.sql`
или `mvn clean` (медленно).

## Покрытие backend (JaCoCo)
Измерение: прогнать тесты с javaagent (при forkCount=0 `prepare-agent` не работает):
```bash
MAVEN_OPTS="$MAVEN_OPTS -javaagent:$HOME/.m2/repository/org/jacoco/org.jacoco.agent/0.8.12/org.jacoco.agent-0.8.12-runtime.jar=destfile=$PWD/target/jacoco.exec,append=true" mvn -B -o test -DforkCount=0 -Dtest='...'
```
(`$HOME/.m2` = `/root/.m2` на Linux, `C:\Users\<user>\.m2` на Windows.)
Отчёт+гейт: `mvn -B -o -P coverage-gate jacoco:report jacoco:check@coverage-gate`;
LINE-доля в `target/site/jacoco/jacoco.csv` ($8=missed, $9=covered). Порог 0.60 (pom).

## Frontend
```bash
npm run lint                   # 0 errors; any / max-lines 500 / max-params 5 / import-x/no-cycle = error
npm run typecheck:all          # app + e2e + node конфиги
npm run typecheck:no-any       # явный any вне allowlist (CI-шаг)
npm run test                   # vitest, весь сьют
npm run test:coverage          # гейт R5: lines ≥ 80% per-file
npm run build                  # если трогал src/
npm run check:csp              # если трогал CSP/nginx/index.html/vercel.json
npm run check:coverage-include # если добавлял файлы в src/utils|api|components
npm run test:contract          # если трогал API/mock (файлы *contract*)
```
- Старый линт-долг заморожен в `eslint-suppressions.json` (70 файлов, 369 нарушений): новые
  `any`/длинные файлы/лишние параметры/циклы валят `npm run lint`. Файл только уменьшается —
  после исправления `npx eslint . --prune-suppressions`.

## Гейты перед завершением работы (что прогнать — по факту правок)
| Тронул | Прогнать |
|---|---|
| backend java | per-class тесты затронутых классов + 1 интеграционный сосед |
| новый класс / сервис / entity / repository | `ArchitectureBoundariesTest` (12/12, baseline не растёт) |
| миграции | `SnapshotIsolationIntegrationTest`, `FlywayUpgradeIntegrationTest` + чистка БД/stale |
| src/ фронтенд | lint + typecheck:all + vitest (затронутые файлы) + build |
| API-контракт | contract-тесты (mock ↔ real) |
| CI yml | хотя бы `yq`/визуально; полный прогон — только в GitHub Actions |
| гипотеза «ожидает-ci» | `npm run gate:local` локально, затем статус CI после пуша — `ci_status` (инструмент плагина); `ci-watch.mjs` удалён (k5903) |
| CSP/nginx/index.html/vercel.json | `npm run check:csp` (+ `nginx -t` в контейнере) |
| новый файл в src/utils\|api\|components | `npm run check:coverage-include` |

## Отчёт о прогонах — честно (R6)
Пиши числа: «AuthIntegrationTest 10/10», «vitest 935/935». Не прогонял — так и напиши
(«не запускалось: лимит памяти / нет демона»), никогда не выдавай за «зелёное».

## Dev-бэкенд: поднимать отдельным процессом, а не в сессии агента

Проверено 10.12.2026 дважды: бэкенд, запущенный внутри сессии саб-агента или фонового job'а,
умирает вместе с ней — живые проверки падают, отчёты получают «не подтверждено», а ревью
ждёт рестарта по 30–40 минут.

```bash
node scripts/backend.mjs status   # порт 8080 + ответ API одной строкой
node scripts/backend.mjs up       # запуск отдельным процессом (переживает сессию), лог tmp/backend.log
node scripts/backend.mjs down     # остановить
node scripts/backend.mjs wait     # ждать готовности до 120 с
```

Правила:
1. Перед живыми проверками — `status`; если не отвечает — `up`, а не «пропущу».
2. Не запускать `mvn spring-boot:run` внутри сессии саб-агента: процесс умрёт с ней.
3. После `up` один раз прогнать `node scripts/polygon.mjs` — заодно проверка, что данные целы.
4. Если бэкенд менялся (миграция, контроллер) — только после рестарта можно писать в отчёте «live».
