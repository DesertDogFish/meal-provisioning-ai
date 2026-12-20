# Changelog

Все заметные изменения режима оркестратора (`@local/dsh-orchestrator`, пакет `dsh-orchestrator`).
Формат - [Keep a Changelog](https://keepachangelog.com/ru/1.1.0/), версирование -
[SemVer](https://semver.org/lang/ru/): major - несовместимая переделка режима (persona или
контракт инструментов), minor - новые инструменты/настройки совместимо, patch - тексты и
фиксы. Единственный источник версии - `package.json`.

## [Unreleased]

### Added

- k5980: раскладка и команды продукта - настройки, а не код бандла. Новые ключи
  `product.*`: `projectName`, `sourcePrefixes`, `moneyPaths`, `rulePaths`,
  `migrationPath`, `testCommands` (стороны: prefixes, command, cwd, envFile, parser
  vitest|maven), `typecheckInclude`, `coverageInclude`. Их читают staged/push scope
  (продукт vs процесс), политика ревью (деньги/правила/миграции), прогон тестов
  затронутых сторон и typecheck своего среза; пустой список отключает проверку.
  `product.projectName` идёт в подпись проекта панели и User-Agent git-провайдера.
- k6010: backfill этапов старых замеров из сохранённых сессий DSH:
  `dsh-orchestrator stages backfill --card <id> [--dry-run] [--sessions-root <dir>]…
  [--session <id>]… [--store <db>] [--json]`. Привязка session -> замер доказуема
  (каталог субагентов родительской сессии: имя агента + время создания; либо явный
  `--session`), минуты берутся только из реальных событий сессии тем же проектором
  `projectSessionTrace`, обрезанным окном замера (`from/to`); замер с этапами не
  перезаписывается, повтор идемпотентен, отчёт по каждому замеру (минуты, этапы,
  сессия-источник). Чтение сессий - `lib/services/dsh-sessions.mjs` (JSONL и многокадровый
  zstd: DSH дописывает журнал кадрами), план/запись - `lib/services/stages-backfill.mjs`,
  CLI - `lib/cli/stages.mjs`. Тесты: services/dsh-sessions, services/stages-backfill,
  cli/stages, measurement-lifecycle (окно).
- k6000: режимы флоу различимы и реально работают. Новый пресет `quick` (todo → coding →
  done, без review/testing) для мелкого бага; дефолт типа `bug` переведён с `standard`
  на `quick`. `flow_transition.preset` фиксирует режим карточки в каждом переходе
  (flow_event, ручной перенос, spawn/dispatch). Выбор режима - только по `card.type` из
  `flow.types[]` (`presetNameFor`), текст названия и label не участвуют; micro убран из
  legacy CLI и документации. Тесты: flow-engine, flow-defaults, flow-runner, tools/flow, flow-mode.
- k6009: ошибочный вердикт ревью исправляется штатно: `store.reviews.correct(eventId, {commitRef})`
  и `remove(eventId)` меняют/удаляют строку журнала `review_verdict` по id события, событие аудита
  `review_row_changed` (before/after) пишется той же транзакцией, чужие вердикты не меняются.
  Инструмент `review_fix` (`dsh-orchestrator reviews fix --card <id> --event <id> --commit <sha>|--remove`):
  событие обязано принадлежать карточке, коммит проверяется в git, повтор идемпотентен;
  `reviews list --json` отдаёт id события, подсказка guard ведёт на этот путь.
  Тесты: services/reviews, tools/reviews.
- k5968: авто-финализация среза - инструмент `finalize_slice {card, agent?, worktree?, files?, tests?,
  message?, merge?, skipTests?, dryRun?, verifyCommit?, testTimeoutMin?}`: коммит worktree кодера
  (файлы среза; pre-commit хук кодера не запускается, заголовок и скоуп проверяет бандл), прогон
  тестов среза до мержа (`test_run`), мерж в `pool.branch` сервисом integrate (`integrate_*`),
  `ready_for_accept`, событие `stage`, пауза замера и перевод карточки в Review. Идемпотентно
  (повтор - noop), отказы `EMPTY`/`FILES`/`TESTS`/`CONFLICT`/`CI`/`DIRTY`/`TESTS_AFTER_MERGE`
  (безопасный мерж после красных тестов откатывается). Сервис - `lib/services/finalize-slice.mjs`,
  инструмент - `lib/tools/finalize.mjs`; агент не финализирует свой срез (самоприёмка запрещена).
- k5970: автосбор данных процесса без ручных вызовов агента. Факты сессии DSH пишутся
  в замер по ходу работы: токены/вызовы инструментов/раунды/ретраи - сразу по событиям
  (assistant/message, tool/ptc-dispatch|tool/result, turn/start, llm/retry), этапы - на
  границе закрытого шага/хода (projectSessionTrace), тесты - событиями test_run. Новая
  таблица store `session_telemetry` (схема v19) хранит session->agent, card/measurement,
  накопленные счётчики/этапы и last_seq: после рестарта плагина привязка восстанавливается
  без повторного subagent/catalog, повтор события с тем же seq не считается дважды. Тик
  (`auto_close_iterations`) сам закрывает итерацию Done-карточки из фактов (закрытые
  замеры, test_run, git-объём коммитов): строка метрики + мини-ретро в store и рендерах,
  guard-closing-ворота и откат при красном, повтор идемпотентен; ручной iteration_close
  остаётся фолбэком. Новая производная метрика `autoCollectedShare` - доля замеров окна
  с автоматически собранными данными (этапы hooks/mixed, usage, tool_calls, retries,
  rounds). Тесты: store/session-telemetry, services/measurement-telemetry,
  services/auto-iteration, derived-metrics, tick.
- k6002: автозакрытие Done-итераций больше не блокирует главный поток DSH. Тик только
  ставит карточку в durable-очередь `auto_iteration_queue` (схема v20: ключ card_id+done_at,
  status pending|running|done|blocked|failed, attempts, next_attempt_at, lease_until,
  worker_id, last_error) и асинхронно запускает отдельный worker-процесс
  (`lib/cli/auto-iteration-worker.mjs`); git-скан, metrics и полный guard выполняются
  только в нём, а топ-этапы считаются из замеров store (`topStagesFromStore`), без запуска
  CLI отчёта. Lease (BEGIN IMMEDIATE) держит concurrency=1; просроченный running после
  падения возвращается в очередь, повторная постановка идемпотентна. Таймаут
  (`autoIteration.timeoutSec`, 60 с) убивает процесс вместе с деревом (Windows -
  taskkill /T, POSIX - группа процессов), попытка учитывается, backoff 1→5→30→60 мин
  (`autoIteration.backoffSec`); после `autoIteration.maxAttempts` - blocked до ручного
  requeue (`dsh-orchestrator auto-iteration --requeue <id|карточка>`). Красный guard -
  blocked один раз с событием `guard_hit` (правило auto_iteration) и причинами, без
  повторного тяжёлого тика. Ручной `iteration_close` остаётся фолбэком и не конфликтует:
  задание завершается как already-closed. Настройки `autoIteration.enabled|limit|
  timeoutSec|maxAttempts|backoffSec` - в реестре §6.6. Тесты: store/auto-iteration-queue,
  services/auto-iteration, services/auto-iteration-supervisor, cli/auto-iteration-worker.
- k5949: ручка «без обходов» `gates.forbidBypass` (bool, по умолчанию false; реестр §O.6,
  `PROCESS_SETTING_KEYS`, `DEFAULT_CONFIG`/`CONFIG_SCHEMA`): при включении guard добавляет
  правило `обход` (маркеры `bypass-count` в последних 5 итерациях, журналы из главного
  checkout), `setting_change` отказывает по `pool.models` (штатный путь `pool_change`,
  `count: 0` выключает модель) и в выключении самой ручки не владельцем, `reviews import` и
  CLI-импорты хвостов journals/theories/ci-status отказывают с штатной командой; при
  выключенной ручке поведение прежнее. `--no-verify` и прямой SQL технически не запретить -
  они учитываются маркерами и ловятся guard/дрейфом; инвентарь маршрутов -
  `lib/process/bypass.mjs`, описание - `references/bypass.md`.
- k5967: бриф кодера - минимальная выжимка карточки: `cardBriefDigest` в
  `lib/process/coder-brief.mjs` оставляет цель, критерий, ограничения, файлы, тесты и проверки
  целиком, а контекст/план/оценку сжимает до ссылки на карточку (`card_show`); короткая карточка
  и карточка без меток не режутся, огромный неразмеченный note ограничен. `flow-launch` отдаёт
  кодеру выжимку вместо note целиком, файлы из карточки и без процессных наблюдений/метаданных;
  `brief.mjs` для кодера убирает снимок фактов, калибровку, пути задачи, Aegis и правила режимов,
  оставляя проектные скилы ссылкой. `briefSize` - символы/байты/строки/оценка токенов для
  замеров до/после; `mentionedFiles` - файлы из note для строки «файлы среза» и тестов.
- k5950: молниеносное восстановление агентов после краша/рестарта DSH. `lib/services/recovery.mjs`:
  `planRecovery` (карточка In Progress + открытый замер + inactive-сессия → resume-план,
  сессии нет → handover-план, закрытый замер/сессия running/чужой живой владелец → плана нет),
  `recoverFromPlans` (короткое «продолжай с текущего места» в ту же сессию через send_message,
  продление lease и heartbeat, событие `agent_resume`; при недоступной сессии — fallback
  `agent_handover` в тот же worktree + `spawn_request` с handover-файлом в промпте).
  Инструмент `recover_agents {dryRun?, card?}` и авто-восстановление при старте плагина/
  появлении корневого агента (`agent/created`, один раз на корневую сессию). Тик не хоронит
  возобновляемые inactive-сессии (`recovery.resumable`): без `agent_fail`/retire/agent_ttl,
  без автозакрытия замера и `agent_stall`; `session-agents.listByRoot` читает дерево по
  персистентному каталогу сессии, `agentLive.beat` пишет heartbeat одного агента. Событие
  `agent_resume` внесено в O.2 и `event-registry.mjs`.
- k5916: инструменты конфигурации процесса вместо CLI `lib/config/cli.mjs`: `config_show`
  (действующий конфиг процесса из store, плоские ключи с источником store/defaults,
  источники секций, проблемы схемы), `config_import` (dry-run по умолчанию, запись только
  с `confirm:true`, идемпотентность, событие `settings_change` с `source=config_import` на
  каждый изменившийся ключ), `config_export` (объект или файл, `dryRun`). Права: владелец
  всегда, оркестратор — по `automation.leadCanChangeSettings`, агент/system — `CONFIG_FORBIDDEN`.
  Путь файла — аргументом, корень проекта — из workspace; тесты на синтетическом temp-репозитории.
- k5906: ошибочную строку журнала итераций можно исправить или удалить штатно:
  `store.journals.iterations.get/update/remove(id)` и `retros.get/update/remove(id)`,
  инструмент `journal_fix` (или `dsh-orchestrator journals fix --id …`) меняет строку в store,
  пишет событие `journal_row_changed` в той же транзакции и перерендеривает
  журналы метрик и ретро из store — прямой SQL и ручная резка файла больше не нужны.
- k5917: реестр инструментов сверен с доками бандла. В `lib/tools/registry.mjs` зарегистрированы
  обещанные в `SKILL.md` инструменты брифа `brief_set` / `brief_show` / `brief_list`
  (полный текст брифа в render, доменные отказы `CARD_NOT_FOUND` / `BRIEF_NOT_FOUND` через
  конверт) и `notification_ack_all` (паритет с действием панели «прочитать все»);
  `orchestrator_status` экспортируется из `index.js` для сверки. `docs/tools.md` переписан
  как полная карта всех 78 зарегистрированных инструментов: дословный `description` tool
  definition, «когда звать», аргументы (с `*` обязательных), канонический ответ и права
  (фактический гейт кода или пометка, где контракт строже); убраны не-инструменты из таблиц,
  добавлены разделы брифов, worktree/git, хуков, улучшений, уведомлений. `README.md` и
  `SKILL.md` перечисляют каждый зарегистрированный инструмент; тест
  `lib/tools/docs-tools.test.mjs` сверяет реестр ↔ `docs/tools.md` (имя, description,
  аргументы/обязательность, ответ, права) и упоминания в `SKILL.md`/`README.md`, а
  `registry.test.mjs` — адаптеры брифов и `notification_ack_all`. Универсально: тесты на
  временном store, без путей и имён проекта.
- k5936: доска показывает время без открытия карточки: в ответе `GET /board` на карточку — `forecastMin` (P50 единого прогноза k5929, фолбэк `estimateMinutes`, иначе null), `elapsedMin` (работа по сегментам замеров, паузы не входят, открытый сегмент до now), `remainingMin`, `overrunMin`, `started`, `source`; на колонку — `time` с суммой прогноза (Triage/Todo) или остатка (идущие колонки), числом карточек и без оценки, у Done/Archive суммы нет. Клиент рисует мелкий чип в мета-строке карточки («~60 мин», «осталось ~25 мин», «перерасход 10 мин» акцентом) и неброскую «Σ ~4 ч 20 м» в шапке колонки; рамки эпиков красятся детерминированно по хешу id (палитра `--epic-*`), у детей — пунктир того же цвета.
- k5933: именованные этапы замера — штатно: маппинг tool→stage расширен на реальные инструменты сессий DSH (мета-тулы, карточка, git, проверки, interactive), остаток шага модели без инструмента относится к ближайшему именованному этапу, а не в авто-`other`; `agent-timer stage` сразу пишет этап в открытый замер store (источник становится `mixed`), `finish` не дублирует уже записанные именованные этапы и не пишет авто-`other`, если они есть; секунды этапов копятся до округления (факт калибровки не завышается); доля `work_unknown` среди пар с C (`unknownShare`, `namedWork`, `legacyClean`) видна в guard, тик-отчёте, панели и дашборде; guard при закрытии и spawn-guard (предупреждение) проверяют наличие именованных этапов у закрытого замера; бриф и `references/estimation.md` обновлены; тесты lifecycle/estimate-calibration/tick-report/panel/guard.
- k5904: поток запуска по `spawn_request`: при `assigned` сервис сам выделяет worktree+lease под агента, открывает замер, собирает бриф из note карточки, Соула/вставок роли и активного инжекта store (версия брифа сохраняется в store), добавляет «Изоляция: worktree …» и запускает субагента с `cwd`=worktree (`ctx.subagents.startActivation`); без хост-API возвращает готовый `launch.subagent`. Закрытие: замер закрывается lifecycle по `subagent/end` или при Done, перевод в Done (`card_move`/`card_status`/`card_change`/финальный `flow_event`) снимает worktree+lease (ошибка сноса — событие `worktree_cleanup_failed`). Контракт `spawn_request({card, role}) → assigned|idle` и схема store не менялись. Инструкции оркестратора обновлены: ручные worktree/agent-timer/dispatch/промпт не нужны.
- k5924: окно калибровки `experiments.calibrationWindow = 0` — штатный режим «вся история пар»: схема `int(0,180)`, `calibrationWindowOf` принимает 0 (не откатывает к 180), guard/бриф/тик/панель/таймер/дашборд считают по всей истории; подсказки и валидация в настройках панели (0 — вся история), вывод тика без «из 0», подписи дашборда «вся история».
- k5929: методика оценки k5926 внедрена в код: единый расчёт `estimate-calibration` и одно окно `store → experiments.calibrationWindow` (по умолчанию 180) для guard, брифа, тика, дашборда, панели и таймера; иерархия с ролью на каждом уровне (C×модель×тип×роль×режим → … → C → глобальный k), `MIN_TRUST=5`, `SHRINK=4`, усадка к ближайшему надёжному родителю; факт = работа по именованным этапам без `blocked`/`bootstrap`/`other` (`other` без разбивки — `work_unknown`, счётчики `excludedWait/UnknownWork/Empty/Duplicate`); `predictFor` отдаёт P50/P80/[P10;P90], доверие, `n`, `k`, `lowData` (C5 не оценивается минутами среза); метрики MedAPE/±30%/bias%/покрытие считаются от факта, добавлен rolling-origin бэктест и базовые линии, LOO — диагностика; двустороннее предупреждение guard/spawn-guard (`>1.5×P80` или `<P10/1.5`) с записью в карточку, интервал/доверие/ошибка в брифе, тике, панели и таймере (`overrun` на финише); синтетические тесты и обновлённый клиент панели.
- k5932: единый источник liveness субагентов всех сессий DSH проекта — таблица `agent_live`
  (схема v17, после v16 k5930): каждая сессия/лид пишет heartbeat своего дерева субагентов с TTL (5 мин,
  `owner`/лид, `session_id`, статус, карточка/модель/роль); тик плагина помнит все сессии
  процесса и обновляет их heartbeat + общий снимок `.dsh/agents-live.json` объединением.
  `agent_status`, панель «Агенты», `agent_ping`, `retire`, `busy`/слоты `spawn_request` и
  `pool_show` читают этот источник: агенты другой сессии видны активными с пометкой
  сессии/лида (`owner`, `sessionId`, `remote`), протухший heartbeat не активен (`stale`),
  `retire` работает по имени и для heartbeat-only агента, `live-status` не выводит чужого
  живого агента в `dead`. Вкладка «Агенты» получила колонку «сессия / лид» и бейдж
  «другая сессия»; `agent_ping` чужой сессии честно `remote` с `deliveryNote`.

- k5926: методика оценки карточек в бандле — `references/estimation.md`: шкала C1–C5 с якорями для карточек, поля `complexity`/`estimateMinutes`, работа против ожидания, иерархия групп с ролью, P50/P80 и 80%-й интервал, метрики качества (MedAPE, ±30%, bias, покрытие) и rolling-origin бэктест, предупреждения guard/брифа/тика/панели, разбор провала прогноза и список внедрения в код; ссылка из `SKILL.md`.
- k5894: жизненный цикл улучшения (§15.6) - таблица `improvement_candidates` (схема v14):
  кандидат из сигнала, ровно один путь (inject | card | practice) с конкретной ссылкой,
  пре-регистрация метрики и окна, дата включения, эффект и эпитафия при архиве. Сервис
  `lib/services/improvements.mjs` открывает кандидатов из сигналов, считает эффект
  кластерным bootstrap «до/после» (тот же код, что у A/B), подтверждённое оставляет,
  неэффективное и просроченное автоматически архивирует (`sweep_improvements` в тике).
  Инструменты `improvement_list` / `improvement_choose` / `improvement_close`; правило
  guard «улучшения» (подтверждённое без пути, без даты/эффекта, мёртвое вне архива,
  лимит 10 живых инжектов). Настройки `improvements.injectLimit`, `openWindowHours`,
  `effectWindowDays`, `minSamples`.

### Fixed

- k6036: матрица флоу (типы × пресеты × события × состояния) и три исправления.
  Реплей сверяется с фактической колонкой карточки: после сервисного переноса без
  flow-события (`board_rollback`) или смены пресета на ходу карточка больше не остаётся
  в чужом этапе; карточка вне этапов пресета (Triage, Archive, Pre-release) события флоу
  не принимает до переноса в этап, а не продолжает старый путь. Повтор `block` с новой
  причиной обновляет пометку: причина входит в ключ receipt, поэтому та же причина
  по-прежнему идемпотентна. Receipt по последнему переходу не глушит переход после
  сервисного переноса - ключ получает этап, когда журнал разошёлся с колонкой.
  Тесты: `lib/flow-matrix.test.mjs` (матрица и регрессии), `lib/flow-runner.test.mjs`,
  `lib/tools/flow.test.mjs`.

- k6021: карточка без замера (родительская, тестовая, процессная) закрывается итерацией
  без ручного ввода гейтов. `iteration_close`, `iteration-close` и `metric.mjs` пишут
  `gates 0`, а ретро получает пометку «гейтов не было: нет замера», когда у карточки нет
  ни одного закрытого замера и нет stage-записей `gates` в `metrics-raw.jsonl`
  (legacy stage-записи честнее нуля - берётся их число). Для карточки с замером правило
  не ослаблено: гейты - только из этапов замера («нет данных», если этапов нет), ручной
  `--gates` (даже 0) и `--na "gates: …"` отклоняются. Тесты:
  `lib/services/iteration-metrics.test.mjs`, `lib/tools/journals.test.mjs`,
  `test/guard/legacy/guard.test.mjs`.

- k6020: `Retire` на работающем агенте больше не оставляет карточку `running` с открытым
  замером и занятым слотом пула. Панельный роут `agents/retire` отказывает (`AGENT_RUNNING`,
  409) и ничего не меняет, если у агента есть открытая работа (замер или карточка), а свежий
  heartbeat говорит `running`: retire не останавливает сессию - для этого есть «Стоп»
  (`agent_stop`) или «Перехват» (`agent_handover`). Ушедшего агента (свежего heartbeat нет)
  retire освобождает как `agent_stop`: открытые замеры закрываются, карточка снимается с
  `running` (`waiting`, без агента, событие `status_change`), поэтому повторный
  `spawn_request` получает новый замер, а не унаследованный. Общий источник открытой работы -
  `openWorkOfAgent` (`lib/services/agent-release.mjs`). Тесты:
  `lib/services/agent-release.test.mjs`, `lib/services/panel-routes.test.mjs`.

- k6008: `agent_stop` действительно освобождает поток. После принятого interrupt
  (`ctx.subagents.interrupt`) сервис `releaseStoppedAgent` закрывает все открытые замеры
  агента (финиш, не пауза), снимает карточку с `running` (`waiting`, `currentAgent`/
  `currentModel` пусты, событие `status_change`), а остановленный агент выводится из пула;
  повторный `spawn_request` поднимает новый замер/поток (`reused:false`, новое имя), а не
  переиспользует остановленный. Не принятый interrupt ничего не освобождает. Событие
  `agent_stop` теперь несёт `cardId`. Тесты: `lib/tools/spawn-stop.test.mjs`.

- k6001: `finalize_slice` уважает лимиты lite-режима. Для карточки в lite-флоу
  (`presetNameFor` = `lite`) при `liteWork.enabled` объём фактического среза сверяется
  с `liteWork.maxFiles`/`maxLines` тем же правилом, что legacy-путь (`liteScopeProblems`):
  файлов и строк (added+deleted по `git --numstat`, бинарные не считаются) не больше потолка.
  Превышение - отказ `LITE` до коммита и мержа с числами в details; full/standard/quick
  и выключенный liteWork не затронуты. Тесты: `lib/services/finalize-slice.test.mjs`.
- k6016: осиротевший worker больше не может записать итерацию повторно. Перед записью
  (`closeIteration`) worker атомарно продлевает lease (`autoIterationQueue.renew`: только
  свой `running` с живым сроком, уже выданный срок не сокращается) и при потерянном lease
  завершает задание как `lease-lost` без метрики/ретро. Supervisor передаёт воркеру тот же
  срок lease, что у захвата (`timeoutSec + 30 с`). Тест: w1 с коротким lease, перехват w2,
  w1 завершает - ровно одна строка итерации и одна метрика.
- k5991: `flow_event({event: 'block', reason?})` больше не отказывает `INVALID_ARGUMENT`
  (`INVALID_ARGUMENT` был из-за «событие не меняет этап»: в пресетах ключ block ведёт на тот
  же этап). block - боковой статус, а не переход: инструмент ставит `status blocked` и
  `blockedReason` (`reason` или `block`), пишет событие `status_change` вместо
  `flow_transition`, этап и колонку не меняет; работает на owner-этапе без `decision` и от
  агента, повтор идемпотентен receipt-ом, следующий успешный переход снимает пометку.
  Схема инструмента получила `reason`; `docs/tools.md` и контракт флоу синхронизированы.
- k5992: закрытие карточки — один штатный путь: `flow_event` на финальном этапе или `card_move`
  в Done с `confirm` (событие `done` один раз, закрытие замера, снос worktree/lease).
  `card_status {status: done}` и `card_change {patch: {status: done}}` отклоняются с кодом
  `DONE_VIA_FLOW` до любых записей (карточка, события и замер не меняются) — дубль закрытия
  `done + status_change + done` и «закрытая, но не в Done» карточка больше невозможны.
  Описания инструментов и `docs/tools.md` синхронизированы; тесты — `lib/tools/cards-done.test.mjs`.
- k5974: поллинги панели не крутятся в фоне: общий умный поллинг (`client-src/polling.js`)
  ставит интервал только пока вкладка видима, окно в фокусе и корень панели в вьюпорте
  (IntersectionObserver), на hidden/blur/уход из вьюпорта снимает его, а на возврате делает
  один догоняющий refresh и снова интервал (без дублей). Переведены источник доски (Доска и
  боковая панель), ленты Агентов/Пула и live-опрос Журнала; подписка сайдбара снимается, когда
  панель вне вьюпорта. Ленты переживают перемонтирование кешем последнего удачного снимка
  (`client-src/feed-cache.js`) - возврат на вкладку без скелетона; на время первого/ручного
  повтора виден `refreshing`-индикатор, старые данные остаются (SWR). При открытии панели
  один раз прогреваются все ленты (доска, агенты, пул, журнал, метрики; `client-src/warmup.js`) -
  вкладка открывается с данными; прогрев и поллинг в скрытой вкладке/окне без фокуса не идут.
- k5947: модель пула выключается штатно, без удаления записи через `setting_change`:
  `pool.models[].count` и `maxWorkers` принимают 0, `pool_change({model, count: 0})` меняет
  настройку и пишет `settings_change`. Выключенная модель не даёт слотов: `pool_show` отдаёт
  `maxWorkers 0, free 0`, спавн её не выбирает (и в pair-семантике), в панели она помечена
  «выключена», а guard считает `pool.size` по включённым моделям (все выключены - 0 слотов).
- k5907: флоу карточки совпадает с фактическим циклом. Пресеты `lite`/`standard`/`full`
  ведут `todo → coding(in_progress) → [review] → [testing] → done` без фантомных
  plan/approve/pre_release и обязательных checks; переходы по фактам `start`/`accept`/`return`
  (повтор `accept` на следующем этапе больше не глушится идемпотентностью). `flow_event` и
  `card_move` - оба штатные: пишут `flow_transition`/`column_leave`/`column_enter`, spawn и
  dispatch при переносе в In Progress тоже пишут `flow_transition manual_move`. Закрытие в
  Done (`flow_event`, `card_move`, `card_status done`) фиксируется событием `done` и снимает
  открытый замер; панель показывает этап по фактической колонке без фантомов.

### Changed

- k6033: вход в панель не грузит все экраны сразу. На входе греется только быстрая лента
  агентов, остальные ленты (доска, журнал, метрики) прогреваются по намерению - наведение
  или фокус на вкладке - либо при открытии экрана; пул грузится своей подвкладкой. Журнал
  открывается последней страницей и листается вглубь по `before` вместо чтения всего
  журнала: `log_tail` получил режимы `latest`/`before` и фильтр `actor`, ответ -
  `oldest`/`hasMore`. Фильтры журнала (тип/карточка/агент) сохраняются в `panel.ui` и
  сужают выборку на сервере, период и поиск - по загруженной ленте.
- k5877: настройки процесса (pool, workers, gates, liteWork, agents, ownerApprovals и пути
  журналов итерации) читаются из store (`settings`); JSON-файл конфигурации процесса -
  только формат импорта/экспорта (`lib/config/cli.mjs import|export`). Состав ключей процесса -
  один реестр `PROCESS_SETTING_KEYS` в `lib/store/settings.mjs`.

## [2.0.0] - 2026-12-18

Крупная переделка режима: от «скилл + скрипты проекта» к плагину DSH со своим store.
Состояние процесса (доска, флоу, пул, замеры, настройки) ведёт SQLite проекта, а не
JSON-файлы доски и журналов; CLI проекта остаются тонкими клиентами store.

### Added

- **Store - единственный писатель.** SQLite `<project>/.dsh/orchestrator.db` (WAL);
  наружу только repository API - никакого SQL из сервисов, инструментов и панели.
  - Схема v3: `columns`, `cards`, `card_comments`, `card_comment_acks`, `attachments`,
    `releases`, `release_check_runs`, `events`, `agents`, `measurements`, `settings`,
    `soul_versions`, `experiments`, `command_receipts`.
  - Миграции по `PRAGMA user_version` одной транзакцией, с автоматическим backup до неё;
    молчаливый downgrade запрещён - если БД новее кода, старт падает с явной ошибкой
    «БД новее кода: обнови плагин или откати backup».
  - Command receipts: каждая мутация идемпотентна по ключу, повтор возвращает сохранённый
    результат без второго события.
  - Журнал `events` - единый источник метрик и петли: kind только из реестра, обязательны
    `actor` и `rules_version`, при A/B - `exp_id` и `arm`.
  - Настройки: реестр схем (§O.6) с валидацией при записи; значения `secret.*` шифруются
    AES-GCM.
  - Вложения - файлами (`.dsh/attachments/<cardId>/…`, в БД метаданные): ≤10 файлов на
    карточку, ≤5 МБ каждый, png/jpeg/webp/gif; наружу только id и URL инструмента.
  - Хранение: жёсткий лимит 1 ГБ (БД + вложения), warn ≥700 МБ, prune ≥900 МБ с целью
    ≤700 МБ; retention events 180 дней, measurements 365; архив JSONL; backup
    ежедневно с хранением 7 копий, restore - команда с подтверждением и проверкой после.
- **Доска и карточки.** Восемь семантических колонок (`triage`, `todo`, `in_progress`,
  `review`, `testing`, `pre_release`, `done`, `archive`); WIP-лимит колонки - мягкий.
  - Triage - общий бэклог на все релизы; перенос Triage→Todo только вручную владельцем или
    оркестратором по запросу, рычаг «Приём из Triage открыт/закрыт».
  - Режимы доски `kanban` (непрерывный поток) и `release` (партия по релизу), стоп-кнопка,
    ручной режим флоу.
  - Статусы карточки (running, waiting, suspended с причиной, blocked, failed, done) с одним
    владельцем записи на пару «колонка, статус»; дедлайн - красной точкой, не сменой статуса.
  - Эпики: `parent/orderNo/prev`; дочерняя стартует, когда prev в Pre-release; в релиз
    берётся связный префикс эпика.
  - Done - только после пуша, зелёного dev-CI, смерженного PR и зелёного main-CI (ручной
    перенос - с confirm и честной записью `manual_override`); лимит Done переполнение уходит
    в Archive тиком.
  - Ручные переносы пишутся в журнал (`manual_move`, `manual_override`) и участвуют в
    реплее флоу.
- **Движок флоу и flow-runner.** Чистое ядро без IO: пресеты `lite`/`standard`/`full`,
  контракт этапа (`column`, `attention: owner|auto`, `checks`, `onFail`, `transitions`),
  трансформация ручного режима, `flowForCard` и полная валидация пресета
  (неизвестная колонка/check, недостижимый этап, цикл без выхода, битые extends).
  Runner применяет событие: реплей `flow_transition` от start (ручной перенос сбрасывает базу),
  сверка checks, intake событий потоков (`ready_for_accept`, `review_verdict`,
  `test_verdict`, `blocked`), одна транзакция на переход + receipt. Owner-этап ждёт решение
  оркестратора, auto - идёт сам при зелёных проверках.
- **Пул и агенты.** `pool.models[] {model, count, maxWorkers, supportsImages}` и
  `pool.branch`; `count` - слот (кодер ИЛИ ревьюер), `maxWorkers` - потолок кодеров, предел
  кодеров - сумма maxWorkers (MAX_POOL отменён), занятость считается по моделям, имя агента -
  метка. UI-карточки - моделям с `supportsImages`, если такие в пуле есть.
  - TTL сессии 60 мин и пересоздание новым именем в том же worktree (`agent_respawn`,
    замер не закрывается молча), lease/worktree под потоки.
  - Спавн решает сервис по данным: очередь, слоты, prev, review WIP, бюджет ошибок, TTL,
    стоп, режим доски; модель только просит, исход - `spawn_assigned` или `spawn_idle` с
    причиной. Если прямого API спавна нет - `spawn_request` событием и бриф, поток
    поднимает оркестратор.
  - Ретраи провайдера (429/401/403/5xx) 10/30/60 с, до 3; смена модели - только при
    `automation.failoverModels`.
  - Мастер добавления модели честный: проверка каталога профиля DSH (read-only), готовый
    сниппет `cordis.patch.yml` + allowedModels, статус `unregistered` → `active` по тику;
    файлы профиля плагин не правит.
- **Хостовые сервисы (без LLM), один сервис - одно правило.** Тик/reconcile (60 с,
  изолированные проверки, никогда не спавнит и не зовёт модель), guard, spawn, integrate
  (мерж среза, авто-проверка списка файлов, причины отказа `dirty|files|ci|conflict`),
  release/CI-адаптер (`GitProvider` github или manual; без токена/git - честный `unknown`),
  metrics/experiments, live-status (статус из инфраструктуры, не heartbeat агента), notify
  (матрица событие × канал, дедуп 10 мин), backup/prune, временные файлы и worktree.
- **Панель (client, React/TS).** Экраны S1–S10: полная панель (Доска · Метрики · Журнал ·
  Настройки), боковая компактная, drawer карточки «наезд» (описание, комментарии с ack,
  история, вложения), метрики, журнал с live-паузой, модалка настроек (9 разделов +
  «Роли и Соул»), уведомления (тост, чат-строка, центр), стек эпика, служебные состояния.
  - Оптимистичное обновление с откатом при ошибке инструмента, offline-режим с запретом
    мутаций до связи, realtime через подписки или polling.
  - Паритет «чат = UI»: любое действие панели - тот же инструмент, что зовёт оркестратор из
    чата; в журнале они неотличимы, кроме актора.
- **Метрики и экспериментальная петля.** Все метрики - из `events` + `measurements`:
  flow efficiency, lead/cycle time, WIP-aging, rework rate, MTTR, throughput, queue time
  по этапам, agent churn и др.; stage-минуты с учётом источника (`hooks` | `agent` | `mixed`).
  Петля: боль = value × weight × (1 + uncertainty), выбор рычага Thompson sampling,
  кластерный bootstrap по карточкам, четыре исхода - adopt / revert / extend / set-aside;
  12 рычагов, пре-регистрация правила решения, `n_stop` ≥15 карточек или ≥50 событий на руку,
  одновременно ≤2 экспериментов; рука per-card (`hash(cardId+expId)%2`), эффективные настройки
  `effectiveSettings(cardId, key)`, `rules_version` = хэш эффективных значений в каждом событии.
- **Token-авторизация и секреты.** Контракт data-интерфейса: заголовок
  `X-Orchestrator-Token`; по умолчанию слушается только loopback без токена; при bind
  не-loopback или `access.dataAuth=true` токен обязателен (хэш в настройках
  `access.tokenHash`). Ключ шифрования - из `DSH_SECRET_KEY`/`ORCH_SECRET_KEY`, иначе
  генерируется `.dsh/.secret` (32 байта, git-ignore); без ключа - открытый текст и
  предупреждение. Потеря ключа = токены вводятся заново в панели.
- **Пресет «Оркестратор».** `cordis.patch.yml`: одна запись `@deepseek-ai/dsh-agent-preset`
  с `config.id: orchestrator` - persona v2 (тонкий bootstrap), PTC-исполнитель, плагин
  режима `@local/dsh-orchestrator`, делегирование (`subagent`/`subagent_fork`,
  `workflow-ptc`), jobs/schedule, plan-mode, compaction, skill/goal, plugin-manager.
  - `package.json` - bundle-манифест: semver, `engines.dsh` (`0.2.2-rc.5`),
    `dsh.compatibility` (`dsh`, `dshReleases`, профили web/desktop) и `dsh.bundle.patch`;
    установка/удаление - через `plugin_manager`.
  - Соул ролей: текст владельца в БД (`soul_versions` - снапшоты для отката) плюс вставки
    оркестратора отдельным слоем; сборка брифа Соул → вставки → инжект → задание → карточка.
- **PTC-режим.** В пресете напрямую вызывается только `run_code`; остальные инструменты -
  биндинги `await tools.<имя>(args)` внутри программы (до 10 параллельных read-only
  подвызовов, таймаут программы 120 с, потолок 600 с). У инструментов нет `exec`/`sql`/
  `edit_file`: произвольный код и файлы - не язык режима.

### Changed

- Режим работает только инструментами плагина (`card_*`, `flow_event`, `setting_*`,
  `pool_*`, `release_*`): доска, пул и настройки не правятся shell-ом и файлами.
- Настройки меняются только по явной команде владельца с `ownerInstruction`; без неё -
  `NEEDS_OWNER_INSTRUCTION`. Воркеры не меняют настройки - только `setting_propose`.
  Владелец в UI/чате от своего имени инструкцию не прикладывает.
- Внешние CLI проекта - тонкие клиенты store, а не самостоятельные писатели JSON-доски и
  журналов; JSON-файл конфигурации процесса читается один раз при импорте настроек и дальше
  плагином не пишется.
- Markdown-файлы задач больше не источник правды: задача живёт в карточке (note/комментарии);
  файлы архивируются при cutover, а не удаляются молча.
- JSON доски и журналов - только импорт/экспорт (`board_export`/`board_import`).
- Старая штатная панель доски DSH отключается и не используется («висит, не работаем»).
- Downgrade БД на старую версию кода - явная ошибка вместо работы вслепую.

### Removed

- `MAX_POOL`: предел кодеров - сумма `maxWorkers` моделей пула.
- Два писателя в доску и журналы (JSON-файлы как источник правды).

### Миграция с 1.x

1.x - режим «скилл + скрипты проекта» с доской `.dsh-kanban.json` и JSON-журналами;
2.0.0 переносит их в SQLite-store.

**Порядок**
1. Backup: снапшот БД перед импортом (`VACUUM INTO .dsh/backups/`); плановые бэкапы -
   ежедневно, 7 копий.
2. Dry-run: `node dsh-orchestrator/lib/cli/migrate-to-store.mjs` - по умолчанию ничего не пишет, печатает план
   и отчёт сверки (`--json` - машинный вид, пути источников переопределяются флагами).
3. Проверить отчёт N→N: карточки, комментарии, вложения, замеры, настройки. Любое
   расхождение - ошибка.
4. Запись: `--apply` - одной транзакцией; при расхождении сверки транзакция откатывается,
   exit 1.
5. Повторный запуск безопасен: command receipts по ключу источника, ничего не дублируется.
6. Cutover: панель старой доски отключается; единственный писатель с этого момента - store.

**Что импортируется**
- `.dsh-kanban.json`: колонки по маппингу `c3467→triage, c1→todo, c2→in_progress, c3→review,
  c4→done` + сид недостающих; карточки (колонка, title, type, priority, C, note, parent/order,
  due_at, done_at, legacy_source, tags); комментарии (author, source human|agent,
  requires_ack); вложения из `images[]`.
- Журналы: `metrics-raw.jsonl` → measurements + events (started/stage/finish), `retro-log.md`
  → события `iteration_closed`, комментарии доски → `comment_added`.
- Настройки из JSON-файла конфигурации процесса (pool.models, pool.branch, review.wipLimit,
  agents.maxSessionMinutes) - только ещё не заданные ключи, каждое изменение событием
  `settings_change`.

**Откат**
- До cutover: старый писатель жив, БД - сайдкар; откат - просто перестать пользоваться store.
- После cutover: restore последнего backup + вернуть панель старой доски. Restore - штатная
  команда с подтверждением и проверкой после (открыть БД, прогнать reconcile тика).
- Откат на старую версию кода запрещён: БД новее кода - явная ошибка с предложением
  откатиться на backup.

**Что изменилось для CLI-пользователей**
- Внешние CLI проекта остаются, но работают как тонкие клиенты store; прямой правки
  `.dsh-kanban.json` больше нет.
- JSON остаётся только для импорта/экспорта: `board_export` - read-only дамп (секреты
  исключены, события окном с лимитом), `board_import` - dry-run по умолчанию, запись только
  с `confirm: true`, receipt по sha256 файла, сверка N→N по таблицам, отказ при чужой версии
  схемы или секретах в дампе.
- Markdown-файлы задач перестают быть источником правды; JSON-файл конфигурации процесса
  больше не пишется плагином.
- Инструменты вызываются внутри `run_code`: `await tools.<имя>(args)`.

**Оговорки первого прогона**
- `release.*` не импортируется - в JSON-конфиге процесса источника нет; `release_id` карточек null.
- Тип карточки из метки доски: `bug` → type bug, остальное - feat.
- id вложения выдаёт store (UUID), а не sha256 содержимого.
- `finish` не отдельный kind: закрывает `measurement.finish_ts`.
- `iteration_closed.totalMin` может быть null: журнал ретро не хранит итог минут.

## Ссылки

- SPEC плагина v4.1 (архив в репозитории проекта) - архитектура, данные, флоу, сервисы,
  инструменты, UI, миграция, кодовые контракты.
- UI-SPEC панели (S1–S10) и модель данных панели - заметки проекта (соседний checkout).
- Архитектура: `ARCHITECTURE.md`; карта инструментов: `docs/tools.md`; установка:
  `INSTALL.md`.