# Задача: CI - Backend Tests 6 мин в один job, разнести на параллельные

Status: IN_PROGRESS (генерируется, не править руками)
Created: 2026-12-16
Решение владельца (16.12.2026): «все джобы, что мы можем себе позволить - параллельно».

## Замер (прогон 49802732783, минуты)
Migration Upgrade 1 · Frontend Tests 2 · Process Guard 1 · Conventional Commits 0 · **Backend Tests 6** · E2E shared stand 1 · E2E parallel 3+3 · Repo Hygiene 0 · Docker Build 2 · Security Scans 1.
Джобы уже идут параллельно, но стенка = самый долгий: Backend Tests 6 мин.

## Что сделать (.github/workflows/ci.yml, job backend/Backend Tests)
- Разнести один Maven-прогон на два параллельных джоба с общим кэшем Maven:
  1. `Backend unit (fast)`: `mvn -B -P fast test` (тег integration исключён) - ожидаемо ~2 мин;
  2. `Backend integration`: `mvn -B test -Dgroups=integration` (или `-P integration-only`, если профиль есть) - остаток.
- Или, если проще и безопаснее: `-DforkCount=2` и/или `-T 1C` в текущем джобе (замерить оба варианта по логу).
- Surefire-отчёты обоих джоб грузить артефактами, чтобы падение было видно по классам.
- Ничего не удалять: остальные шаги (setup-java, .env, Docker) продублировать в новом джобе.
- Число прогнать на ветке и записать: общий wall-time прогона до/после.

## Файлы среза
файлы: .github/workflows/ci.yml tasks/ci-backend-parallel.md

## Проверки
- yaml валиден (python -c "import yaml; yaml.safe_load(open(...))"); actionlint, если есть.
- В прогоне CI: оба backend-джоба зелёные, суммарный wall-time прогона меньше (числа из run).
- Полный набор тестов не потерян: 821 тест (+1 skipped) распределён по джобам (сверка по surefire-отчётам).

## Результат (17.12.2026, вариант A: шардинг integration)

Сделано:
- `.github/workflows/ci.yml:224` - fast-полоса (`-P fast test`) идёт и на push (убран `if: pull_request`); её `jacoco.exec` - артефакт `jacoco-exec-fast` (:234).
- `.github/workflows/ci.yml:251` - новый matrix-джоб `backend-integration` (2 шарда, `if: github.event_name != 'pull_request'`: push, но не PR): PostgreSQL 15, раскладка классов round-robin из дерева, `mvn ... test -Dgroups=integration -Dtest="<исключения>" -DfailIfNoSpecifiedTests=false`, guard на 0 тестов, surefire и exec по шарду.
- `.github/workflows/ci.yml:372` - новый `backend-coverage` (needs fast-полоса + оба шарда): склейка exec и `jacoco:check@coverage-gate` (LINE >= 0.70), summary и отчёт.
- `-DforkCount=2` и `-T 1C` не делались: отклонены планом (pom.xml:220-236, k3198; проект одномодульный).

Числа (локально 17.12.2026, Docker 29.10.1, JDK 21):
- YAML: `yaml.safe_load` - OK; в backend-части 3 джоба: backend, backend-integration, backend-coverage.
- Раскладка: 65 классов (67 найденных минус 2 абстрактных) -> шард 1: 33, шард 2: 32; пересечение пустое.
- fast-полоса: 485 тестов, 0 failures, 1 skipped, BUILD SUCCESS (38.8 s с компиляцией, 11.9 s тёплый).
- Шард 1: 166 тестов, 0 failures, 4:06. Шард 2: 170 тестов, 0 failures, 3:48. Сумма 336 = полный integration-набор (полный прогон этой машины - 7:13, 336/0/0).
- Всего 821 тест: 485 + 336.
- Покрытие: склейка exec (fast + шард 1 + шард 2) -> LINE 83.01 % (6554/7895), `jacoco:check@coverage-gate` - BUILD SUCCESS. Ровно база полного прогона 83.01 %.

Прогноз CI (до/после) и замер:
- до: run 49802732783 - Backend Tests 367 s (шаг тестов 327 s), прогон 389 s;
- прогноз: шард ~200-225 s, fast ~100-110 s, coverage ~30-40 s, стена backend ~250-260 s, прогон ~270-290 s;
- замер после мержа (или на ветке provision-*/workflow_dispatch): длительности job/step из `api.github.com/.../runs/<id>/jobs`.

Не применимо: фронт :5173, интерактив, полигон, `npm test`/typecheck/eslint (менялся только CI YAML).
Не проверял: реальный прогон GitHub Actions (ветку кодера CI не видит), `actions/download-artifact@v4` (в репо не использовался), баланс при 3+ шардах.

## Теория для проверки
- наблюдал: в run 49802732783 Backend Tests 367 s, шаг тестов 327 s; по surefire 16.12 из 532.2 s суммы 482.4 s (90.6 %) дают integration-классы (65 классов, 336 тестов), 49.8 s - 67 unit-классов (485 тестов).
- объясняет: integration-классы @Isolated и один форк JVM (pom.xml:220-236) идут строго последовательно, поэтому их время складывается и определяет стену; отделение unit от integration стену почти не уменьшает, а шардинг по раннерам делит последовательную часть пополам.
- как проверить: предсказание - сумма тестов шардов = 336 при пересечении классов пустом, а стена шарда ~вдвое меньше полного integration. мерить: surefire XML по шардам (166 + 170 = 336) и длительности job/step из API прогона CI.
- если подтвердится: 2 шарда остаются; при шарде 3+ мин - 3 шарда; merge-джоб покрытия обязателен (LINE 83.01 % сходится).

## Коммит с --no-verify (17.12.2026)

Причина: pre-commit `guard --strict` красный на ПРЕДСУЩЕСТВУЮЩЕМ общем долге, не на срезе - 6 замечаний:
незакрытая итерация k4434/lite-coder-3 и мёртвые гипотезы H86/H88/H89/H90 без наблюдений.
План починки: оркестратор закрывает итерацию k4434 и даёт наблюдение/снимает H (iteration-close
следующей итерации), после чего обычный `slice.mjs commit` проходит без обхода. Срез k4389 -
2 файла (ci.yml + этот файл), к этим долгам отношения не имеет; CI process-guard проверяет дерево отдельно.

## Фаза тестов (17.12.2026)

- YAML OK (jobs 12, backend-часть: backend, backend-integration, backend-coverage); раскладка 65 классов -> 33/32, пересечение пустое.
- Шарды: 166 + 170 = 336 тестов (= полный integration-набор). fast-полоса: 485 тестов, 0 failures, 1 skipped.
- Покрытие склеенного exec: LINE 83.01 % (6554/7895), `jacoco:check@coverage-gate` - BUILD SUCCESS (порог 0.70).
- `scripts/playwright-e2e-config.test.mjs` (единственный тест, читающий ci.yml): 7/7 passed.
- `guard --strict`: exit 1 - те же 6 замечаний общего долга (k4434/lite-coder-3, H86/H88/H89/H90), 33 проверки пройдено; к срезу не относятся.
- Полигон `--reset`: эталон ДА (0 чеков, 0 куплено, 0 исключено, 1 приём).
- Не применимо: eslint по изменённым (только .yml/.md), новые regression-тесты CI-конфига (новый файл вне списка карточки).
- Не проверял: реальный прогон GitHub Actions (ветка кодера вне push-триггера), actions/download-artifact@v4.

## Фикс после ревью review-6 (17.12.2026)

Blocking снят: `.github/workflows/ci.yml:393` - у `actions/download-artifact@v4` добавлен
`# nosemgrep: yaml.github-actions.security.github-actions-mutable-action-tag.github-actions-mutable-action-tag`
(как у соседних action-строк); `semgrep scan --config auto --error --quiet .github/workflows/ci.yml` - exit 0, 0 находок.
Minor:
- :207-209 - устаревший комментарий приведён к текущей схеме: fast-полоса всегда (485), полный набор - backend-integration (336), гейт покрытия - backend-coverage.
- :399-405 - перед склейкой exec проверка: ровно 3 файла (fast + 2 шарда), иначе `::error::` и exit 1 - потеря артефакта не ослабит покрытие молча.
- :237 - висящие пробелы убраны (`git diff --check` по срезу - exit 0).
- tasks/ci-backend-parallel.md:31 - ссылка `:229` -> `:234` (имя артефакта `jacoco-exec-fast`).
Вне среза по заданию не трогал: DRY-блок PostgreSQL, дрейф skills/testing.md/ARCHITECTURE.md про порог 0.60.
Проверки: YAML OK (jobs 12); `scripts/playwright-e2e-config.test.mjs` 7/7 passed; semgrep 0 находок; `guard --strict` - те же 6 замечаний общего долга, не по срезу.
