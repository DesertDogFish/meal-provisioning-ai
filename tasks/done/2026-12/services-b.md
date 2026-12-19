# Задача: B - сервисы спавн / integrate / live-status

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4757
Источник: tasks/orchestrator-plugin-epic.md §13.3 (спавн), §13.5 (integrate), §13.6 (live-status), Приложение A v2, O.5.

## Что сделать
1. `scripts/lib/services/spawn.mjs`: `chooseForStage(card, role, { store, pool, settings, now })` по O.5 - глобальные ворота (стоп-кнопка, бюджет ошибок), проверки карточки (status, prev в Pre-release, pendingAck), свободные слоты по моделям с slotSemantics/maxWorkers, выбор модели (картинки), переиспользование агента или новое имя; причина idle пишется событием `spawn_idle`.
2. `scripts/lib/services/integrate.mjs`: мерж среза в sourceBranch, авто-проверка списка файлов по git diff, событие `integrate_ok` / `integrate_refusal` с причиной enum (dirty|files|ci|conflict) и временем до успеха; конфликт отдаётся последнему работавшему.
3. `scripts/lib/services/live-status.mjs`: статус агента из инфраструктуры (lease heartbeat, время последней записи в журнал, runtime-сессии если доступны) → `agents.status/last_seen/last_action`; завис → шаблонный пинг, мёртв → `agent_fail`.
4. Тесты на temp-БД: все ветки chooseForStage (стоп, бюджет, prev, картинки, slotSemantics exclusive), integrate refusal-причины, live-status по фейковому heartbeat.

## Файлы среза
файлы: scripts/lib/services/spawn.mjs scripts/lib/services/integrate.mjs scripts/lib/services/live-status.mjs scripts/lib/services/services.test.mjs tasks/services-b.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/services/services.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict


## Результат (2026-12-17, coder-3s)

- [x] 1. `spawn.mjs`: `chooseForStage(card, role, { store, pool, settings, now, worktree, contextTokens })` по O.5:
  ворота `board.stop` → not_found → колонка роли → боковой статус → prev (Pre-release или `manual_override` с
  последнего входа) → WIP ревью → бюджет ошибок (30% красных за 20 карточек, ci-red/process проходят) →
  слоты по моделям (exclusive: `count` - потолок всех потоков, `maxWorkers` - кодеров; pair - запасной режим;
  сумма maxWorkers=0 → потолок кодеров 1) → выбор модели с картинками для `needs_images` → переиспользование
  агента в пределах TTL/контекста или новое имя (`<префикс>-<слот><инициал>`, жизнь суффиксом). Назначение -
  одной транзакцией: `todo → in_progress` (+ пара column_leave/enter, как в flow-runner), карточка
  `current_agent/current_model/status=running`, агент в реестре, событие `spawn_assigned`. Каждая idle-ветка
  пишет `spawn_idle` с причиной enum O.5. `pendingAckFor` отдаёт непрочитанные `requires_ack` (§10.5).
- [x] 2. `integrate.mjs`: `integrateSlice({ store, cardId, branch, repo, sourceBranch, expectedFiles, preCheck, ciStatus, ciRedCard, now })`.
  Проверки по порядку: dirty → files (preCheck=false - отказ; preCheck=true - список дополняется диффом,
  событие `integrate_files_augmented`; рычаг §15 №7) → ci (свежий красный статус, кроме ci-red) → мерж
  `--no-ff`; конфликт откатывается (`merge --abort`, дерево чистое) и отдаётся последнему работавшему
  (текущий агент → замер → событие → автор коммита). Каждая попытка пишет `integrate_attempt`,
  исход - `integrate_ok` (с временем до успеха от первой попытки) или `integrate_refusal` (reason enum O.2).
- [x] 3. `live-status.mjs`: `collectAgentStatus` собирает последний контакт из lease heartbeat, журнала
  событий/замера и runtime-сессий (если переданы), классифицирует `running|idle|stale|dead` (TTL -
  `agents.maxSessionMinutes`), зависшим готовит шаблонный пинг с проверкой ответа регуляркой без модели,
  мёртвым - `agent_fail`. `applyLiveStatus` пишет статус writer-портом, событие `agent_fail` и переводит
  агента в retired.
- [x] 4. `services.test.mjs`: 29 тестов на temp-БД/временном git-репозитории: все ветки chooseForStage
  (стоп, бюджет, prev+override, карточки в Review, картинки, exclusive против pair, no_slots, переиспользование,
  назначение, pendingAck), integrate refusal-причины (dirty/files/ci/conflict) и успех, live-status по
  фейковому heartbeat/сессиям.

### Отклонения и решения

1. **Запись `agents.status/last_seen_at/last_action_at`** идёт writer-портом `recordLive`: в store этой
   ветки нет `agents.recordLive` (§7.2), а `scripts/lib/store/agents.mjs` не входит в список файлов среза.
   По умолчанию порт берётся из `store.agents.recordLive`; без него `applyLiveStatus` бросает явную
   ошибку, а не теряет статус молча. Тесты проверяют payload порта. Добавить метод в store - отдельный
   срез/карточка.
2. **Занятость слота** считается не по `agents.status` (его ещё нет), а по данным: карточка со
   `status=running` и `current_agent` или открытый замер (`busyAgents`). Это же исключает двойной спавн в
   одном тике: после назначения карточка уже running.
3. `collectAgentStatus` читает последние события окном (`eventLimit`, по умолчанию 1000): у
   `events.list` нет фильтра по агенту.
4. Сама `chooseNextCard` (ранжирование очереди) не входит в перечень этой карточки - её место у тика.

### Проверки (числа)

- `npx vitest run --config vitest.scripts.config.ts scripts/lib/services/services.test.mjs` - 29 passed / 0 failed
  (повтор после рефакторинга - тот же результат).
- `npx eslint` по четырём файлам среза - 0 ошибок.
- `node scripts/typecheck-scope.mjs` - «свой срез пуст»: .ts/.tsx не менялись (не применимо).
- `node scripts/guard.mjs --strict` - exit 0, 38 проверок пройдено.
- Стенд/паритет/полигон не применимы: UI и данные не менялись.
