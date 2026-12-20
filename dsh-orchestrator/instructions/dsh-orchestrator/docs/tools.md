# Карта инструментов оркестратора (App K)

Канонический список инструментов бандла `@local/dsh-orchestrator`: имя, что делает
(дословно `description` из tool definition), когда звать, аргументы, ответ и права.
Права и акторы - §16.1/§16.4, действия панели - Приложение J. Имена - с подчёркиванием
(`card_find`, `flow_event`), как у инструментов DSH.

В PTC-режиме напрямую вызывается только `run_code`; все инструменты этой карты - биндинги
внутри программы: `await tools.card_find({...})`. Прямой вызов любого из них вне
`run_code` даёт `UNKNOWN_TOOL`.

## Как читать карту

- Колонка «Что делает (tool definition)» дословно совпадает с `description` определения
  инструмента в реестре (`lib/tools/registry.mjs` и `orchestrator_status` в `index.js`).
- «Аргументы» перечисляют свойства JSON Schema; `*` — обязательный аргумент. Набор и
  обязательность сверяются с `parameters` тестом `lib/tools/docs-tools.test.mjs`.
- «Ответ» — каноническое значение `result` внутри конверта `{ok:true, result}`; ошибка
  всегда `{ok:false, code, message}` (доменный код или `INVALID_ARGUMENT`, `NO_WORKSPACE`,
  `CONFIG`).
- «Права» показывают фактический гейт кода: `все` — инструмент не проверяет актора
  (ролевые ограничения пресета остаются контрактом и дисциплиной), `user`/`lead`/`agent`
  и условия — проверка есть, отказ с кодом (`*_FORBIDDEN`, `NEEDS_OWNER_INSTRUCTION` и др.).
  Где контракт Приложения K строже кода, это указано явно.
- Тест полноты `lib/tools/docs-tools.test.mjs` сверяет множество зарегистрированных
  инструментов с этой картой, а упоминания инструментов в `SKILL.md` и `README.md` — с
  реестром: недокументированный инструмент или обещание несуществующего — красный тест.

## Права (кто может звать)

| Метка | Кто | Пояснение |
|---|---|---|
| user | владелец | UI панели или чат от своего имени; всегда все ключи |
| lead | оркестратор | главная сессия пресета «Оркестратор»; настройки - по `ownerInstruction` |
| agent | поток | дочерняя сессия сабагента: только ролевые инструменты по своей карточке |
| system | сервисы плагина | тик, runner, spawn, integrate, release, CI - механика без модели |

Deny by default: незарегистрированная агентная сессия считается `agent`, а не `lead`.

## Список инструментов

## Доска и карточки

| Инструмент | Что делает (tool definition) | Когда звать и детали | Аргументы | Ответ | Права |
|---|---|---|---|---|---|
| `card_find` | Find cards on the project board by text and filters; returns a brief list. | когда нужен срез доски или карточка перед действием; фильтры по query, column, status, agent, model, type, parent, tag, release; limit по умолчанию 50 | `query`, `column`, `status`, `agent`, `model`, `type`, `parent`, `tag`, `release`, `limit` | массив кратких карточек `{id, title, columnId, column, type, priority, status, statusReason, tags, complexity, estimateMinutes, agent, model, release, parent, orderNo}` | все |
| `card_show` | Show one card with its comments, children and recent events. | перед работой с карточкой и для отчёта; поля карточки, комментарии, дети и последние события | `id`* | полная карточка `{...card, comments[], children[], events[]}` | все |
| `card_create` | Create a card in a board column (first column by default). Outside the first (intake) column an estimate is required: complexity and estimateMinutes together. | новая работа в Triage / ребёнок эпика; вне первой (приёмочной) колонки оценка обязательна: complexity и estimateMinutes парой | `title`*, `column`, `type`, `priority`, `note`, `parent`, `orderNo`, `complexity`, `estimateMinutes` | созданная карточка целиком (как card_show) | в коде — все; контракт — user/lead |
| `card_change` | Change card fields by patch; confirm is required for release_block. Done is set only by flow_event or card_move to Done. | разбор Triage, оценка C, правки из drawer; id и created_at неизменяемы; release_block — только с confirm; `status: done` отклоняется `DONE_VIA_FLOW` без записей — закрывайте через `flow_event` (финальный этап) или `card_move` в Done | `id`*, `patch`*, `confirm` | обновлённая карточка целиком (как card_show) | в коде — все; контракт — user/lead |
| `card_comment` | Add a comment to a card; requiresAck marks it for agent acknowledgement. | решения, числа проверок, замечания; обязательные к прочтению — с requiresAck | `id`*, `text`*, `requiresAck` | созданный комментарий `{id, cardId, author, source, text, requiresAck, createdAt}` | в коде — все; контракт — user/lead |
| `card_ack` | Acknowledge a card comment as the calling agent. | первым делом после спавна: подтвердить readAck по списку брифа | `id`*, `commentId`*, `agent` | `{commentId, agent, acks[]}` — отметки прочтения комментария | в коде — все; контракт — agent своей карточки |
| `card_move` | Move a card to another column; moving to Done needs confirm; returning a card to Triage needs a card comment with the reason after its last start or move. overridePrev records a manual override of the prev wait (user/lead only). | DnD владельца; штатный ручной путь оркестратора наравне с flow_event; пишет manual_move + flow_transition + пару колонок; возврат в Triage из другой колонки требует комментария с причиной не старше последнего старта/перехода карточки — сначала `card_comment`, иначе `TRIAGE_COMMENT_REQUIRED`; в Done — confirm, status done, событие done, снятие замера и worktree/lease; `overridePrev: true` (только user/lead) пишет manual_override {from,to,what:"prev_wait"} после column_enter — spawn проходит ожидание prev до следующего входа в колонку; перенос в текущую колонку с overridePrev пишет только override | `id`*, `column`*, `reason`*, `confirm`, `overridePrev` | карточка целиком в новой колонке (как card_show) | в коде — все; overridePrev — user/lead (иначе MANUAL_OVERRIDE_FORBIDDEN); возврат в Triage с комментарием — все акторы; контракт — user/lead |
| `card_status` | Set a card side status (running, suspended, blocked, waiting, failed). Done is set only by flow_event or card_move to Done. | сменить боковой статус (running, suspended, blocked, waiting, failed); release_block — с confirm; `done` отклоняется `DONE_VIA_FLOW` без записей (замер/worktree не трогаются) — закрытие только через `flow_event` или `card_move` в Done с confirm | `id`*, `status`*, `reason`, `confirm` | карточка целиком (как card_show) | в коде — все; контракт — user/lead |
| `card_attach` | Attach an image file to a card; the file is copied into the project .dsh/attachments. | скриншоты, артефакты среза; файл копируется в .dsh/attachments/<cardId>/ (≤10 на карточку, ≤5 МБ, png/jpeg/webp/gif), путь на диске наружу не отдаётся | `id`*, `path`* | вложение `{id, cardId, name, mime, size, addedBy, addedAt, url}`; url — непрозрачный `attachment://<id>` | в коде — все; контракт — user/lead |
| `card_detach` | Remove an attachment from a card by attachment id. | удалить вложение карточки по attachmentId; вложение другой карточки — ATTACHMENT_NOT_FOUND | `id`*, `attachmentId`* | `{id, cardId, removed: true}` | в коде — все; контракт — user/lead |
| `epic_children` | Create child cards of an epic with ordered positions. | декомпозиция эпика в Triage; каждой дочерней назначается orderNo (по умолчанию следующий), оценка complexity/estimateMinutes парой | `parent`*, `children`* | массив созданных карточек целиком (как card_show) | в коде — все; контракт — user/lead |
| `epic_stack` | List children of an epic in order. | показать стек, разбор эпика | `parent`* | массив кратких карточек детей в порядке orderNo | в коде — все; контракт — user/lead |
| `epic_reorder` | Reorder the children of an epic: ids is the full new order. | меняется контракт параллельности эпика; ids — полная перестановка детей, orderNo = позиция 1..N | `parent`*, `ids`* | новый стек детей (как epic_stack) | user/lead (иначе INVALID_ARGUMENT) |
| `board_export` | Export the board store as a JSON dump; returns the dump or writes it to path. | read-only JSON-дамп store: секреты исключены, события окном; без path дамп возвращается в ответе | `path`, `eventsDays`, `eventsLimit`, `measurementsLimit` | без path: `{exportedAt, eventsWindow, counts, dump}`; с path: `{exportedAt, eventsWindow, counts, path}` | все (read-only) |
| `board_import` | Import a board dump; dry-run by default, writes only with confirm. | миграция/восстановление из дампа; dry-run по умолчанию, запись только с confirm:true; receipt по sha256 файла, сверка N→N по таблицам; при automation.leadCanChangeSettings=false оркестратору отказ | `path`*, `confirm` | dry-run: `{dryRun:true, confirmRequired:true, path, alreadyImported, report, message}`; запись: `{replayed, dryRun:false, path, report{tables[]}, countsMatch, message}` | user/lead (lead — при automation.leadCanChangeSettings != false) |
| `orchestrator_status` | Summarize the project kanban board from the orchestrator store (.dsh/orchestrator.db): total cards and cards per column. Pass `column` to narrow to one column by id or title. | быстрая сводка доски по store; column — id или название колонки (без учёта регистра) | `column` | `{ok, message, boardPath, totalCards, columns:[{id, title, cards}]}` | все (read-only) |

## Брифы карточек

| Инструмент | Что делает (tool definition) | Когда звать и детали | Аргументы | Ответ | Права |
|---|---|---|---|---|---|
| `brief_set` | Save a new version of a card brief; version and hash are assigned by the store. | новая версия брифа карточки (вкладка «Бриф»); version и hash назначает store; agent — адресат брифа, по умолчанию вызывающий агент (у lead/user — null) | `card`*, `text`*, `agent` | строка брифа `{id, card, agent, version, text, hash, createdAt}`; render отдаёт полный текст | все |
| `brief_show` | Show the current (latest) version of a card brief. | текущая (последняя) версия брифа карточки; если версий нет — BRIEF_NOT_FOUND, неизвестная карточка — CARD_NOT_FOUND | `card`* | строка брифа `{id, card, agent, version, text, hash, createdAt}`; render отдаёт полный текст | все |
| `brief_list` | List all versions of a card brief, newest first. | вся история версий брифа карточки, новые первыми | `card`* | `{card, briefs:[{id, card, agent, version, text, hash, createdAt}]}` | все |

## Флоу и отчёты потоков

| Инструмент | Что делает (tool definition) | Когда звать и детали | Аргументы | Ответ | Права |
|---|---|---|---|---|---|
| `flow_event` | Apply one flow event to a card: moves it along the preset (Todo→In Progress→Review→Done; events start/accept/return) or marks it blocked with a reason; records the transition and done. overridePrev records a manual override of the prev wait (user/lead only). | событие перехода; event из transitions этапа (start/accept/return и др.) или block — не переход, а боковой статус: status blocked + blockedReason (`reason`, по умолчанию block), событие status_change, этап и колонка не меняются, следующий успешный переход снимает пометку (status waiting, blockedReason null), block не требует decision и работает на owner-этапе; decision на owner-этапе и manual_override на auto — только user/lead; этап восстанавливается реплеем flow_transition, но фактическая колонка карточки сильнее реплея (смена пресета на ходу, сервисный перенос); карточка вне этапов пресета (Triage, Archive, Pre-release) события не принимает — сначала перенос в этап, спавн кодера пишет manual_move с reason spawn; закрытие в Done пишет done и снимает замер и worktree/lease; `overridePrev: true` (только user/lead) пишет manual_override {from,to,what:"prev_wait"} после column_enter перехода, а при повторе уже применённого перехода — без дубля перехода; проверки этапа и decision не отменяет, block с overridePrev — INVALID_ARGUMENT | `card`*, `event`*, `decision`, `reason`, `overridePrev` | успех `{ok:true, from, to, eventId}`; block `{ok:true, blocked:true, moved:false, state, reason, eventId, checks}`; отказ `{ok:false, reason, state, checks:[{id, ok, detail}]}`, reason начинается с кода ошибки | все; decision и overridePrev — user/lead |
| `stage_report` | Report a stage of the work: writes a stage event and the stage of the open agent measurement. | агент докладывает этап/тайминг: stage, sec или timestamps, summary; пишет событие stage и этап открытого замера (measured); без agent-сессии — INVALID_ARGUMENT | `card`*, `stage`*, `sec`, `timestamps`, `summary` | `{ok:true, eventId, stage, sec, measured}` или отказ `{ok:false, reason, state, checks}` | agent (нужен agent-контекст) |
| `review_verdict` | Record a review verdict for a card: approve accepts, block returns the slice to the author. | после ревью среза; verdict approve\|block, numbers, remarksCount, notes; block пишет review_verdict (reject) и событие review_return; автор — agent из контекста субагента, у lead/user явный agent/reviewer или роль (lead); повтор по тому же срезу идемпотентен (тот же eventId); пишет в store, внешний файл-реестр не нужен | `card`*, `verdict`*, `numbers`, `remarksCount`, `notes`, `agent`, `reviewer` | `{ok:true, eventId, kind:"review_verdict", verdict, returnEventId?}` или отказ `{ok:false, reason, state, checks}` | agent (agent из контекста); lead/user (agent/reviewer или роль) |
| `review_fix` | Correct or remove one review verdict by event id: the store row is changed or deleted, a review_row_changed audit event keeps before/after, other verdicts stay untouched. | ошибочный вердикт ревью (например approve без commitRef, на который guard ругается): id события из `dsh-orchestrator reviews list --card <id> --json`; `commitRef` перезаписывает поле существующим коммитом, `remove` удаляет строку; ровно один из двух; событие обязано принадлежать названной карточке и быть kind=review_verdict; коммит проверяется в git до записи; аудит review_row_changed (before/after) пишется в той же транзакции; повтор идемпотентен (unchanged) | `card`*, `eventId`*, `commitRef`, `remove` | `{ok:true, action:"update"\|"remove"\|"unchanged", reviewEventId, before, after, auditEventId}` или отказ `{ok:false, code, message}` | user/lead (agent — FORBIDDEN) |
| `test_verdict` | Record a test verdict for a card: approve means the tests passed, block returns the slice to the author. | после тестов; verdict approve\|block, numbers, notes; в журнал идёт канон ok\|fail; автор — agent из контекста субагента, у lead/user явный agent/reviewer или роль (lead); повтор по тому же срезу идемпотентен | `card`*, `verdict`*, `numbers`, `notes`, `agent`, `reviewer` | `{ok:true, eventId, kind:"test_verdict", verdict}` или отказ `{ok:false, reason, state, checks}` | agent (agent из контекста); lead/user (agent/reviewer или роль) |

## Спавн, пул и модели

| Инструмент | Что делает (tool definition) | Когда звать и детали | Аргументы | Ответ | Права |
|---|---|---|---|---|---|
| `spawn_request` | Request a flow for a card stage: the spawn service decides assigned (agent, model, slot) or idle with a reason; on assigned it launches the flow itself - allocates worktree+lease, opens the measurement, builds the brief from the card/Soul/insertions/store inject rules and starts the subagent (or returns launch.subagent with ready name/cwd/prompt when the host API is unavailable). Do not assemble the brief, worktree, timer or prompt manually. | нужен поток; сервис решает assigned\|idle с причиной; при assigned сам выделяет worktree+lease (только user/lead), открывает замер, собирает бриф из карточки/Соула/вставок/инжекта и стартует субагента с cwd=worktree (без хост-API — launch.subagent); руками worktree/таймер/промпт не собирать | `card`, `role` | idle: `{decision:"idle", reason, detail, requestedBy, rulesVersion}`; assigned: `{decision:"assigned", cardId, agent, model, worktree?, slot?, launch:{cwd, prompt, subagent, ...}, requestedBy, rulesVersion, subagent?}` | в коде — все; worktree+lease выделяет только user/lead; контракт — lead |
| `pool_show` | Show the model pool: count, maxWorkers, busy and free slots, registration status. | планирование, проверка слотов; модель, count, maxWorkers, supportsImages, статус active/unregistered/unknown, busy/free, availability (cooldown: until, окно, причина, остаток) | — | массив `{model, count, maxWorkers, supportsImages, status, busy, free, availability}` | все |
| `pool_change` | Change one pool model (count or maxWorkers); the lead needs ownerInstruction. | добавление/смена модели пула; `count: 0` выключает модель без удаления записи (0 слотов, спавн её не берёт); меняет ровно одну модель; честный ответ registered:true или reason+snippet; без каталога моделей профиля — CONFIG | `model`*, `count`, `maxWorkers`, `ownerInstruction` | `{changed:true, registered, model, count, maxWorkers, old?, reason?, snippet?, eventId}` | user; lead — с ownerInstruction; agent запрещён |
| `pool_probe` | Probe unavailable pool model(s) with a real minimal LLM request (tiny max_tokens, minimal context, no tools): success clears cooldown and resets the ladder, failure updates the window. Pass model (provider/id) for one model; omit to probe every currently unavailable pool model. Owner or orchestrator only. | вернуть модель в строй после лимита; ручная проба реальным минимальным запросом (max_tokens 8, без tools/контекста); model — одна модель, без него — все недоступные модели пула; успех снимает cooldown | `model` | `{probedAt, count, results[]}` — итог пробы по каждой модели | user/lead (agent — POOL_FORBIDDEN) |
| `model_catalog` | Read-only catalog of the profile models grouped by provider; provider filters the list. | мастер добавления модели, проверка пула; read-only каталог моделей профиля DSH по провайдерам; provider фильтрует | `provider` | `{ok:true, providers:[{provider, models:[...]}]}` | все (read-only) |

## Агенты

| Инструмент | Что делает (tool definition) | Когда звать и детали | Аргументы | Ответ | Права |
|---|---|---|---|---|---|
| `agent_status` | Show the live status of agents (running, idle, stale, dead) with pings and failures; includes live session subagents even when absent from the store registry; filter by agent or card. | проверить «идёт/висит/ждёт/упал/завис»; stalled/stalls, агенты всех сессий проекта из heartbeat agent_live (owner, sessionId, remote); протухший heartbeat → stale | `agent`, `card` | `{at, agents[], pings[], failures[], stalls[]}` | все |
| `agent_ping` | Build a ping message for an agent and deliver it to a live session subagent when available; delivery to store-only agents is up to the host. | агент завис дольше agents.stalePingMin; шаблонное сообщение; живому субагенту своей сессии доставляется, агенту другой сессии — честный remote/deliveryNote без ложной доставки | `agent`* | `{agent, status, minutes, message, delivered, owner?, ownerLabel?, sessionId?, remote?, live?, heartbeatStale?, heartbeatAgeMin?, messageId?, deliveryError?, deliveryNote?}` | в коде — все; контракт — lead/system |
| `agent_stop` | Stop the current work of a live agent session through the DSH subagents interrupt API (ctx.subagents.interrupt, authority user); an accepted interrupt closes the open measurement of the agent, releases the card (waiting, no current agent) and retires the stopped agent, so a repeat spawn starts a new flow. | завис/не отвечает, кнопка «Стоп» панели; останавливает живую сессию через ctx.subagents.interrupt, пишет событие agent_stop, закрывает замеры агента, снимает карточку с running (waiting, без агента) и выводит остановленного агента из пула; чужую сессию DSH не останавливает | `agent`*, `reason` | `{agent, stopped, accepted, sessionId, released?: {cardIds, measurementIds, retired}, reason?, eventId}` | в коде — все; контракт — lead/user |
| `recover_agents` | Recover agents after a DSH crash/restart: find In Progress cards with an open measurement and an inactive agent session, resume the SAME session with a short "continue" message (no new agent or brief), restore lease heartbeat, and fall back to handover in the same worktree when the session is unavailable. Records agent_resume/agent_handover events; dryRun only returns the plan. | после краша/рестарта DSH или вручную: карточки In Progress с открытым замером и inactive-сессией — короткое сообщение в ту же сессию (send_message, без нового агента/брифа), lease и heartbeat продлеваются, событие `agent_resume`; сессия недоступна — fallback `agent_handover` в тот же worktree и `spawn_request`; `dryRun` только план | `dryRun`, `card` | `{checkedAt, dryRun, owner, plans[], results[], counts:{plans, resumed, handedOver, failed}, durationMs?}` | в коде — все; контракт — lead/user |
| `agent_handover` | Hand over a card from its current (stalled) agent to a new agent in the SAME worktree: lease passes to the new agent, open measurements are closed and continued with estimate/complexity preserved, uncommitted files stay, tmp/handover-<card>.md lists files/diff, the old session is interrupted when liveAgents.stop is available. | завис дольше agents.stallMin и не отвечает на пинг; новый агент в том же worktree/ветке, lease переходит, замеры закрываются/продолжаются с оценкой/сложностью, tmp/handover-<card>.md, событие agent_handover, остановка старой сессии при stopSession | `card`*, `agent`, `reason`, `worktree`, `wipCommit`, `stopSession` | `{cardId, fromAgent, toAgent, worktree, lease, measurementId, closedMeasurementIds[], files[], handoverFile, wipCommit?, sessionStopped, sessionStopError?, sessionStopNote?, warnings[], ...}` | в коде — все; контракт — lead/user |

Действия панели вне реестра инструментов (не инструменты из чата): `agentRetire` — вывод
агента другой сессии по имени (heartbeat-only тоже), снятие heartbeat, `agent_ttl` с причиной
и owner (кнопка «Ретайр» на вкладке «Агенты»). Работающего агента не выводит: открытая
работа (замер/карточка) при свежем heartbeat `running` даёт отказ `AGENT_RUNNING` без
изменений — сначала «Стоп» (`agent_stop`) или «Перехват» (`agent_handover`). У ушедшего
агента открытая работа освобождается как у `agent_stop`: замер закрыт, карточка `waiting`
без агента, событие `status_change` (k6020).

## Worktree и lease

Инструменты универсальные: работают с любым git-репозиторием, где установлен бандл. Корень
репозитория берётся из store/workspace, ветка цикла - `pool.branch` из store или аргумент
`baseBranch`, lease - реестр `worktree-leases.json` общего git-каталога; внешних скриптов проекта
инструменты не вызывают. Путь по умолчанию - `<родитель репозитория>/wt-<name>`
(переопределяется `path` или `baseDir`); `worktree_add` по возможности линкует `node_modules`
главного checkout и копирует `.env`. Ответы содержат путь, ветку, lease (`owner`, `card`,
`heartbeat`, `live`) и код ошибки в `{ok:false, code, message}`.

Ошибки: `WORKTREE_FORBIDDEN`, `WORKTREE_BUSY`, `WORKTREE_DIRTY`, `WORKTREE_NOT_FOUND`,
`WORKTREE_PATH_EXISTS`, `WORKTREE_MAIN`, `WORKTREE_GIT_FAILED`, `WORKTREE_MERGE_CONFLICT`,
`WORKTREE_BASE_NOT_FOUND`, `CONFIG` (не git-репозиторий), `INVALID_ARGUMENT`.

| Инструмент | Что делает (tool definition) | Когда звать и детали | Аргументы | Ответ | Права |
|---|---|---|---|---|---|
| `worktree_list` | List git worktrees with path, branch and lease; an agent sees only its own worktree. | проверить деревья и занятость перед запуском/сносом; фильтр agent; агент видит только своё дерево | `agent` | `{ok:true, count, worktrees:[{path, name, branch, head, main, lease:{owner, card, live}, ...}], orphanLeases?}` | все; agent — только свой worktree |
| `worktree_add` | Create or reuse a git worktree (path, branch, node_modules/.env) and acquire its lease; refuses a live lease of another owner. | под каждый запуск — свежий worktree и lease; git worktree add (новая ветка или переиспользование), node_modules/.env, lease; повтор того же владельца идемпотентен и продлевает lease; живой чужой lease — WORKTREE_BUSY | `agent`, `name`, `card`, `branch`, `path`, `baseDir`, `baseBranch`, `linkNodeModules`, `copyEnv` | `{ok:true, created, existing, path, name, branch, agent, card, lease, linkedNodeModules, copiedEnv, warnings, isolationLine}` | user/lead — любой; agent — только свой (owner/name = себя) |
| `worktree_sync` | Fetch and merge the cycle branch into a worktree; refuses tracked dirt and parks untracked files (or keeps them with keepUntracked). | первый шаг кодера в дереве; fetch origin + merge origin/<pool.branch> (или baseBranch); берёт path или agent/name; tracked-грязь — WORKTREE_DIRTY, untracked паркуются в tmp/parked/ (или остаются с keepUntracked) | `path`, `agent`, `name`, `baseBranch`, `keepUntracked`, `fetch` | `{ok:true, path, branch, upstream, before, after, merged, parked[], keptUntracked, warnings[]}` | user/lead — любой; agent — только свой |
| `worktree_remove` | Remove a clean worktree and release its lease; refuses dirty trees and a live lease of another owner, deletes the branch when git allows. | после мержа среза/закрытия карточки; снимает дерево и lease, удаляет ветку через git branch -d когда git разрешает; грязное дерево — WORKTREE_DIRTY, живой чужой lease — WORKTREE_BUSY, главный checkout — WORKTREE_MAIN | `path`, `agent`, `name`, `deleteBranch` | `{ok:true, removed:true, path, branch, branchDeleted, leaseReleased, lease}` | user/lead — любой (owner или явный agent); agent — только свой |

## Git-цикл среза

Инструменты универсальные: работают с любым git-репозиторием, где установлен бандл.
Корень репозитория - из workspace или аргумента `path`, ветка цикла - `pool.branch` из
store (или `target`/`branch`), файлы среза - `files`, «файлы:» карточки или бриф.
Внешних скриптов проекта инструменты не вызывают; тесты - на синтетическом temp-репо.

Ошибки: `GIT_FORBIDDEN` (права или чужой репозиторий), `GIT_SCOPE` (файл вне среза),
`GIT_MESSAGE` (заголовок не по Conventional Commits или scope не карточка), `GIT_DIRTY`,
`GIT_NOTHING_TO_COMMIT`, `GIT_COMMIT_FAILED`, `GIT_MERGE_CONFLICT`, `GIT_PUSH_FAILED`,
`GIT_BRANCH` (мерж не в текущую ветку), `GIT_NOT_FOUND`, `CONFIRM_REQUIRED`, `CONFIG`
(не git-репозиторий), `INVALID_ARGUMENT`.

| Инструмент | Что делает (tool definition) | Когда звать и детали | Аргументы | Ответ | Права |
|---|---|---|---|---|---|
| `git_status` | Show the git state of a repository: branch, HEAD, upstream, ahead/behind and working-tree changes. | перед работой и после мержа; path по умолчанию — cwd сессии | `path` | `{ok:true, path, branch, detached, head, upstream, ahead, behind, clean, changes:[{code, path}]}` | все (read-only) |
| `git_diff` | Show changed files, stat and optional patch for a range (base...branch), base, staged or the working tree. | ревью среза, «что изменилось», сводка для отчёта; range, base...branch, base, staged или рабочее дерево; patch:true включает патч, maxLines режет | `path`, `range`, `base`, `branch`, `staged`, `patch`, `maxLines` | `{ok:true, path, range, files:[{status, path}], stat, shortstat, patch?, patchLines?, truncated?}` | все (read-only) |
| `slice_commit` | Commit only the slice files (files/card «файлы:»/brief) with a Conventional Commits header; git hooks are not bypassed. | сдача среза в своём worktree; скоуп = files + «файлы:» карточки + список брифа; заголовок Conventional Commits, при карточке scope = её id; хуки не обходятся; с карточкой пишет ready_for_accept (commitRef, numbers, artifacts) | `message`*, `files`, `card`, `brief`, `numbers`, `artifacts`, `summary`, `path` | `{ok:true, sha, branch, card, files[], message, shortstat, eventError?}` | user/lead; agent — только свой worktree/lease/карточка (GIT_FORBIDDEN) |
| `slice_merge` | Merge a slice branch into the cycle branch (pool.branch): refuses a dirty tree or a conflict and records integrate events. | после ревью, в главном checkout; мерж ветки среза в pool.branch (--no-ff), отказ при грязном дереве/конфликте с откатом, события integrate_attempt/integrate_ok/integrate_refusal | `branch`*, `target`, `card`, `message`, `path`, `noFf` | `{ok:true, merged, upToDate, branch, target, commitRef, files, durationSec?, message, attemptEventError?, eventError?}` | user/lead (agent — GIT_FORBIDDEN) |
| `finalize_slice` | Finalize a slice in one call: commit the coder worktree (no coder pre-commit hooks), run the slice tests, merge into the cycle branch, write slice events and leave the card in Review; idempotent, refuses with a reason on an empty diff, out-of-scope files, red tests or a merge conflict. | после отчёта кодера: коммит worktree (файлы среза; хук кодера не запускается, заголовок и скоуп проверяет сам бандл), тесты среза ДО мержа, мерж в `pool.branch`, ready_for_accept/test_run/stage, пауза замера; повтор идемпотентен. Отказы: `EMPTY`, `FILES`, `LITE` (lite-срез сверх `liteWork.maxFiles/maxLines`), `TESTS`, `CONFLICT`, `CI`, `DIRTY`, `TESTS_AFTER_MERGE` (безопасный мерж откачен). Карточку в Review двигает слой инструмента; Done — штатным закрытием итерации | `card`*, `agent`, `worktree`, `files`, `tests`, `message`, `merge`, `skipTests`, `dryRun`, `verifyCommit`, `testTimeoutMin` | `{ok:true, card, agent, worktree, branch, target, commit, tests, merge, postMergeTests, cardOutcome, durationSec, stepsSaved?, report?, cardMove?}` | user/lead (agent — FORBIDDEN) |
| `git_push` | Push the cycle branch to a remote with a normal git push (pre-push hooks and CI gates run; no --no-verify). | после мержа, при зелёном CI; обычный git push ветки pool.branch (или branch) в remote; confirm:true обязателен, pre-push/CI-гейт не обходится; dryRun ничего не отправляет и не пишет событие | `confirm`, `branch`, `remote`, `path`, `card`, `dryRun` | `{ok:true, branch, remote, sha, remoteSha, aheadCommits, pushed, upToDate, dryRun, output, eventError?}` | user/lead (agent — GIT_FORBIDDEN) |

## Настройки

| Инструмент | Что делает (tool definition) | Когда звать и детали | Аргументы | Ответ | Права |
|---|---|---|---|---|---|
| `setting_show` | Show one setting by key, or every setting as a tree; secrets are only marked set or not set. | прочитать настройку перед действием; один ключ или дерево всех; секреты — только {key, secret:true, set} | `key` | один ключ: `{key, value}` или `{key, secret:true, set}`; без ключа — дерево значений | все |
| `setting_change` | Change one setting; the lead needs ownerInstruction, an agent is refused or downgraded to a proposal. | по явной команде владельца; валидация реестра ключей, свитч прав, событие settings_change; lead при automation.leadCanChangeSettings=false получает предложение; agent при automation.agentCannotChangeSettings=true — SETTINGS_FORBIDDEN; при gates.forbidBypass=true pool.models меняется только pool_change, а выключить саму ручку может только владелец — иначе BYPASS_FORBIDDEN со штатным путём в сообщении | `key`*, `value`*, `ownerInstruction` | `{ok:true, changed:true, key, old, new, ownerInstruction, eventId}` или `{ok:true, changed:false, proposed:true, ...}` для предложения | user; lead — с ownerInstruction; agent — отказ |
| `setting_propose` | Propose a setting value without changing it; any actor may, the owner decides. | воркер видит проблему настройки; значение не меняет, пишет setting_proposed с причиной | `key`*, `value`*, `reason` | `{ok:true, proposed:true, key, value}` | все |

## Конфигурация процесса

Настройки процесса (pool, workers, gates, liteWork, agents, ownerApprovals — `PROCESS_SETTING_KEYS`)
живут в store; файл — только формат импорта/экспорта, рантайм его не читает. Инструменты
универсальны: корень проекта берут из workspace, путь файла — из аргумента, имён и путей
конкретного проекта не знают. Импорт по умолчанию dry-run, запись только с `confirm: true`;
повтор идемпотентен (пишутся лишь изменившиеся ключи одной транзакцией, на каждый —
событие `settings_change` с `source: config_import`). Права: владелец всегда; оркестратор —
по свитчу `automation.leadCanChangeSettings`; агент потока и system — отказ `CONFIG_FORBIDDEN`.
Ошибки: `CONFIG_FORBIDDEN`, `INVALID_CONFIG` (нет файла, битый JSON, схема, реестр §O.6),
`EXPORT_FAILED`, `INVALID_ARGUMENT`.

| Инструмент | Что делает (tool definition) | Когда звать и детали | Аргументы | Ответ | Права |
|---|---|---|---|---|---|
| `config_show` | Show the effective process config with per-key sources (store or package defaults) and schema problems. | посмотреть действующие настройки процесса без shell/CLI; действующий конфиг = дефолты пакета под объявленным в store, плоские ключи с источником store/defaults, источники секций и проблемы схемы; read-only | — | `{ok:true, file, config, declared, keys:[{key, value, source}], sources:{pool, workers, gates, liteWork, agents, ownerApprovals}, problems[]}` | user; lead — при automation.leadCanChangeSettings != false; agent/system — CONFIG_FORBIDDEN |
| `config_import` | Import process config from a JSON file into the store; dry-run by default, writes only with confirm. | перенос файла настроек процесса в store вместо CLI; dry-run по умолчанию (confirmRequired:true, store не меняется), confirm:true пишет изменившиеся ключи и событие settings_change на ключ; невалидный файл отклоняется до записи; повтор идемпотентен | `from`*, `confirm` | `{ok:true, file, from, dryRun, confirmRequired, keys, applied:[{key, old, new}], unchanged[], changed, eventIds[]}` | user; lead — при automation.leadCanChangeSettings != false; agent/system — CONFIG_FORBIDDEN |
| `config_export` | Export process settings from the store as a process config JSON; returns it or writes it to a file. | снять настройки процесса из store в файл JSON-конфига процесса или получить объектом; без to или с dryRun:true файл не пишется; пути журналов и чужие ключи store не выгружаются | `to`, `dryRun` | `{ok:true, file, target, dryRun, config, keys}` | user; lead — при automation.leadCanChangeSettings != false; agent/system — CONFIG_FORBIDDEN |

## Метрики, эксперименты и улучшения

| Инструмент | Что делает (tool definition) | Когда звать и детали | Аргументы | Ответ | Права |
|---|---|---|---|---|---|
| `metric_show` | Show metric aggregates over a time window: cards by column and status, events by kind, measurements count and total minutes. | планирование, ретро, отчёт; окно from/to, выбор metrics; агрегат signals — авто-наблюдения сигналов и открытые кандидаты улучшения | `from`, `to`, `metrics` | `{ok:true, window:{from, to}, metrics:{cards?, events?, measurements?, signals?}}` | все (read-only) |
| `experiment_list` | List experiments, optionally filtered by status. | посмотреть идущие/принятые эксперименты; фильтр status | `status` | массив экспериментов `[{id, leverId, status, decisionRule, result?, startedAt, stoppedAt?}]` | все |
| `experiment_start` | Start an experiment: a running record and an experiment_started event in one transaction. | есть боль и рычаг; A/B с пре-регистрацией правила решения, запись running и событие experiment_started одной транзакцией | `name`*, `arm`, `rulesVersion` | `{ok:true, experiment, eventId}` | user/lead (agent — INVALID_ARGUMENT) |
| `experiment_stop` | Stop a running experiment with a reason; a second stop is refused. | вручную владельцем или петлёй; только running, повторный стоп — отказ, событие experiment_stopped | `id`*, `reason`* | `{ok:true, experiment, eventId}` | user/lead (agent — INVALID_ARGUMENT) |
| `improvement_list` | List improvement candidates with path, status, effect and archive; filters by status and path. | что в работе, что подтверждено, что в архиве; фильтры status, path, limit; числа по статусам | `status`, `path`, `limit` | `{ok:true, candidates[], counts}` | все |
| `improvement_choose` | Choose exactly one path for a candidate (inject \| card \| practice) and pre-register its metric and effect window; the §15.6 inject budget is enforced. | у кандидата есть решение, артефакт пути готов; выбрать ровно один путь (inject/card/practice), пре-регистрировать метрику и окно; лимит инжекта §15.6 проверяется до записи | `id`*, `path`*, `ref`*, `metric`, `windowFrom`, `windowTo` | `{ok:true, candidate, eventId?}` — кандидат с путём, метрикой и окном | user/lead (agent — INVALID_ARGUMENT) |
| `improvement_close` | Close an improvement: evaluate its effect (confirmed stays, no effect/expired is archived with an epitaph) or archive it with an explicit epitaph. | окно эффекта истекло или решение снять; без эпитафии оценивает эффект (подтверждён — остаётся, нет эффекта/просрочено — архив), с эпитафией — архив с причиной | `id`*, `epitaph` | `{ok:true, candidate, decision, stats?, changed, eventId?}`; у архивного — decision={effect.decision} или "archived" | user/lead (agent — INVALID_ARGUMENT) |

Жизненный цикл улучшения: сигнал (`metric_show` → `signals`) → кандидат (`openImprovements` в тике) →
один путь → окно эффекта → подтверждение или авто-архив (`sweep_improvements` в тике). Guard
«улучшения» краснеет на подтверждённом без пути, кандидате без пути/эффекта/даты, мёртвом вне
архива и переполненном бюджете инжекта.

## Соул ролей

| Инструмент | Что делает (tool definition) | Когда звать и детали | Аргументы | Ответ | Права |
|---|---|---|---|---|---|
| `soul_show` | Show the role Soul text, the orchestrator insertions and the version history. | старт сессии и команда «обнови Соул»; роль coder/reviewer/tester/orchestrator; версии — без текста снапшотов | `role`* | `{role, soul, insertions[], versions:[{version, changedBy, changedAt}]}` | все (read-only) |
| `soul_insert` | Insert an orchestrator note into a role Soul; the orchestrator role needs ownerInstruction. | принятое правило/решение для потоков; в роли воркеров — свободно, в роль orchestrator — только с ownerInstruction; текст Соула владельца не меняет | `role`*, `text`*, `ownerInstruction` | `{ok:true, role, insertion, insertions[], eventId}` | user; lead — воркеры свободно, orchestrator — с ownerInstruction; agent/system — отказ при automation.agentCannotChangeSettings |
| `soul_remove` | Remove one orchestrator insertion from a role Soul by index; the orchestrator role needs ownerInstruction. | удалить вставку по индексу (0-based); права как у вставки — роли воркеров свободно, orchestrator по ownerInstruction | `role`*, `index`*, `ownerInstruction` | `{ok:true, role, removed, insertions[], eventId}` | user; lead — воркеры свободно, orchestrator — с ownerInstruction; agent/system — отказ при automation.agentCannotChangeSettings |
| `soul_set` | Set the role Soul text; only the owner (actor user) may, and every write is a new version. | владелец правит текст Соула в UI; каждая запись — новая версия в soul_versions | `role`*, `text`* | `{ok:true, role, soul, version, eventId}` | user only (§17.2) |
| `soul_restore` | Restore a role Soul from a version; only the owner (actor user) may, and the restore is a new version. | откат неудачной правки; откат пишется новой версией, старые снапшоты не теряются | `role`*, `version`* | `{ok:true, role, soul, restoredFrom, version, eventId}` | user only |

## Проверки, CI и git-хуки

| Инструмент | Что делает (tool definition) | Когда звать и детали | Аргументы | Ответ | Права |
|---|---|---|---|---|---|
| `guard_check` | Run the process guard from the package and return its verdict; section narrows problems to one group (board, journals, hypotheses, agents, delivery, hygiene, process). | перед коммитом/сдачей, диагностика красного guard; strict/ci как у CLI, section фильтрует проблемы; при нарушениях пишет guard_hit; read-only | `strict`, `ci`, `section` | `{ok, problems:[{section?, text, ...}], passedChecks}` | все (read-only) |
| `check_run` | Show saved release checks and stage events for a card, release or stage. | диагностика сохранённых проверок этапа/релиза; нужен хотя бы один фильтр card/release/stage; пустой набор — INVALID_ARGUMENT | `card`, `release`, `stage` | `{ok:true, scope:{card, release, stage}, results[], passed, failed}` | все (read-only) |
| `ci_status` | Read the CI status of a branch or pull request through the git provider. | перед пушем, при красном CI; ровно один из branch/pr; от адаптера GitProvider, unknown — честное «не проверен»; зелёный/красный пишет ci_green/ci_red и снимок ci_status | `branch`, `pr` | `{ok:true, ...статус провайдера (status, sha, red, jobs, runUrl), panel, target:{branch}\|{pr}}` | все |
| `hook_install` | Install the orchestrator git hooks (pre-commit, commit-msg, pre-push) into the common git dir; existing hooks are backed up byte-for-byte first. | ставит управляемые pre-commit, commit-msg, pre-push в общий git-каталог всех worktree; чужой хук один раз бэкапится байт-в-байт; изменённый после установки чужой хук — HOOK_CONFLICT | — | `{ok:true, gitDir, hooksDir, hooks:[{name, backup\|null}]}` | в коде — все; контракт — user/lead |
| `hook_uninstall` | Remove the orchestrator git hooks and restore the backed-up originals byte-for-byte; foreign hooks without a backup are left untouched. | снимает управляемые хуки и возвращает бэкапы байт-в-байт; чужой хук без бэкапа не трогает | — | `{ok:true, gitDir, hooksDir, hooks:[{name, action, reason?}]}` (action: restored\|removed\|skipped\|untouched) | в коде — все; контракт — user/lead |

## Релизы

| Инструмент | Что делает (tool definition) | Когда звать и детали | Аргументы | Ответ | Права |
|---|---|---|---|---|---|
| `release_create` | Create a release; id and branches default to the release.* settings. | начало релиза; id и ветки по умолчанию из настроек release.*; событие release_created | `name`, `id`, `sourceBranch`, `releaseBranch`, `targetBranch` | созданный релиз `{id, name, sourceBranch, releaseBranch, targetBranch, status, ...}` | user/lead (agent — RELEASE_FORBIDDEN) |
| `release_scope` | Add cards to a release; a card of another release refuses the whole set. | набор партии; карточка другого релиза — отказ всего набора; событие release_add | `release`*, `cards`* | `{release, added:[краткие карточки], skipped:[id]}` | user/lead |
| `release_show` | Show a release with its cards, checks and scope state. | проверка перед действием; релиз, карточки, проверки, состояние скоупа, активность | `release`* | `{...release, cards[], checks[], scopeLocked, scopeReason, active}` | user/lead |
| `release_checks` | Run the release checks on the host; the scope must be locked first. | после scope lock; прогон проверок хостом, результаты в release_check_runs и события gate_run/gate_failed; скоуп закрепляется | `release`* | `{ok, release, checks[], passed, failed, failedRequired[]}` | user/lead |
| `release_push` | Push the release branch, read its CI, open the PR and merge it when release.autoMergePr is on; confirm is required. | checks зелёные — push/PR; ПР есть — merge при release.autoMergePr; confirm:true обязателен; второй активный релиз блокирует релиз; ошибки CI — CI_RED/CI_NOT_GREEN/PR_CI_RED/PR_CI_NOT_GREEN, события ci_green/ci_red/pr_merged | `release`*, `confirm` | `{ok, pushed, prUrl?, merged, release, message?}` или отказ `{ok:false, code, ci?, release, message}` | user; lead — при release.pushBy = orchestrator\|auto; agent — RELEASE_FORBIDDEN |
| `release_block` | Block new merges into a release with a reason; reversible with release_unblock. | стабилизация; запрет новых мержей в релиз; событие release_block | `release`*, `reason` | обновлённый релиз (с blocked, blockReason) | user/lead |
| `release_unblock` | Unblock merges into a release; the lifted block reason is recorded in the release_unblock event. | снятие блокировки; событие release_unblock хранит прежнюю причину (или null); флаг blocked снимается | `release`* | обновлённый релиз (blocked false, blockReason null) | user/lead |
| `release_cancel` | Cancel a release; confirm is required. Cancellation is terminal and clears the block flag, recording the lifted reason. | разбор причины отмены; только не done/cancelled, confirm:true; отмена терминальна: blocked снимается, прежняя причина уходит в release_cancelled.reason; ветку/worktree снимает только владелец | `release`*, `confirm` | отменённый релиз (status "cancelled", blocked false) | user/lead; подтверждение confirm |

## Обслуживание и журнал

| Инструмент | Что делает (tool definition) | Когда звать и детали | Аргументы | Ответ | Права |
|---|---|---|---|---|---|
| `tick_report` | Render the orchestrator tick report: work in progress, last iteration, calibration, hypotheses, next card and pool. | диагностика, простой, отчёт; разделы тика: работа в процессе, последняя итерация, калибровка, гипотезы, следующая карточка, пул | `now` | отчёт по разделам тика (объект разделов) | все (read-only) |
| `log_tail` | Page the event journal: forward from a cursor, the latest page, or older than an id; filter by kind, card or actor. | журнал панели, realtime-poll; режимы since (вперёд), latest (последняя страница), before (старее id); фильтры kind, card, actor, limit | `kind`, `card`, `actor`, `since`, `before`, `latest`, `limit` | `{ok:true, events[], cursor, oldest, hasMore}` | все (read-only) |
| `journal_rotate` | Rotate one process journal into the archive: plan by default, apply writes (orchestrator/owner only). | ротация журнала процесса в архив; по умолчанию план, apply:true пишет и укорачивает (только user/lead); file, keep | `file`, `keep`, `apply` | `{ok:true, ...}` — план или итог ротации (файл, архив, перенесено, оставлено) | план — все; apply:true — user/lead |
| `iteration_close` | Record an iteration metric and retro, run the closing guard and roll the records back when it is red for anything but iteration debt. | закрытие итерации; метрика + мини-ретро + наблюдение по гипотезе, затем финальный guard; при красном guard не только по долгу итерации записи откатываются; пишет iteration_closed | `card`*, `retro`*, `iteration`, `files`*, `lines`, `flakes`, `tree`, `outcome`, `note`, `model`, `kind` | `{ok, status, card, iteration, committed, removed, excerpt, problems[], ...}` | user/lead (agent — FORBIDDEN) |
| `journal_fix` | Fix or remove one journal row by id: the store row changes, a journal_row_changed event is written and the markdown journals are re-rendered from the store. | ошибочная строка метрики/ретро; id из `journals list --json`; строка меняется в store, событие аудита в той же транзакции, журналы метрик и ретро перерендериваются из store — файл руками не править | `journal`, `id`*, `remove`, `set` | `{ok:true, journal, action, id, before, after, eventId, rendered[]}` | user/lead (agent — FORBIDDEN) |
| `backup_create` | Create a consistent backup of the orchestrator store in .dsh/backups. | перед миграцией/риском; консистентный снимок БД (VACUUM INTO, учитывает WAL) в .dsh/backups/<timestamp>.db, окно хранения самых свежих копий | — | `{ok:true, path, sizeBytes}` | в коде — все; контракт — user |
| `backup_restore` | Copy a backup to a target path; owner only, confirm required, the live store file cannot be replaced. | авария; только владелец и confirm:true; пока store открыт, подменять его файл нельзя — копия кладётся в target; -wal/-shm цели перезаписи удаляются | `file`*, `confirm`, `target` | `{ok:true, restored:true, source, target, sizeBytes}` | user only |
| `prune_run` | Prune old events and measurements by the retention settings; confirm is required. | хранилище у лимита; удаляет события старше storage.retentionDays (0 — без ограничения), confirm:true обязателен; история карточек и события из receipts остаются | `confirm` | `{ok:true, days, ...счётчики pruneEvents, report}` или `{ok:true, days, skipped:true, report}` | в коде — все (нужен confirm); контракт — user |
| `notification_list` | List orchestrator notifications, newest first, with the unread count; unackedOnly hides acknowledged ones. | центр уведомлений, бейдж; новые первыми; unackedOnly — только непрочитанные | `unackedOnly` | `{notifications[], unackedCount}` | все |
| `notification_ack` | Mark a notification as read; repeating it is idempotent and keeps the first ack time. | центр уведомлений; идемпотентно, повтор сохраняет первый ackedAt; неизвестный id — NOTIFICATION_NOT_FOUND | `id`* | `{id, ackedAt, ackedBy, unackedCount}` | user/lead (agent — FORBIDDEN) |
| `notification_ack_all` | Mark every unread notification as read; repeating it is idempotent (empty acked, counter 0). | центр уведомлений, «прочитать все»; отмечает все непрочитанные, повтор идемпотентен (пустой acked, счётчик 0) | — | `{acked:[id], unackedCount}` | user/lead (agent — FORBIDDEN) |

## Общие правила инструментов

1. **Ответ - для отчёта:** поля, числа, ссылка и человекочитаемая строка; пустой ответ
   запрещён. Ошибка - `{ok:false, code, message, hint?}` с подсказкой («k9999 не найдена.
   Похожие: k9998, k9996 - попробуй card_find({query:'k999'})»).
2. **Идемпотентность:** мутации принимают `idemKey` (или вычисляют ключ из аргументов) и
   пишут receipt в той же транзакции; повтор не плодит второе событие.
3. **Опасное - только с `confirm:true`:** push, merge, restore, prune, отмена релиза,
   ручной перенос в Done мимо условий релиза.
4. **Никаких `exec`/`sql`/`edit_file` инструментов:** произвольный код и файлы - не язык
   режима; shell остаётся для кода проекта, тестов и git вне доски.
5. **Агент - только своё:** ролевые инструменты по своей карточке; карточку не двигает,
   настройки не меняет (только `setting_propose`).
6. **Паритет «чат = UI»:** любое действие панели - тот же инструмент из чата (и наоборот),
   в журнале неотличимо, кроме актора. Настройки из чата: `setting_change{key,value,
   ownerInstruction}`; без инструкции - `NEEDS_OWNER_INSTRUCTION`.
7. **Механика без модели:** тик и reconcile, переходы auto-этапов по checks, решение spawn по
   данным, интеграция срезов, релизные проверки, CI-наблюдение, TTL/пересоздание, prune,
   метрики, уведомления - это сервисы, а не инструменты; модель их не вызывает, а читает
   результат (`tick_report`, `agent_status`, `ci_status`).

## Паритет «чат = UI» - примеры

| Команда владельца в чате | Вызов (с `ownerInstruction`) |
|---|---|
| «включи авто-пуш» | `setting_change(release.autoPush=true)` |
| «TTL кодеров 45» | `setting_change(agents.maxSessionMinutes=45)` |
| «режим Релиз» | `setting_change(board.mode=release)` |

## Флоу карточки

Флоу ведёт карточку по этапам пресета; штатные входы — `flow_event` (событие перехода) и
`card_move` (ручной перенос, k5907). Пресеты (режимы) — `lite`/`quick`/`standard`/`full`
(`dsh-orchestrator/lib/flow-engine/presets.mjs`), пресет карточки выбирается её типом из
`flow.types[]` (текст названия не участвует, k6000); неизвестный тип — `standard`, незаданный
или пустой `flow.types` — дефолты пакета (раздел ниже), `full` при `testing:false` деградирует до
`standard`, `flow.manualMode` переводит этапы coding/review/testing/pre_release на attention
`owner` (`dsh-orchestrator/lib/flow-runner.mjs`).

| Пресет | Этапы (колонки) |
|---|---|
| `lite` | todo → coding (In Progress) → done |
| `quick` | todo → coding → done |
| `standard` | todo → coding → review → done |
| `full` | todo → coding → review → testing → done |

`quick` и `lite` имеют одну цепочку этапов намеренно: `quick` — режим мелкого бага
(RED→GREEN) без ревью, `lite` — мелочь/косметика; различает их тип карточки и имя пресета
в событиях.

- Переход идёт по фактам: `start`/`submit`/`accept`/`complete`/`approve`/`pass` вперёд, `return`
  назад, `default` — переход без имени события; неизвестное событие этап не двигает
  (`dsh-orchestrator/lib/flow-engine/engine.mjs`). Базовые этапы без `checks`: `ready_for_accept`,
  план и апрув не обязательны (k5907); каталог проверок (`report-numbers`, `review-approve`,
  `tests-pass`, …) остаётся для кастомных флоу.
- Переход пишет `flow_transition` и пару `column_leave`/`column_enter`, если колонка меняется;
  финальный этап — status `done`, событие `done`, закрытие замера и снос worktree/lease.
- `block` - не переход: `flow_event({event:'block', reason?})` ставит status `blocked` и
  `blockedReason` (`reason` или `block`), пишет `status_change`; этап и колонка не меняются,
  следующий успешный переход снимает пометку. `card_status {status:'blocked'}` - тот же
  боковой статус вручную.
- `spawn_request` при назначении кодера из Todo переводит карточку в In Progress и пишет
  `flow_transition` с event `manual_move` и reason `spawn`: реплей видит базу «этап колонки».
- Повтор события идемпотентен: receipt по последнему переходу не пишет второй переход (O.7).
- Закрытие карточки (Done) — только штатные пути: `flow_event` на финальном этапе и `card_move`
  в Done с `confirm`. Оба пишут событие `done` один раз, закрывают замер и снимают worktree/lease.
  `card_status {status: done}` и `card_change {patch: {status: done}}` отклоняются с `DONE_VIA_FLOW`
  до любых записей (ни колонка, ни статус, ни события, ни замер не меняются) — обхода нет.
  Ручной перенос `card_move` сбрасывает базу реплея на этап целевой колонки.

## Типы карточек и дефолты флоу

Тип карточки выбирает пресет. Если `flow.types`/`flow.presets` в store не заданы (или пусты),
действуют дефолты пакета (`dsh-orchestrator/lib/flow-engine/flow-defaults.mjs`); записанный список
владельца заменяет дефолт целиком, а не смешивается с ним.

| Тип | Пресет | Testing | Для чего |
|---|---|---|---|
| feat | full | да | функциональность и крупные правки: полный цикл с этапом testing |
| bug | quick | нет | мелкий баг: короткий путь без ревью, RED→GREEN |
| process | standard | нет | процессные правки (скрипты, правила, журналы) |
| tech | standard | нет | технические работы |
| test | standard | нет | тесты и тестовая инфраструктура |
| docs | lite | нет | документация |
| ci | lite | нет | починка CI |
| chore | lite | нет | мелочь без ревью |

- При первом открытии store плагин дописывает недостающие дефолты в настройки
  (`seedFlowSettings`): повтор идемпотентен, значения владельца не перетираются, событий журнала
  миграция не пишет.
- `flow.presets[]` — зеркало пресетов для панели и валидации настроек: рантайм берёт этапы из кода
  (`flow-engine/presets.mjs`), реестр в store нужен для просмотра и правки в настройках.

## Тестовые швы

- `DSH_PROCESS_SCRIPTS` — каталог заглушек исполняемых модулей процесса для тестов диспетчера
  (`dsh-orchestrator/lib/services/dispatch.mjs`): если переменная выставлена, `agent-timer` и
  `spawn-guard` берутся из `<каталог>/<модуль>.mjs` вместо модулей бандла, а отсутствующий файл
  означает «шага в дереве нет» и шаг пропускается. Выставляют её только тесты
  (`dsh-orchestrator/test/process/dispatch.test.mjs`); в проде переменная не задаётся и
  поведения не меняет.

