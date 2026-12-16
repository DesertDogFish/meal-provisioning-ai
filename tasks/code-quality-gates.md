# Задача: гейты качества кода — искоренение говнокода и проверка соответствия паттернам

Status: READY (генерируется, не править руками)
Created: 2026-12-16
Closed:

## Цель

Сделать качество кода и соответствие архитектурным/доменным паттернам проверяемым машинно, с приоритетом
**избавления от говнокода**: мёртвый код, дубли, раздутые/сложные модули, подавленные нарушения, слабые тесты
и нарушения слоёв должны находиться и вычищаться, а новый код не должен добавлять те же проблемы.
Гейт по новому/изменённому коду — блокирующий; легаси — baseline/ratchet только вниз; все гейты видны в дашборде
с честным статусом и свежестью.

## Исходное состояние (проверено 16.12.2026)

Уже есть: ESLint (`boundaries` слоёв, `no-explicit-any`, `max-lines` 500, `max-params` 5, `import-x/no-cycle`,
hex-литералы, запрет импорта mockData/AppContext вне api, `eslint-suppressions.json` как ratchet), dependency-cruiser +
`dep-budget`, jscpd + `dup-budget`, TypeScript strict + `typecheck:no-any`, ArchUnit (12 правил, ADR 18), покрытие
(Vitest per-file/modules, JaCoCo), Semgrep/`npm audit`/Trivy/dependency-review, `check-csp`, `check-mock-isolation`,
`check-coverage-include`, guard (заглушки тестов, бюджеты), commitlint, CI-джобы `process-guard`, `backend`, `frontend`,
`e2e`, `e2e-stand`, `docker`, `security`, `hygiene`, `commitlint`.

Чего нет / болит (числа на момент создания):
- ESLint работает без типов: нет `no-floating-promises`, `no-misused-promises`, `await-thenable`,
  `switch-exhaustiveness-check`, `consistent-type-imports` → async-паттерны ошибок не ловятся.
- Нет машинных правил под паттерны проекта: `fetch`/`axios` вне `src/api`, `localStorage`/IndexedDB/Dexie вне
  разрешённых слоёв, `dangerouslySetInnerHTML`/`innerHTML`/`eval`, запрет `mockServer`/`mockPersistence` в прод-коде,
  запрет глубоких относительных импортов, запрет расчётов/форматирования чисел в обход хелперов.
- Нет анализа мёртвого кода/экспортов/зависимостей (`knip`): известный пример — `TripDayShoppingTab.tsx`
  импортируется только тестом (k3954); `depcheck` в CI не запускается.
- Нет проверок «качество тестов»: `.skip`/`.only`, тесты без ассертов, условные ассерты, diff-coverage изменённых строк,
  property-тесты, мутационное тестирование.
- Бюджеты сложности/дублей гуляют у края: complexity 81 при лимите 80 (долг k3028), дубли 3.77% при лимите 3.8%,
  `eslint-suppressions.json` скрывает старый долг; `npm run lint` имеет `--max-warnings 192`.
- Бэкенд: нет ErrorProne/NullAway/Squawk (безопасность миграций), ArchUnit не расширяется под новые паттерны.
- Дашборд отражает только часть гейтов (см. отдельный разбор 16.12.2026): нет typecheck/no-any/CSP/mock-isolation/
  coverage-include, MD-проверок, Semgrep/Trivy/audit, ArchUnit, e2e/contract, hygiene/commitlint, drift/tools-map;
  статусы «ок» считаются по устаревшим артефактам; `practices: размер ≤ 6 КБ` при `maxKb = 18` (k3861).

## Принципы (обязательны)

1. **Clean as you code:** новый/изменённый код блокируется новым правилом сразу; легаси — через baseline/
   suppressions/бюджеты, которые можно только уменьшать (ratchet). Никаких «включим всё в error и починим потом».
2. **Правило = исполняемая проверка, а не проза:** у каждого правила есть id, сообщение с причиной и ссылкой на
   ADR/правило (`skills/coding-rules.md`, `ARCHITECTURE.md`), владелец и способ подавления только с причиной/карточкой/сроком.
3. **Удаление говнокода — часть DoD:** гейт без вычищенного существующего долга (или явного плана burn-down с числами)
   не считается сделанным. После подключения правила — отчёт «было/стало» числами.
4. **Дёшево и детерминированно — в блокирующий CI; тяжёлое (мутации, nightly) — по расписанию/триггеру.**
5. **Каждый гейт отражается в дашборде** с актуальным статусом (прогон/дата/факт/бюджет), «не запускалось» честно
   пишется как «не запускалось», а не зелёное.
6. Не ослаблять существующие бюджеты и не трогать походы владельца (тесты — полигон 37 / фикстура).

## Декомпозиция (при запуске оркестратор режет на карточки/срезы)

- **Срез 1 — Baseline + чистка:** инвентаризация, `knip`, удаление мёртвого кода/экспортов/зависимостей, снятие
  устаревших suppressions/долга, замер чисел.
- **Срез 2 — Type-aware ESLint + паттерн-правила:** type-checked правила + ESLint/Semgrep фитнес-функции под ADR.
- **Срез 3 — Новый код и тесты:** clean-as-you-code проверка изменённых файлов, sonarjs/сложность/дубли, ESLint для
  vitest, diff-coverage ≥80%, property-тесты; вычистить худшие hotspots.
- **Срез 4 — Глубокие проверки:** мутационное тестирование ядра (Stryker/PIT), бэкенд (ErrorProne, Squawk, ArchUnit).
- **Срез 5 — Дашборд/реестр гейтов и отчёт.**

## Подзадачи

- [x] 1. **Инвентаризация и baseline (первый шаг, числами).** Прогнать и записать в задачу/карточку:
      `npm run lint`, `node scripts/lint-budget.mjs`, `node scripts/dup-budget.mjs`, `node scripts/dep-budget.mjs`,
      `npm run typecheck:all`, `npm run test:scripts`, `npm run test:coverage`; установить и прогнать `knip` (report);
      выписать: мёртвые файлы/экспорты/зависимости, количество записей в `eslint-suppressions.json`, top-20 файлов
      по размеру/сложности, худшие дубли, `.skip`/`.only`/тесты без ассертов, количество `TODO`/`@ts-ignore`/mock-импортов.
      Файлы: `tasks/code-quality-gates.md` (Заметки), карточка. Приёмка: таблица «метрика → факт → цель» с командами.
- [ ] 2. **Мёртвый код и зависимости (`knip`).** Добавить `knip` (devDependency + конфиг/скрипт `knip` в package.json),
      настроить entry/project для `src/`, `scripts/`, тестов, Vite/Vitest/Playwright; убрать реально мёртвое
      (минимум `TripDayShoppingTab.tsx` — сверить k3954; неиспользуемые экспорты/зависимости), обновить
      `package-lock.json`; добавить шаг в CI (`npm run knip` / `npx knip`) с бюджетом или allowlist для осознанных исключений.
      Файлы: `package.json`, `package-lock.json`, `knip.json`/`knip.ts`, `.github/workflows/ci.yml`, удаляемые файлы,
      tests/импорты. Приёмка: `knip` показывает 0 новых проблем (или allowlist с причиной), удалённое не ломает
      `npm run typecheck:all`, `npm run test`, `npm run build`, `npm run test:scripts`; числа удалённого — в отчёт.
- [x] 3. **Type-aware ESLint.** В `eslint.config.js` включить `parserOptions.projectService: true` (или project) и правила
      `@typescript-eslint`: `no-floating-promises` (error для нового кода), `no-misused-promises`, `await-thenable`,
      `switch-exhaustiveness-check`, `consistent-type-imports`, `no-unnecessary-type-assertion`; `no-unsafe-*` и
      `no-unnecessary-condition` — сначала warn/бюджет. Зафиксировать baseline (suppressions/budget), проверить время
      `npm run lint` (CI timeout 15 мин) и отсутствие ложных срабатываний в тестах/скриптах.
      Файлы: `eslint.config.js`, `eslint-suppressions.json`, `scripts/lint-budget*.json`, `package.json`.
      Приёмка: `npm run lint` зелёный (или baseline-бюджет), новая фикстура с плавающим промиcом/мисузом падает,
      старые нарушения не растут (ratchet), время линта записано.
- [ ] 4. **Паттерны проекта как исполняемые правила (ESLint + Semgrep).**
      ESLint (`no-restricted-imports`/`no-restricted-syntax`/`boundaries`/`no-restricted-globals`):
      `fetch`/`axios`/`XMLHttpRequest` — только `src/api/**`; `localStorage`/`sessionStorage`/IndexedDB/`Dexie` — только
      в разрешённых storage/db/offline-модулях; `mockServer`/`mockPersistence`/`mockData` — запрещены в прод-коде;
      `dangerouslySetInnerHTML`/`innerHTML`/`eval`/`new Function` — запрещены; глубокие относительные импорты (`../../..`);
      страницы не импортируют другие страницы; `components` не ходят в `api/db/repositories/pages` (сверить текущие policy);
      для домена — запрет `String(number)`/`.toFixed` в JSX-тексте вместо `formatNum`/`formatQty` (где применимо).
      Semgrep custom rules (`semgrep/rules/*.yml`): те же/кросс-языковые паттерны (в т.ч. бэкенд: голые `new Date()` в
      доменной логике, отсутствие `Idempotency-Key` в новых POST-клиентах, опасные SQL/секреты), каждое правило с
      `id`, сообщением и ссылкой на ADR; подключить к CI (`semgrep --config semgrep/rules.yml --error`), не отключать
      `--config auto`. Каждое правило — фикстура (нарушает/не нарушает) + запись в `skills/coding-rules.md`/`ARCHITECTURE.md`.
      Файлы: `eslint.config.js`, `semgrep/rules/*.yml`, `.github/workflows/ci.yml`, `skills/coding-rules.md`,
      `ARCHITECTURE.md`, `eslint-suppressions.json`. Приёмка: на фикстурах правила ловят нарушение и не ловят разрешённый
      паттерн; существующие нарушения либо исправлены, либо в suppressions/baseline с причиной; рост запрещён.
- [ ] 5. **Clean-as-you-code: сложность/дубли только по новому коду.** Добавить `eslint-plugin-sonarjs` (или
      эквивалент: cognitive-complexity ≤15, `no-identical-functions`, `no-duplicate-string`, `no-nested-ternary`) +
      `max-depth`, `max-lines-per-function`, `max-statements` — как **бюджет/только изменения**, не на весь легаси.
      Написать/расширить скрипт проверки изменённых файлов (`git diff` против базовой ветки / PR base) для lint/дублей/
      сложности; в CI и локально; baseline в suppressions/бюджетах только вниз. Вычистить top-худшие существующие
      hotspots (список из п.1; минимум — снять долг complexity 81>80 и довести дубли ниже бюджета с запасом; suppressions
      уменьшить, `--prune-suppressions`). Файлы: `eslint.config.js`, `scripts/quality-new-code.mjs` (или аналог),
      `package.json`, `eslint-suppressions.json`, `scripts/lint-budget.json`, `scripts/dup-budget.json`, worst-файлы.
      Приёмка: новый файл с функцией >15 cognitive / дублем > N строк падает; существующий долг уменьшен на число N
      (было/стало в отчёте); `npm run lint`, `dup-budget`, `lint-budget`, `test` зелёные.
- [ ] 6. **Качество тестов.** Добавить `eslint-plugin-vitest` (или эквивалент): `no-only-tests` (error), `no-disabled-tests`/
      `no-skipped-tests` с требованием ссылки на карточку (R4), `expect-expect`, `no-conditional-expect`, `no-identical-title`;
      убрать `.only`/безусловные `.skip`, починить/завести карточки на тесты без ассертов (guard-проверка «заглушек»
      уже есть — сверить, что не дублируем). Добавить diff-coverage: по изменённым файлам/строкам ≥80% (скрипт на базе
      `coverage/coverage-summary.json`/lcov + `git diff`; учитывать покрытие только нового/изменённого кода, легаси не
      красит). Добавить `fast-check` и property-тесты на инварианты ядра: округления денег/ккал, сумма частей = целое,
      конверсии единиц, форматирование (`formatNum`/`formatQty`), слияние/снепшоты — по 2–3 свойства на модуль.
      Файлы: `eslint.config.js`, `scripts/diff-coverage.mjs` (или аналог), `package.json`, `*.test.ts`, `tests-*.md` по
      правилу 9. Приёмка: правило ловит `.only`/`.skip`/тест без ассерта; diff-coverage считает % по изменению (есть
      фикстура); property-тесты зелёные и ловят искусственно внесённый баг; отчёт числами.
- [ ] 7. **Мутационное тестирование ядра.** Stryker (`@stryker-mutator/core` + vitest runner) для `src/utils/**` и
      расчётов/форматтеров, PIT для `backend` service-расчётов (деньги/ккал/состав/округления). Запуск — не на каждый
      коммит: nightly/по триггеру/локально по затронутым модулям; порог mutation score выставить после baseline
      (ratchet вверх). Вычистить выживших мутантов, которые показывают дыры в тестах (добавить ассерты/кейсы).
      Файлы: `stryker.config.*`, `package.json`, `backend/pom.xml` (PIT), CI/nightly, тесты ядра.
      Приёмка: baseline mutation score записан, отчёт по ядру, дыры закрыты тестами, время прогона уложено в лимит
      (не блокирует PR в первые итерации — nightly/сигнал; перевод в блокирующий — отдельным решением после стабилизации).
- [ ] 8. **Бэкенд-статический анализ и миграции.** ErrorProne (и при желании NullAway) в Maven-компиляции; SpotBugs —
      по решению после замера шума (baseline); расширить ArchUnit новыми паттернами (например, сервис не возвращает
      entity/контроллер без логики — только если правило реально проверяемо и не дублирует существующие 12); Squawk
      для Flyway-миграций в CI (опасные `ALTER TABLE`/локи/`NOT NULL` без default — блокировать или явный allowlist);
      `mvn test`/`coverage-gate` остаются зелёными; легаси-находки — baseline с карточками. Файлы: `backend/pom.xml`,
      `ArchitectureBoundariesTest.java`, CI, `backend/README.md`/`ARCHITECTURE.md` §Testing Strategy. Приёмка: сборка и
      бэкенд-тесты зелёные, новые нарушения блокируются (фикстура/тест), Squawk-прогон по миграциям записан числами.
- [ ] 9. **Дашборд и единый реестр гейтов.** В `scripts/dashboard.mjs` + `docs/dashboard.md` добавить единый реестр
      качества: все гейты из CI/хуков/локальных скриптов (список ниже в «Реестр») в таблице «гейт → где enforced →
      что защищает → бюджет/порог → последний статус+дата → источник», с честным «не запускалось» и свежестью;
      добавить новые гейты (type-aware ESLint, pattern-rules, knip, sonarjs/diff-coverage, vitest-lint, mutation,
      ErrorProne/Squawk, ArchUnit). Убрать ложное «ок» по устаревшим артефактам (coverage/bundle/CI), поправить
      `practices: размер` (6 vs 18 КБ, k3861). Обновить `skills/coding-rules.md` (таблица правил/инструментов) и
      `ARCHITECTURE.md` §Testing Strategy/«Бюджеты качества» в этой же сессии. Файлы: `scripts/dashboard.mjs`,
      `scripts/dashboard-sections.test.mjs`, `docs/dashboard.md`, `skills/coding-rules.md`, `ARCHITECTURE.md`.
      Приёмка: в дашборде видны все гейты с числами; тест секции зелёный; устаревший факт помечен; ручных правок
      `docs/dashboard.md` нет (только генератор).
- [ ] 10. **Отчёт, тесты новых скриптов, закрытие по флоу.** Прогнать тесты новых правил/скриптов (`npm run test:scripts`,
      `npm run test`, `npm run test:coverage`, `npm run typecheck:all`, `npm run lint`, `node scripts/guard.mjs --strict`,
      бэкенд `mvn test` при наличии Docker/БД; полигон вернуть). Отчёт с числами «было/стало» по каждому гейту,
      независимое ревью, запись в `tasks/reviews.jsonl`, `iteration-close`/ретро, закрытие файла в `tasks/done/2026-12/`.
      Приёмка: все подзадачи `[x]`, числа в карточке и файле, guard strict чист, внешние блокеры (например, красный
      CI/пуш k3989) перечислены отдельно, а не замаскированы.

## Реестр гейтов (для п.9; полный список, который должен быть в дашборде)

- Процесс: guard, spawn-guard, drift, iterations, kanban verify, tools-map check, process-guard CI, test:scripts.
- Frontend: ESLint (`npm run lint`), lint-budget (вкл. max-warnings 192), typecheck (app/e2e/node: `typecheck:all`),
  typecheck:no-any, coverage-gate/coverage.include, per-file coverage, dep-budget, dup-budget, check:csp,
  check-mock-isolation, mock-isolation dist, bundle-size, `npm audit` (high prod), MD whitelist/links, build, test:coverage,
  новые: type-aware ESLint, pattern rules ESLint/Semgrep, knip, sonarjs/clean-as-you-code, vitest-lint, diff-coverage,
  Stryker (nightly/ядро).
- Backend: `mvn test` (JUnit, ArchUnit 12+ правил, EconomicConsistencyTest, ArchUnit frozen baseline), JaCoCo
  coverage-gate, migration-upgrade job, ErrorProne/NullAway, Squawk, PIT (nightly), docker compose config/build.
- Безопасность/гигиена: Semgrep (auto + custom rules), Dependency Review (PR), Trivy FS scan, `npm audit`,
  Conventional Commits (commitlint), BOM/Java version/dup Flyway migrations (hygiene).
- E2E/контракт: e2e (parallel shards), e2e-stand, contract-nightly, e2e-nightly, parity (full_diff), review-гейт
  (approve/block в `tasks/reviews.jsonl`), flow-гейт карточки (plan/approve/report/tests).
- Локальные хуки: pre-commit (guard/staged-scope/бюджеты), commit-msg, pre-push (coverage-include + ci-local).

## Проверки (команды и ожидаемые числа)

- До изменений: зафиксировать факты п.1 (числа в карточке).
- `npm run lint` (0 errors; warnings ≤192), `node scripts/lint-budget.mjs`, `node scripts/dup-budget.mjs`,
  `node scripts/dep-budget.mjs`, `npm run typecheck:all`, `npm run build`, `npm run test`, `npm run test:coverage`,
  `npm run test:scripts`, `npx knip`, `semgrep scan --config semgrep/rules.yml --error` — все зелёные/в бюджете.
- Фикстура нарушения (временный файл/тестовый пример): новое правило падает RED, после удаления фикстуры — GREEN.
- Бэкенд: `cmd.exe /c "mvn -B -o test"` (Docker/БД по `skills/testing.md`), `mvn -P coverage-gate verify`, Squawk-прогон.
- `node scripts/guard.mjs --strict` (или честный отчёт о внешних блокерах), `node scripts/polygon.mjs --reset`.
- Дашборд: `node scripts/dashboard.mjs --write` → `docs/dashboard.md` без ручных правок, тесты секции зелёные.

## Риски и как их обходить

- Type-aware ESLint замедляет линт (CI timeout 15 мин) и может дать ложные срабатывания в тестах/скриптах —
  замерять время, исключать тестовые/скриптовые конфиги по необходимости, включать правила постепенно (warn→error).
- Шум на легаси: не включать всё в error сразу; baseline/suppressions только вниз; новые нарушения — блок.
- `knip` ложные срабатывания (динамические импорты Vite, entry-точки, Playwright) — явные entry/project/allowlist с причиной.
- Semgrep custom rules: ложные срабатывания на легитимные паттерны — писать фикстуры, подавление только с причиной/карточкой.
- Мутационные тесты медленные/флейкие (тайминги/рандом) — только ядро без БД/сети, детерминированные фикстуры, nightly.
- ErrorProne/Squawk на легаси — baseline/allowlist, иначе сборка встанет; сначала сухой прогон.
- Конфликт с другими потоками в `eslint.config.js`/CI/`package.json`: один владелец файла на срез; координировать с активными карточками.
- Гейт может стать «красным фоном», если его числа не отражаются в дашборде — статус каждого гейта и свежесть обязательны (п.9).
- Правила нельзя ослаблять без waiver (AGENTS); подавления — только вниз; `eslint-suppressions.json` чистится `--prune-suppressions`.
- Внешние блокеры репозитория (красный CI, невозможность пуша k3989, открытые карточки k3954/k3861) — фиксировать отдельно,
  не подгонять код под них.

## Заметки

- [BOARD] 16.12.2026: создано по запросу владельца — «приоритет на то, чтобы избавлялись от говнокода; проверять качество
  кода и соответствие паттернам». Код не писался, карточка в Todo, Status: READY. Реализация — после апрува и запуска
  флоу (режим full: план → апрув → реализация → отчёт → тесты → ревью → Done); при старте декомпозировать на срезы/дочерние
  карточки (см. «Декомпозиция»), чтобы кодер не получил задачу больше захода.
- [BOARD] Связанные карточки: k3954 (мёртвый TripDayShoppingTab), k3861 (бюджет практик в дашборде), k3980 (дубли),
  k4000 (semgrep-находки), k3474 (чистка комментариев — не смешивать). Дашборд-реестр гейтов (п.9) закрывает пробел,
  найденный 16.12.2026 (в дашборде отражена только часть гейтов).
- Решение по приоритету: сначала п.1–2 (измерить и вычистить мёртвое), затем п.3–4 (не пускать новые нарушения паттернов),
  потом п.5–6 (сложность/дубли/тесты), затем п.7–8 (мутации/бэкенд), финал — п.9–10 (дашборд/отчёт).

- [BOARD] 16.12.2026, срез A (coder-19): baseline снят на HEAD 14aebeb6 (= origin/main), worktree wt-coder-19. Ниже - факт прогонов, не пересказ.

| Метрика | Факт 16.12 | Цель (ratchet) | Команда |
|---|---|---|---|
| ESLint | 0 errors, 175 warnings, 10.8 с | warnings только вниз (лимит 192) | `npm run lint` |
| lint-budget | complexity 81 (бюджет 80, долг k3028), max-lines 20 (бюджет 21, долг +1 k3028), no-console 0, no-any 0, todo 0 | бюджеты не поднимать; долг закрыть в срезе 5 | `node scripts/lint-budget.mjs` |
| Дубли | 3.77% (clones 313, lines 3859) при бюджете 3.8% | ≤ 3.5% в срезе 5 | `node scripts/dup-budget.mjs` |
| Зависимости | 0 нарушений (no-circular 0, components→api 0, components→pages 0) | 0 | `node scripts/dep-budget.mjs` |
| Typecheck | зелёный, 8.4 с | держать | `npm run typecheck:all` |
| Coverage | 313 файлов / 2470 тестов passed; строки 95.51% (4809/5035), statements 93.09%, functions 93.9%, branches 83.84%; 161 файл в отчёте; 9.18 с | не снижать | `npm run test:coverage` |
| test:scripts | КРАСНЫЙ на базе: 2 файла / 12 тестов упали, 1014 passed, 2 skipped, 183 с (чужой долг - guard/iteration-close тесты) | свои тесты гонять точечно; чужой долг не мой | `npm run test:scripts` |
| knip | 0 файлов, 99 экспортов, 30 типов (после настройки и удаления 5 мёртвых компонентов) | `scripts/knip-budget.json` только вниз | `node scripts/knip-budget.mjs` |
| suppressions | 103 файла / 104 записи | только вниз | `eslint-suppressions.json` |
| .skip / .only | 16 / 0 (все .skip - e2e) | .skip разобрать в срезе 6 | `e2e/**` |
| Покрытие baseline модулей | components 96.1, pages 100, backend 82.8 | не снижать | `scripts/coverage-baseline.json` |
| Размер кода | src: 740 файлов (424 прод + 316 тестов), 3952 КБ | - | `ops_glob details` |

- knip-решения: entry - `src/main.tsx`, `scripts/**/*.mjs`, `e2e/**/*.ts`; project - `src/scripts/e2e`; ignoreDependencies - `dependency-cruiser` (вызывается путём из dep-budget) и `tailwindcss` (через @tailwindcss/vite + CSS @import); ignoreBinaries - `netstat/tasklist` (scripts/backend.mjs, Windows); `duplicates` исключены из гейта (named+default - стиль, не мёртвый код).
- Срез A удалил 5 мёртвых компонентов (knip: 0 ссылок в src/e2e/scripts, кроме собственного файла): `src/components/addMeal/AddMealCategorySelect.tsx`, `src/components/addMeal/AddMealPickList.tsx`, `src/components/AddProductPicker.tsx`, `src/components/ResolutionCard.tsx`, `src/components/ThemeToggle.tsx`.
- После удаления: ESLint 173 warnings (было 175), 0 errors; typecheck зелёный.

- [BOARD] 16.12.2026, срез B (coder-19): type-aware ESLint включён для `src/` (`projectService`, `tsconfigRootDir`). Шесть правил в error: `no-floating-promises`, `no-misused-promises`, `await-thenable`, `switch-exhaustiveness-check`, `consistent-type-imports`, `no-unnecessary-type-assertion`.
- Baseline через bulk suppressions (ESLint 10): подавлено 387 новых нарушений; `eslint-suppressions.json` 104 записи / 103 файла → 276 записей / 222 файла. Ratchet дальше только вниз.
- Нарушения по правилам: no-unnecessary-type-assertion 246 (84 файла), no-misused-promises 69 (38), consistent-type-imports 33 (27), no-floating-promises 29 (17), await-thenable 5 (2), switch-exhaustiveness-check 5 (4).
- Не включены: `no-unsafe-*` (member-access 824, assignment 353, call 108, return 93, argument 65) и `no-unnecessary-condition` 513 - всего 1956; для warn нет запаса max-warnings (182 при лимите 192), нужен отдельный бюджет/burn-down срез.
- `e2e/` и корневые config-файлы вне type-aware: projectService не находит `tsconfig.e2e.json`/`tsconfig.node.json` автоматически (ошибка «was not found by the project service»); они линтятся как раньше, без типов. Расширение - отдельным решением через allowDefaultProject.
- Фикстуры: `src/test/quality-fixtures/{floating,misused,allowed}.ts` + `scripts/eslint.fixtures.config.mjs`; тест `scripts/eslint-type-rules.test.mjs` (1 passed, 2.3 с) доказывает RED на floating/misused и GREEN на allowed.
- Время lint: 27.4 с (было 10.8 с) - в лимите CI 15 мин. Warnings 182 (после merge origin/main), лимит 192.

## Результаты (заполнить при закрытии)

### Срез A (16.12.2026, coder-19): baseline + knip-гейт

- Baseline-таблица - в «Заметках». Числа сняты на HEAD 14aebeb6.
- knip 6.56.0 подключён: `knip.json`, `scripts/knip-budget.mjs`, `scripts/knip-budget.json` (бюджет: exports 99, types 30), `scripts/knip-budget.test.mjs` (6 тестов), npm-скрипты `knip`/`knip:budget`, CI-шаг в frontend job.
- Гейт: любой новый тип нарушения считается нулевым и блокируется; бюджет можно только опускать (`--update`).
- Удалено 5 мёртвых компонентов (список - в «Заметках»).
- Проверки: `node scripts/knip-budget.mjs` - exit 0, бюджет соблюдён; `vitest knip-budget.test.mjs` - 6/6 passed; `npm run lint` - 0 errors, 173 warnings; `npm run typecheck:all` - зелёный.
- Не сделано: чистка 99 экспортов / 30 типов (baseline под ratchet, отдельные срезы); TripDayShoppingTab - вне scope (k3954).
- Чужой долг: `npm run test:scripts` на базе красный (2 файла / 12 тестов) - не мой; мой тест зелёный точечно.
- файлы: src/components knip.json scripts/knip-budget.* package.json package-lock.json .github/workflows/ci.yml tasks/code-quality-gates.md

### Срез B (16.12.2026, coder-19): type-aware ESLint

- `eslint.config.js`: `projectService` для `src/**`; шесть правил error; фикстуры исключены из обычного линта (правила off только для них).
- Baseline: 387 нарушений подавлено (276 записей / 222 файла в `eslint-suppressions.json`). Дальше - только вниз.
- `no-unsafe-*`/`no-unnecessary-condition`: 1956 нарушений, не включены - отдельный бюджетный срез (числа в «Заметках»).
- Фикстура: `scripts/eslint-type-rules.test.mjs` - 1 passed (`no-floating-promises`, `no-misused-promises` ловятся; `allowed` чист).
- Проверки: `npm run lint` - 0 errors, 182 warnings (лимит 192), 27.4 с; `npm run typecheck:all` - зелёный; `node scripts/knip-budget.mjs` - бюджет соблюдён (99/30).
- файлы: eslint.config.js eslint-suppressions.json scripts/eslint.fixtures.config.mjs scripts/eslint-type-rules.test.mjs src/test/quality-fixtures tasks/code-quality-gates.md

- [BOARD] 16.12.2026, срез C (coder-19): паттерн-правила ESLint. Включено: HTTP только src/api (fetch/XMLHttpRequest/axios); mockServer/mockPersistence/mockData/AppContext только src/api; XSS (dangerouslySetInnerHTML/innerHTML/eval/new Function); хранилище не из UI; глубокие относительные импорты 4+; страницы не импортируют страницы (boundaries). Нарушений новых правил после включения: 0 (lint 0 errors, 182 warnings).
- Исключения с причиной: хранилище - AuthProvider.tsx (8), LoginPage.tsx (4), useSyncQueuePage.ts (2) - текущий долг, вынос в слой отдельной карточкой; XSS - BrandMark.tsx (2) и RecipeCategoryArt.tsx (1) - статичный SVG без входа пользователя.
- Границы: из policy pages убрано pages (0 нарушений). Сужение components→api отклонено: 25 существующих нарушений, политику не менял - отдельная карточка.
- Глубокие импорты: 22 в 10 файлах (ровно 3 уровня, src/pages/mobile/**) остаются - в проекте нет alias; правило банит 4+ уровня. Alias - отдельная карточка.
- .toFixed: 6 в 3 файлах (mockEmis 3, NumberField 2, RecipeCookMobile 1), все вне JSX-текста - правило не применимо, не включено.
- Фикстуры: scripts/eslint-pattern-rules.test.mjs - 5 tests passed; scripts/eslint-type-rules.test.mjs - 1 passed.

- [BOARD] 16.12.2026, срез D (coder-19): Semgrep custom rules. `semgrep/rules/backend.yml` - 2 правила (`new Date()` в прод-коде; конкатенация SQL/JPQL), фикстуры `semgrep/rules/backend.java` (2/2 tests passed), скан по репо: 0 findings, exit 0. CI security job: `semgrep --test` своих правил + `scan` рядом с `--config auto` (auto не отключён). скан своих правил - по `backend/src/main/java` (фикстуры и бэкенд-тесты вне цели). Бэкенд-тесты исключены из правил: 11 находок в тестовых SQL-хелперах - легитимная тест-инфраструктура.

### Срез C (16.12.2026, coder-19): паттерн-правила ESLint

- `eslint.config.js`: новые запреты и ужесточение boundaries; фикстуры и тестовые файлы исключены из синтаксических правил.
- Нарушения новых правил: 0. Отложено с числами: storage в UI 14 реальных в 3 файлах (исключены), XSS 3 (исключены), глубокие импорты 3 уровня 22 в 10 файлах (разрешены до alias), `components → api` 25 (политика не сужена).
- Проверки: `npm run lint` - 0 errors, 182 warnings, 27 с; `npm run typecheck:all` - зелёный; `npm run test` - 313 файлов / 2470 тестов; `node scripts/knip-budget.mjs` - бюджет 99/30 соблюдён.
- Semgrep custom rules (вторая половина п.4) - не в этом срезе.
- файлы: eslint.config.js scripts/eslint-pattern-rules.test.mjs src/pages/PrintDocumentView.test.tsx src/styles/brand-mark.contrast.test.ts skills/coding-rules.md tasks/code-quality-gates.md

### Срез D (16.12.2026, coder-19): Semgrep custom rules

- `semgrep/rules/backend.yml`: `provision.backend.no-bare-new-date` (0 находок), `provision.backend.no-native-sql-concat` (0 находок после исключения тестов).
- Фикстуры: `semgrep/rules/backend.java` - 2/2 tests passed (Docker `semgrep/semgrep` 1.188.0).
- CI security job: `--test` своих правил + `scan` рядом с `--config auto`.
- Фронтовые паттерны не дублируются в Semgrep: один владелец - ESLint (принцип 5).
- файлы: semgrep/rules/backend.yml semgrep/rules/backend.java .github/workflows/ci.yml skills/coding-rules.md tasks/code-quality-gates.md

- [BOARD] 16.12.2026, фикс по block review-30: auto-скан Semgrep падал на намеренно уязвимой фикстуре `semgrep/rules/backend.java` (4 blocking: `jpa-sqli` и `formatted-sql-string`). Решение - точные `nosemgrep`-аннотации с реальными id auto-правил (после уточнения: `java.lang.security.audit.sqli.jpa-sqli.jpa-sqli`). Проверки: `semgrep scan --config auto --error semgrep/rules/backend.java` -> 0 findings; `semgrep --test --config semgrep/rules semgrep/rules` -> 2/2 passed; скан прода -> 0 находок (288 файлов).
- Известный долг tooling (P3, завести карточку): `parseAllowedFiles` (scripts/lib/staged-scope.mjs:13) не принимает `.semgrepignore` - расширение 12 букв > 10; поэтому запись в `.semgrepignore` нельзя закоммитить через slice.mjs.

