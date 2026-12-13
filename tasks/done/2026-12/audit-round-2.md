# Задача: аудит проекта 2026-12 — второй раунд

Status: DONE
Closed: 2026-12-13
Created: 2026-12-08
Closed:
Карточка: k1017
Источник: ре-аудит после 135 коммитов с прошлого аудита (`a2db49f2..HEAD`).
Связанные: `audit-2026-12-performance.md`, `audit-2026-12-quality-tests.md` (старый раунд, ещё открыты),
`jackson3-migration.md`, `oversized-files.md`.

## Цель
Проверить текущее состояние проекта после большой волны работ (дизайн-миграция, Spring Boot 4.2 +
Jackson 3, офлайн-конфликты и идемпотентность, CSP из env, декомпозиция, снижение lint-долга)
и выдать новый список задач: что реально сломано/рискует, что устарело, что закрыть.

## Подзадачи
- [x] 1. Факты: git-диапазон, текущие прогоны (lint/typecheck/vitest/coverage, backend test+JaCoCo,
      npm audit, e2e), размеры бандла, Docker.
- [x] 2. Архитектура и backend-код: новые сервисы/миграции, транзакции, идемпотентность, N+1.
- [x] 3. Фронт/офлайн/синк: конфликты, откат, очереди, Dexie, service worker.
- [x] 4. Безопасность: CSP (env), CORS, секреты, заголовки, идемпотентность mutation, зависимости.
- [x] 5. Производительность: bundle, SQL, пагинация, lazy-чаки.
- [ ] 6. Качество/тесты/документация/процесс: покрытие, флейки, устаревшие task-файлы, AGENTS/skills.
- [x] 7. Сверить старые аудит-файлы (performance, quality-tests) с текущим кодом: закрыть устаревшее.
- [ ] 8. Итог: сводка + новые task-файлы по направлениям, старые закрыть/обновить.

## Заметки
- `[BOARD]` k1017: карточка создавалась, но живой UI владельца перетирает файловые записи — карточки k1017–k1020 исчезли с доски. Статус аудита ведётся здесь, в шапке файла.
- Мобильное приложение `../meal-provisioning-mobile` не ломать (WebView-origin https://localhost,
  pull-web.ps1 патчит CSP connect-src).
- Работаем по правилам `skills/kanban-workflow.md`; результат — в карточку k1017.

### Факты первого прохода (08.12.2026)
- **Зелёное:** backend 629 тестов, 0 failures/errors, 1 skipped, JaCoCo LINE **80.76%**;
  frontend **208 файлов / 1659 тестов**; `typecheck:all` чисто; e2e chromium **65 passed, 5 skipped, 0 failed**;
  `check:csp` согласован (4 вхождения nginx/meta + vercel);
  `npm audit --omit=dev` чист, полный — 2 moderate (depcheck); `docker compose config` OK.
- **Красное (CI frontend):**
  1. `npm run test:coverage` exit 1 — perFile lines < 80: `src/api/client.ts` 79.56%,
     `src/components/ManualItemsModal.tsx` 73.68%, `src/utils/preferences.ts` 43.75%;
  2. `npm run check:coverage-include` exit 1 — 17 новых файлов не в `coverage.include`
     (`src/utils/url.ts`, `mockProductImport*`, `userProfile*`, `ProductThumb`, `RecipeThumbnail`,
     `RecipeUrlImportModal` + их тесты);
  3. bundle-size gate: **361.08 KB gzip** против baseline 300.13 (лимит 315.14).
- **Устаревшие task-файлы при Done-карточках:** `jackson3-migration.md` (k765), `oversized-files.md` (k757),
  `audit-2026-12-performance.md` (k753+k784), `audit-2026-12-quality-tests.md` (k755+k803) — нужна сверка.
- **Патчи впереди:** `lucide-react` 1.89, `vite` 8.4.2; мажор `typescript` 7 ждёт экосистему.
- Lint: 0 errors, **489 warnings** (ratchet).
- Tracked мусора/секретов не найдено; `.env` не в git; `design-lab.zip` больше не tracked.

### Сверка задач и доски (в процессе)
- `jackson3-migration.md` **закрыт** 08.12.2026: parent Boot 4.2.0, springdoc 3.2.1, main/tests на `tools.jackson.*`, полный набор 629/0/0/1; карточка k765 была Done. Перенесён в `tasks/done/2026-12/`.
- Заведена карточка **k1018** + `tasks/frontend-ci-gates.md` на три красных гейта.
- **Расхождения доски и файлов:** `oversized-files.md` остаётся активной по делу (6 открытых пунктов); карточка k757 была Done — возвращена в In Progress с комментарием. `audit-2026-12-performance.md` и `audit-2026-12-quality-tests.md` сверены: остатки перерегистрированы в k1018–k1020, оба файла перенесены в `tasks/done/2026-12/`.

### Сводка первого раунда (08.12.2026)
- **Здоровье:** backend зелёный (629 тестов, JaCoCo 80.76%), фронт 1659 тестов, e2e 65 passed / 5 skipped, lint 0 errors / 486 warnings, прод-аудит зависимостей чист.
- **Красное:** 3 фронт-гейта CI → k1018 (`test:coverage` 3 файла < 80%, `check:coverage-include` 17 файлов, bundle 361.08 > 315.14).
- **Безопасность:** CSP-паритет гейт, HSTS/заголовки проверены живьём, login 413, Idempotency-Key прочитан (логика корректна; конкурентный дубль блокирует поток ≤ 3 с), секретов и tracked-мусора нет.
- **Мобилка:** совместима — origin `https://localhost` разрешён по умолчанию, `pull-web.ps1` патчит `connect-src`; мобильный репозиторий не менялся.
- **Код:** Jackson 3 завершён (остались только аннотации 2.x, документировано), `@Transactional` в контроллерах не вернулся, новые миграции без опасных DROP/DELETE (кроме триггера soft-delete с rollback-комментариями).
- **Остатки в задачах:** k1018 (CI-гейты), k1019 (lint-долг), k1020 (перф-остаток).
- **Для владельца:** `offline-trip-edits.md` открыт при Done-карточках k941/k943; доступны патчи `lucide-react` 1.89 и `vite` 8.4.2; TypeScript 7 ждёт экосистему.


- **Доска 08.12.2026:** карточки, записанные CLI, были потеряны: `.dsh-kanban.json` переписан внешним процессом. `docs/agent-kanban-workflow.md` объясняет: живой UI владельца держит доску в памяти и перетирает изменения скриптов (проверено 05.12.2026). Поэтому доска — зона владельца, а я работаю по файлам `tasks/*.md` с пометками `[BOARD]` (AGENTS п.7). Карточки k1017–k1020 на момент записи существуют, но полагаться на них нельзя.

### Офлайн-правки и откат (k941/k943) — выборочное ревью
- `tripLocalActions.ts`: локальная запись в кэш + очередь, перепривязка temp-id по payload'ам и снимку похода. Явных потерь данных не нашёл.
- `TripSyncBadge`: «Принять серверное» удаляет элемент очереди и шлёт `trip:rollback`; страница перезагружает серверное состояние.
  **Риск:** кнопка активна и офлайн. Если перезагрузка не удалась, локальная правка уже снята с очереди и остаётся в кэше как «будто серверная».
  Рекомендация: дизейблить офлайн или чистить локальный патч явно.
- `tasks/offline-trip-edits.md`: 6 открытых пунктов при Done-карточках k941/k943 — требует сверки владельцем.
- Процесс: канон правил по карточкам — skills/kanban-workflow.md; docs/agent-kanban-workflow.md теперь ссылается на него. CLI-запись в доску не durable, пока её держит живой UI владельца.


### Архитектурное качество и ограничители (08.12.2026)
Замеры:
- backend: 250 файлов / 19 683 строки; frontend: 459 / 56 584; mock-слой: 40 файлов / 5 392 строки.
- backend: **0** controller→repository, **0** service→controller, **0** controller'ов возвращают entity, **0** файлов > 500 строк.
- frontend: **0** циклов импортов (import-x/no-cycle), но 6 runtime-импортов utils→components/api (`printModel`, `tripLoader`, `tripStaging`), 10 components→db, есть pages→db (`SettingsPage`).
- `mockServer`-чанк **105 КБ raw / 24.6 КБ gzip попадает в dist и в precache-manifest** (SW скачивает его всем).
- lint 486 warnings (any 400, a11y 82); coverage-гейт: 4 файла < 80%.

Вывод: это не спагетти, а крупный модульный монолит с точечными проблемами (god-файлы, mock-слой в проде, отдельные инверсии слоёв, долг any/a11y).

Предлагаемые ограничители:
1. **ArchUnit** на backend: правила слоёв (controller→service→repository), запрет repository в controller, границы @Transactional, лимит размера класса.
2. **dependency-cruiser / eslint-boundaries** на frontend: карта слоёв (pages→hooks→api/repositories; components не читают db; utils — лист; api не импортирует UI), `no-cycle` как error, `max-lines`/`complexity`.
3. **Изоляция mock**: build-time флаг вместо runtime-ветки + проверка «в dist/precache нет mock-чанков».
4. **Ratchet'ы** (lint/coverage/bundle) уже есть — только понижать.
5. **Процесс**: одна ответственность на карточку, acceptance-команды в задаче, red→green, отдельный поток ревью.
6. **Для DeepSeek-агентов**: узкий контекст (задача + скилл + точные файлы), план до кода, обязательный self-check с числами, маленький дифф, ревью оркестратором.

### Инструкции и новые задачи (08.12.2026)
- Добавлен skills/research-tools.md + строка в AGENTS: как искать инструменты/плагины/скиллы, оценивать и фиксировать выбор.
- Заведены задачи: architecture-boundaries.md (ArchUnit 1.5.1 / eslint-plugin-boundaries / dependency-cruiser 18.9.0), mock-isolation.md, agent-instructions-tuning.md.
- [BOARD] предлагаемые карточки: «Архитектурные границы», «Изоляция mock-слоя», «Точность инструкций агентам».

## Результаты
- Аудит второго раунда проведён 08.12.2026: факты и прогоны, сверка старых аудитов, безопасность, перф, архитектура, процесс.
- Зелёное: backend 629/0/0/1 (JaCoCo LINE 80.76%), frontend 208/1659, e2e chromium 65 passed / 5 skipped, typecheck:all, CSP-паритет, compose.
- Красное, передано в задачи: coverage-гейт (4 файла), bundle-гейт (361.08 > 315.14), lint-долг (486), mock-слой в прод-сборке.
- Задачи: `frontend-ci-gates`, `frontend-lint-debt-2`, `frontend-perf-remainder`, `architecture-boundaries`, `mock-isolation`, `agent-instructions-tuning`.
- Не проверено: живые Android-устройства, HTTPS-энфорс HSTS, прод-нагрузка.
- Доска: карточки создавались, но UI владельца их перетирает; статусы ведутся в файлах с пометкой `[BOARD]`.

### Закрыт пункт: «Принять серверное» офлайн (k1656, 12.12.2026)

Проверка по коду: `TripSyncBadge` с кнопкой отката удалён в `c3c4732d` («чистка синк/демо UI
и мёртвого кода»), диспетчера `trip:rollback` в репозитории нет (grep 0). Остаток — мёртвый
listener в `useTripDetail.tsx`; удалён вместе с `reloadAfterConflictRef` (сам `reloadAfterConflict`
жив: его передаёт `ConflictDialog onReload`).
Проверки: related vitest `useTripDetail|TripDetailPage|ConflictDialog` — 10 файлов / 31 тест pass;
`npm run typecheck` exit 0. Риск из аудита (локальная правка остаётся «как серверная») снят вместе с UI.

### Проверен пункт: bundle-size gate (k1656, 12.12.2026)

Замер той же формулой, что в CI (`.github/workflows/ci.yml:448–464`: `zlib.gzipSync` по всем `dist/**/*.js`):
- `npm run build` exit 0, **58** JS-файлов, сумма **406.42 KB gzip**;
- baseline в CI **358.17** (пересмотрен 11.12.2026, k1668), лимит +5% = **376.08**;
- **превышение +30.34 KB → гейт красный.** Пункт не мёртвый: нужна карточка на оптимизацию
  (крупнейшие чанки: react 68.15, DatePickerLibrary 48.32, index 47.70, TripDetailPage 37.61,
  indexedDb 31.80, read-excel-file/write-excel-file 15.00+16.14) или обоснованный пересмотр baseline владельцем.

Попутно проверены и «мёртвы» теперь (grep по коду, 0 совпадений):
- runtime-импорты `utils→components/api` — **0**; `components→db` — **0**; `pages→db` (SettingsPage) — **0**.

### Проверен пункт: lint-долг (k1656, 12.12.2026)

- До правки `npm run lint` → **exit 2**: 192 предупреждения при лимите 489, но ESLint падал на
  неактуальных suppressions («suppressions left that do not occur anymore») — гейт был красным
  не из-за долга, а из-за устаревшего `eslint-suppressions.json`.
- Фикс: `npx eslint . --ext ts,tsx --prune-suppressions` (файл **546 → 541** строк), затем ratchet
  `--max-warnings 489 → 192` в `package.json`.
- После: `npm run lint` → **exit 0**, **192** warnings (0 errors), запас 0.

### Проверен пункт: coverage-гейт (k1656, 12.12.2026)

- До правки `npm run test:coverage` → **exit 1**: `src/components/recipes/RecipeCategoriesScreen.tsx`
  **72.72% lines** при perFile-пороге 80% (у файла не было ни одного теста).
- `CustomMultiSelect.tsx` по строкам **80.64%** — порог проходит (77.27% было по statements, не по lines).
- Фикс: `src/components/recipes/RecipeCategoriesScreen.test.tsx` — **10 тестов** (плитки, список, поиск,
  toolbar-дропдаун и клик мимо, активная категория, loading/error/empty, headSub).
- Покрытие файла после: **96.96% lines / 97.61% stmts / 94.8% branch / 94.11% funcs**.
- После: `npm run test:coverage` → **exit 0**; `npm run typecheck` → **exit 0**.

### Проверен пункт: зависимости / npm audit (k1656, 12.12.2026)

- `npm audit --omit=dev` → **exit 1, 4 moderate** (в отчёте 08.12 было «чист»): цепочки
  `write-excel-file@4.1.13 → archiver-node@8.0.9 → minimatch@10.2.6` и
  `readdir-glob@3.0.0 → minimatch@10.2.6`; advisories GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4
  (minimatch 7.0.0–11.0.7: DoS через globparts, неверный escape).
- Полный `npm audit` → **5 moderate** (+ `depcheck@1.4.7 → minimatch@7.4.9`, dev).
- Автофикса нет: `npm audit fix` без `--force` ничего не меняет; `--force` откатывает
  `write-excel-file` 4.1.13 → 4.1.1 и `depcheck` 1.4.7 → 1.4.6 (breaking) — не применял.
- Возможный путь: `overrides` на `minimatch@^11.0.8` для `archiver-node`/`readdir-glob` + прогон
  Excel-экспорта. Это решение по зависимости, нужно согласие владельца. Практический риск —
  DoS на именах файлов внутри архива, которые генерирует само приложение.

### Проверен пункт: AGENTS/skills (k1656, 12.12.2026)

- Ссылки `skills/*.md` в `AGENTS.md`: **17**, все существуют на диске (**0** битых).
- `skills/README.md` (индекс) отставал: **8** строк из 17 (его же правило «новый скилл → строка в таблице»).
- Фикс: индекс дополнен до **17/17**; лишних/несуществующих ссылок **0**.

### Проверен пункт: e2e / флейки (k1656, 12.12.2026)

- Спецификаций e2e: **21**; пропусков **5**, у всех причина в коде (**0** «молчаливых» skip):
  3 требуют спец-окружения (`offline-fallback` — vite preview :4319; `offline-real` — dist + preview :5173 + backend;
  `real-mode` — docker compose :3000/:8080), 1 условный (`auth/register` в `real-mode`),
  1 `mobile.spec.ts:164` M-03 InfoTip (с 03.12: «на мобильном подсказок нет»).
- Предпосылка M-03 могла измениться: `InfoTip` теперь импортируется в `TripDaysList:234`,
  `TripDayShoppingTab:49`, `WhoOwesBlock:69`. На мобиле проверить не смог: стенд :5173/:8080
  в этот заход не отвечал, прогон не делал (флейки не подтверждены и не опровергнуты).
  Снимать skip — только после прогона с поднятым стендом.
