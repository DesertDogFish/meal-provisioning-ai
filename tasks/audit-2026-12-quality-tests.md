# Задача: аудит 2026-12 — качество и тесты

Status: READY
Created: 2026-12-07
Closed:
Источник: аудит проекта 07.12.2026 (ветка `main`, коммит `a2db49f2`), направление «качество и тесты».
Связанные задачи: `audit-2026-12-ci-lint.md` (11 lint-errors), `audit-2026-12-architecture.md` (размер файлов), `audit-2026-12-performance.md` (профилирование).

## Цель
Сделать качество измеримым и управляемым: снизить 6251 warning, закрыть дыры в покрытии, убрать противоречивые тестовые артефакты и мусор из репозитория, зафиксировать политику «warning'ы не копятся».

## Факты (проверено 07.12.2026)

### 1. Warning-и: 6251, из них 4163 — `any`
- `npm run lint` → 11 errors + **6251 warnings** (errors — см. `audit-2026-12-ci-lint.md`).
- Разбивка warning'ов (07.12.2026, после исключения `.worktrees/` из линта):
  - `@typescript-eslint/no-explicit-any` — **397**;
  - `@typescript-eslint/no-unused-vars` — **199**;
  - `import-x/order` — **109**;
  - `jsx-a11y-x/*` — **85** (сумма по всем a11y-правилам);
  - `react-hooks/exhaustive-deps` — **5**;
  - `no-console` — **6**.
  - До фикса конфига было **6251** warning: **5450** из них давали вложенные `.worktrees/` (2077 файлов), которые ESLint сканировал, хотя они в `.gitignore`. Итог после исключения: **0 errors, 801 warning**; после `npm audit fix` (08.12.2026) — **804** (0 errors), это новый baseline.
- Настройки: `eslint.config.js:62-66` — `no-unused-vars` и `no-explicit-any` = `warn`; `:68` `ban-ts-comment` = error; `:69` `react-hooks/rules-of-hooks` = error; a11y = warn (см. `:53-60`).
- `typecheck:no-any` (`package.json:15`) запускает `scripts/check-no-any.mjs`, который сканирует `src` и падает на `: any` / `as any`, кроме allowlist. В allowlist — legacy `src/api/mock*.ts`, `client.ts`, `tripDetail.ts`, `recipeEditor.ts`, `meals.ts`, `catalogImport.ts`, `mode.ts`, `modeResolver.ts` (см. комментарии в скрипте). **В CI этот шаг не подключён** (`ci.yml` вызывает `npm run typecheck`, но не `typecheck:no-any`).
- `tsconfig.json` — `strict: true`, но **нет** `noUnusedLocals`/`noUnusedParameters` (поэтому 1245 unused-vars ловит только eslint).

### 2. Покрытие фронта: 98% по whitelist, но отчёт устарел
- `vitest.config.ts:29-35`: `thresholds.lines = 80`, `perFile: true`; `coverage.include` — **явный whitelist** (≈77 файлов: `src/api/client.ts`, `authInterceptor`, `modeResolver`, `problemDetailParser`, `mode`, `watchdog`, `utils/*`, ключевые компоненты, `AuthProvider`, `Trip*`, `SyncLogsTab` и т.д.).
- `coverage/` — последний отчёт **05.11.2026 01:31**, `coverage-final.json` 1.48 МБ; по прошлому аудиту — **98.0% statements** по whitelist (11166/11392).
- **Свежий прогон 07.12.2026 (коммит `e7f2058a`):** 188 test-файлов, **1531 тест — все зелёные**; coverage по whitelist: statements **91.22%** (2743/3007), branches **82.84%**, functions **91.06%**, lines **93.80%** (2391/2549). НО perFile-порог `lines: 80` не проходят **6 файлов**, поэтому `npm run test:coverage` завершается ошибкой (CI job `frontend` красный): `src/api/problemDetailParser.ts` 65.21%, `src/components/CatalogImportTab.tsx` 73.33%, `src/components/EmisSettingsTab.tsx` 68.75%, `src/components/NumberField.tsx` 74.19%, `src/components/SyncLogsTab.tsx` 78.26%, `src/utils/focusTrap.ts` 76.19%.
- После добавления тестов 07.12.2026: `problemDetailParser.ts` и `focusTrap.ts` → **100% lines** (проверено с `--coverage.include`); остальные 4 UI-файла остаются ниже порога — их лучше закрывать после редизайна.
- Страницы/модалки вне whitelist (например, `pages/*`, часть `components/*`) в гейт не входят; CI печатает второе число «по всему `src`» как non-blocking (`ci.yml:446-460`).
- CI: `test:coverage` — блокирующий (`ci.yml:443-444`); `check:coverage-include` — `scripts/check-coverage-include.mjs` (`ci.yml:440-441`).
- Тестов: **188** frontend test-файлов (`*.test.ts/tsx`), **15** e2e spec (`e2e/**/*.spec.ts`), **85** backend `*Test.java` (отдельных `*IT.java` нет — интеграционные входят в 85 как `*IntegrationTest`).

### 3. Покрытие бэкенда: локально неизвестно
- `backend/pom.xml` — JaCoCo 0.8.16, профиль `coverage-gate` с LINE ≥ 0.60; CI: `mvn -B -ntp -P coverage-gate verify` (`ci.yml:174-179`), отчёт `backend/target/site/jacoco/` (`:192-198`).
- Локально `backend/target/site/jacoco/` **отсутствует**, `jacoco.csv` нет → свежих цифр нет.
- `mvn-test.log` (05.11.2026) — `BUILD SUCCESS`, но в логе только **13 тестов** (частичный прогон), не полный набор.
- `backend/target/surefire-reports` (04-05.12.2026): 9 XML, **61 тест, 6 errors, 0 failures**. Все 6 errors — `RecipeResolutionIntegrationTest` (`res01_reportShape`…`res06_userForbidden`), причина: `Failed to load ApplicationContext` (нет БД/Docker в локальной среде), а не assertion failure. Не считать «тесты упали»; нужен прогон в CI/с PostgreSQL.
- Итог: полный backend-набор **подтверждён 08.12.2026** после запуска Docker (см. ниже). До этого локально не подтверждался — R6 запрещает утверждать без прогона.
- Второй проход 08.12.2026 (Docker/PostgreSQL через Testcontainers): полный `mvn -B -o test` → **544 tests, 0 failures, 0 errors, 1 skipped, BUILD SUCCESS**. JaCoCo: **80.15% lines** (4816/6009), 67.42% branches — гейт LINE ≥ 60% проходит. Попутно починены 3 интеграционных теста: `V29SeedIntegrationTest` и `ProductEmisBindingIntegrationTest` не подключались к Testcontainers (лезли в dev-Postgres на 5432 без пароля), `TripManualItemsIntegrationTest` слал PCS-ингредиент без `pieceWeightG` (теперь 400 от валидации).

### 4. Противоречивые e2e-артефакты
- `e2e-run.log` (29.11.2026) — **1 failed**: E2E-06 real-mode, таймаут на `page.getByPlaceholder('ivan@example.com')` (`e2e/main-flow.spec.ts:14`, `:135`).
- `test-results/.last-run.json` (05.12.2026) — `{ "status": "passed", "failedTests": [] }`.
- Артефакты от разных прогонов/дат; доверять им нельзя. Нужен свежий прогон (CI или отдельный worktree) и фиксация даты/коммита в отчёте.
- E2E-06 — real-mode; вероятная причина: не поднят backend/БД или другие seed-креды. Проверить `e2e/main-flow.spec.ts:12-17` (ADMIN creds) и `SEED_DEMO_USERS`/`ADMIN_PASSWORD`.

### 5. Пропущенные тесты
- В `src` и `backend/src/test` **нет** фактических `@Disabled`/`it.skip`/`describe.skip` (grep 07.12 — только комментарии в `ShoppingListCostAggregationHappyPathTest.java:24` и `...RegressionTest.java:24` о том, что `@Disabled` не используется). Это хорошо; сохранить правило R4 (skip только с TODO + ссылкой на задачу).

### 6. Мусор и гигиена репозитория
- **Tracked пустой файл `=`** в корне (0 байт): `git ls-files -- '='` подтверждает. Удалить и закоммитить.
- **8 файлов `backend/hs_err_pid*.log`** — JVM crash-логи от прошлых сборок; `git status` их не показывает (`.gitignore:24` `*.log`), но они мусорят рабочую копию. Удалить; добавить `hs_err_pid*.log` в `.gitignore` (сейчас покрывается `*.log`, но явное правило полезно).
- Старые артефакты: `coverage/` (05.11), `dist/` (2.9 МБ), `test-results/`, `playwright-report/`, `dev-server.log`, `mvn-test.log`, `e2e-run.log` — ignored, но занимают место и путают. Почистить локально (не коммитить).
- `provisions/design-lab.zip` — untracked, **чужой** (другой агент), не трогать.
- `.env` — не tracked, секреты не дефолтные; `SEED_DEMO_USERS=true` локально; прод-дефолт `false` (`docker-compose.yml:68`). Ок, но проверить перед деплоем.
- `tasks/` — 8 активных файлов; этот аудит добавляет 6. Не создавать общий реестр.

### 7. Размер файлов (R8: ≤ 500 строк, цель 300)
- Frontend (строк): `useMealCompositionModal.tsx` 643, `mockComposition.ts` 549, `useTripDetail.tsx` 535, `ProductFormModal.tsx` 535, `mockCatalog.ts` 528, `MealCompositionModalView.tsx` 497, `RecipeEditorModal.tsx` 493, `TripsPage.tsx` 487, `SyncManager.ts` 456.
- Backend (строк): `SdmxStreamParser.java` 429, `ProductService.java` 379, `MealCompositionService.java` 366, `EmisUnit.java` 347, `IntegrationService.java` 346, `RosstatEmisProvider.java` 344, `IngredientPhraseParser.java` 317, `PriceSyncService.java` 314, `DevTripsInitializer.java` 304, `RecipeCsvImportService.java` 302.
- Это не «баг», но R8 и риск регрессий; декомпозиция — отдельными PR (см. `audit-2026-12-architecture.md`, A6/A7).

### 8. Сильные стороны (не ломать)
- 188 frontend-тестов, 14 e2e, 85 backend test-классов; contract/mock-parity тесты (`src/api/*.mockParity.test.ts`, `*Contract.test.ts`).
- `open-in-view: false`, `ddl-auto: validate`, `default_batch_fetch_size: 50` — хорошие настройки.
- CI: hygiene (BOM/дубли миграций), commitlint, migration-upgrade, bundle-size gate, semgrep + Trivy + dependency-review.
- `@Disabled`/skip отсутствуют; культура «red→green» зафиксирована в `skills/coding-rules.md`.

### 9. Второй проход 07.12.2026 (проверка этого аудита)
- Повторный `npm run lint`: **11 errors, 6251 warnings** — совпало; все 11 ошибок в 4 файлах `scripts/`.
- `npm run typecheck`: чисто. `npm run typecheck:no-any`: **OK** (406 файлов, 13 в allowlist) — шаг можно подключать в CI.
- `npm audit`: 13 уязвимостей (1 critical / 1 high / 11 moderate), `npm audit --omit=dev`: **0**.
- Пересчёт тестовых файлов: 188 frontend, 15 e2e spec, 85 backend `*Test.java`.
- Гигиена 07.12.2026: tracked `=` и 8 `backend/hs_err_pid*.log` удалены (`git ls-files -- '='` станет пусто после коммита); stale `coverage/`, `dist/`, `test-results/`, `playwright-report/`, `*.log` не трогались.
- 08.12.2026: `AuthProvider.catalogSync.test.tsx` флейковал (1/15): счётчик `/catalog/version` читался раньше эффекта синка. Исправлено ожиданием самой попытки и `try/finally` вокруг `doMock`; 25 прогонов подряд — **0 падений**.
- Новый тест `focusTrap.test.ts` нашёл реальный баг: `focusableIn` проверял `hidden/inert/aria-hidden` только на самом элементе, а не на предках. Исправлено на `closest('[hidden], [inert], [aria-hidden="true"]')`.

## Подзадачи
- [x] 1. Починить 11 lint-errors (см. `audit-2026-12-ci-lint.md`), затем зафиксировать baseline warning'ов: `npm run lint -- --format json` → сохранить counts по правилам в этой задаче. **Сделано 08.12.2026:** 0 errors; baseline **801** warning после исключения `.worktrees/` из линта (разбивка — раздел 1).
- [ ] 2. `any` (4163): запустить `npm run typecheck:no-any` и зафиксировать pass/fail; подключить шаг в CI **после** того, как он зелёный (allowlist уже есть). Снижать долг пачками: `src/api` → `src/pages` → `src/components`; цель — ≤ 500 `any` за 3 итерации. Приёмка: счётчик уменьшается, CI-шаг `typecheck:no-any` работает. **Частично 07.12.2026:** `typecheck:no-any` проходит (406 файлов, 13 в allowlist) и добавлен blocking-шагом в CI; снижение 4163 `any` ещё не начато.
- [ ] 3. `no-unused-vars` (1245): включить `noUnusedLocals`/`noUnusedParameters` в `tsconfig.json` (сначала посмотреть масштаб через `tsc --noEmit`), чистить пачками; тесты/моки не трогать без необходимости. Приёмка: warnings < 300.
- [ ] 4. `import-x/order` (237): `npx eslint src --fix` (правило auto-fixable), проверить diff, не смешивать с логикой. Приёмка: 0 warnings этого правила. **Частично 08.12.2026:** реально после исключения worktree было 109; авто-фикс прогнан только по безопасным каталогам (`sync/repositories/utils/api` без `mock*`), итог по всему дереву 769 warning'ов (было 804). `components/pages` не трогали из-за параллельного редизайна.
- [ ] 5. a11y (~500): сгруппировать по правилу (`alt-text`, `label-has-associated-control`, `click-events-have-key-events`, `no-static-element-interactions`); начать с ошибок, которые ломают клавиатурную навигацию; добавить `eslint --max-warnings` ratchet после снижения. Приёмка: топ-3 правила = 0.
- [ ] 6. `react-hooks/exhaustive-deps` (29): разобрать каждый; не глушить `eslint-disable` без комментария/ссылки; вынести стабильные колбэки в `useCallback`/`useMemo`. Приёмка: 0 «голых» disable. **Частично 08.12.2026:** реально было 5; исправлен `AuthProvider` (`load` зависит от `verifySessionInBackground`). Остальные 4 — в UI-файлах (`EmisLinkPicker`, `ProductFormModal`, `RecipeEditorModal`), оставлены редизайну.
- [ ] 7. `no-console` (18): заменить на `console.warn/error` (разрешены) или убрать debug-логи. Приёмка: 0 warnings. **Частично 08.12.2026:** реально было 6; 4 в `e2e/resolution-measure.spec.ts` переведены на `console.warn`. Остались 2 `console.info` в `ChecklistTab.tsx`/`TripForm.tsx` (UI-зона редизайна).
- [ ] 8. Coverage frontend: перегенерировать отчёт в безопасном окружении (`npm run test:coverage`) и записать дату/коммит; расширять `coverage.include` на `src/pages/*` и ключевые модалки; для нового кода — lines ≥ 80% per-file (R5). Приёмка: свежий `coverage-final.json`, число по whitelist и по всему `src` в задаче.
- [x] 9. Coverage backend: прогнать `mvn -B -ntp -P coverage-gate verify` в CI или отдельном worktree с PostgreSQL; приложить `jacoco.csv`/итог LINE; проверить гейт 60%. Приёмка: отчёт есть, гейт проходит (или зафиксирован провал с планом). **Сделано 08.12.2026:** полный прогон с Testcontainers зелёный (544/0/0/1), JaCoCo LINE **80.15%** ≥ 60%.
- [x] 10. E2E: свежий прогон (CI/отдельный worktree), зафиксировать дату/коммит; если E2E-06 воспроизводится — починить (проверить placeholder/seed-креды/реальный backend). Приёмка: `test-results/.last-run.json` и лог согласованы; в задаче дата и commit. **08.12.2026, chromium:** 64 passed, 3 failed, 2 did not run (2.0 мин). 3 падения требуют внешних стендов, не кода: preview-сборка на 4319 (`offline-fallback`), real backend (`offline-real`), docker compose stack (`real-mode`). Починены 5 устаревших селекторов после редизайна: N-1, N-6, E2E-05, E2E-09, E2E-10. `.last-run.json` согласован с логом.
- [ ] 11. Гигиена: удалить tracked `=`, 8 `hs_err_pid*.log`; добавить `hs_err_pid*.log` в `.gitignore`; почистить stale `coverage/`, `dist/`, `test-results/`, `playwright-report/`, `*.log` локально. Приёмка: `git ls-files -- '='` пусто; `Get-ChildItem backend -Filter 'hs_err_pid*.log'` пусто.
- [x] 12. Декомпозиция oversized-файлов (список выше) — отдельные PR, начиная с `useMealCompositionModal.tsx`, `mockComposition.ts`, `useTripDetail.tsx`, `ProductFormModal.tsx`. Приёмка: файлы ≤ 500 строк или задача-декомпозиция со ссылкой. **Вынесено 08.12.2026:** `tasks/oversized-files.md` (с пересчитанными размерами).
- [x] 13. Ввести ratchet: после снижения warning'ов добавить `--max-warnings <N>` в `npm run lint` (или отдельный CI-шаг), чтобы новые warning'ы не проходили. Приёмка: CI падает при превышении N. **Сделано 08.12.2026:** `--max-warnings 804` в `npm run lint`; при росте warning'ов lint падает.

## Приёмка задачи
- `npm run lint` — 0 errors, warnings ≤ согласованного порога; ratchet включён.
- `npm run typecheck` — чисто; `npm run typecheck:no-any` — зелёный (или зафиксирован allowlist).
- Свежий frontend coverage-отчёт с датой; backend `jacoco.csv` с LINE ≥ 60% (или план).
- E2E: свежий прогон, артефакты согласованы, дата/коммит записаны.
- Нет tracked `=` и `hs_err_pid*.log`; stale-артефакты не мешают.
- Oversized-файлы: либо ≤ 500 строк, либо ссылки на задачи декомпозиции.

## Заметки
- **Не запускать тяжёлые тесты в общем worktree**: в репозитории 6 активных worktree (`.worktrees/`), другие агенты работают. Используйте отдельный worktree/CI (см. `skills/testing.md`).
- `RecipeResolutionIntegrationTest` падает локально из-за отсутствия ApplicationContext (БД), а не из-за кода; в отчёте писать «не запускался/не поднялась БД», а не «упал».
- `mvn-test.log` (13 тестов) — не доказательство полного прогона; не ссылаться на него как на «всё зелёное» (R6).
- Не трогать незакоммиченные изменения других агентов (`KebabMenu.tsx`, `TripActions.tsx`, `TripDaysList.tsx`, `mobile-shell.css`, `tasks/mobile-menu-ui-port.md`, `provisions/design-lab.zip` и др.).
- `scripts/check-no-any.mjs` сканирует **весь `src`**, а не только `src/api` (комментарий в шапке устарел); allowlist — это долг, а не разрешение.

## Результаты (заполнить при закрытии)
- Warnings до/после (по правилам):
- `typecheck:no-any`: pass/fail, allowlist:
- Frontend coverage: дата, whitelist %, весь `src` %:
- Backend JaCoCo LINE: %, дата:
- E2E: дата, commit, результат:
- Удалённый мусор:
- Ratchet `--max-warnings`:
