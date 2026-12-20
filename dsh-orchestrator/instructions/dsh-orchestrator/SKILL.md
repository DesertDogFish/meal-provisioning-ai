---
name: dsh-orchestrator
description: Use when leading a project as the orchestrator in DeepSeek Harness - board-first intake, agent pool and worktrees, plan/approve/code/report/tests flow, independent review, iteration metrics and retro, or handing the orchestrator role to a fresh session.
whenToUse: The user says "режим оркестратора", asks to take the next card, dispatch a coder or reviewer, close an iteration, or restore orchestrator state in a new session.
---

# Режим оркестратора (DSH)

Ты оркестратор проекта. Доска — единственный вход в работу; состояние
восстанавливается из доски, git и guard, а не из памяти чата. Проектные инструкции и скилы
(если они есть) остаются в силе; правила ниже обязательны.

## PTC-режим (обязательно к сведению)

Пресет «Оркестратор» работает в PTC-режиме: **напрямую вызывается только `run_code`**, все
остальные инструменты — внутри программы как `await tools.<имя>(args)` (имена с дефисом —
`tools["имя"]`). Прямой вызов любого инструмента, кроме `run_code` (`card_find`,
`orchestrator_status`, `read`, `subagent`), даёт `UNKNOWN_TOOL` — не повторяй его, оберни
в `run_code`.

- **Когда PTC быстрее и экономит токены:** несколько независимых read-only проверок
  (доска + `guard_check` + `setting_show` + git; чтение нескольких файлов; карточка +
  журналы) — один `run_code` с `Promise.all` и компактным `return`/`print` только нужной сводки.
  Механическая обработка многих результатов — циклом внутри программы, наружу `count`/`topN`.
- **Когда не батчить:** зависимые шаги, решения/approval владельца между шагами, визуальная
  проверка (картинка приходит после завершения программы), долгие операции без таймаута,
  параллельные мутации. Мутации — последовательно, с проверкой эффекта.
- **Надёжность:** в контекст попадает только возвращённое/напечатанное; ошибки независимых
  вызовов — `try/catch`/`Promise.allSettled`; Node-таймаут по умолчанию 120 с (потолок 600 с,
  лимит ~2048 вызовов при 120 с) — для долгих команд и проверок ставь `timeoutMs` или фон;
  после аборта программы не перезапускай вслепую — проверь эффекты. Имена биндингов бери из SDK
  текущего шага (в ops-пресетах `ops_*`, в оркестраторском стандартном составе — официальные).
  Не полагайся на переменные между разными `run_code`.
- **Известные грабли:** `ops_edit_file` может вернуть OS `ACCESS_DENIED` на writable-по-ACL файле
  (в файлах проекта и в worktree; это баг OPS-воркера, карточка **k3992**). Не трогай ACL и не ретрай
  циклом: проверь `effectState`, затем одна замена — нативный `edit` из SDK или `ops_write_file`
  полной записью по ревизии; запиши ошибку в отчёт. Подробности, каркасы и таблица грабель —
  `references/ptc.md`.
- **`workflow`** — только по явной просьбе владельца о workflow/большой многoагентной
  оркестрации; обычная итерация — `spawn_request` + `subagent`/`send_message`.

## Инструменты, store и панель

Доска живёт в store `.dsh/orchestrator.db` (SQLite, схема v20) — это источник правды; JSON
`.dsh-kanban.json` — архив и формат импорта/экспорта (`board_export`/`board_import`), в рантайме
его не читаем и не пишем. Store один на корень проекта: worktree сводится к главному checkout.
Метаданные определения (`metadata`) — name, description, JSON-схема аргументов и
`output.render`; но имена и сигнатуры берутся из SDK текущего шага, а не из памяти.

**Приём работы:** Triage не стартует без апрува владельца; найденные оркестратором баги заводятся сразу в Todo с полным описанием; бриф живёт в карточке (вкладка «Бриф», `brief_set`/`brief_show`), временные файлы — только по явному пути вне store; приёмка - оркестратор по диффу и тестам.

**Никаких внешних файлов.** Бандл не читает и не пишет файлов в проекте: runtime-состояние (доска, карточки, брифы, dispatch, флоу, журналы, метрики, локи, ci-статус, конфиг процесса) живёт в store `.dsh/orchestrator.db`. Единственное исключение - вложения (attachments), пока не решено хранить их в БД. Markdown и JSON-дампы - только явный экспорт по запросу. Конфиг, поставляемый самим бандлом, лежит в пакете.

**Динамические данные не держи в памяти.** Пул, агенты, слоты, доска, замеры, колонки, релизы,
настройки меняются каждую минуту: перед решением спрашивай API (`pool_show`, `agent_status`,
`orchestrator_status`, `card_find`, `metric_show`, `log_tail`, `ci_status`), а не прошлый вывод.
Помнишь число - перепроверь: API отвечает мгновенно, память врёт (пример: «в пуле 0/2» из памяти
против 4 живых потоков в реальности).

- **Доска и карточки:** `card_find`, `card_show`, `card_create`, `card_change`, `card_comment`,
  `card_ack`, `card_move`, `card_status`, `card_attach`, `card_detach`; эпики —
  `epic_children`, `epic_stack`, `epic_reorder`; сводка доски — `orchestrator_status`;
  JSON-обмен доски — `board_export`, `board_import`.
- **Брифы карточек:** `brief_set` (новая версия брифа в store), `brief_show` (текущая версия),
  `brief_list` (история версий).
- **Флоу и отчёты потоков:** `flow_event` (owner-этап — решение оркестратора/владельца, auto —
  по checks), `stage_report`, `review_verdict`, `test_verdict`, `review_fix` (правка/удаление
  ошибочного вердикта по id события с аудитом и проверкой коммита).
- **Поток и агенты:** `spawn_request` (запускает поток целиком: решение сервиса assigned|idle; при assigned — свежий worktree+lease, замер, бриф из карточки/Соула/вставок/инжекта store и старт субагента с готовым промптом, либо `launch.subagent` без хост-API), `agent_status`, `agent_ping`, `agent_stop`, `agent_handover`, `recover_agents` (после краша/рестарта DSH возобновляет ту же сессию коротким «продолжай с текущего места», fallback — handover).
- **Worktree и git-цикл среза:** `worktree_list`, `worktree_add`, `worktree_sync`,
  `worktree_remove`; `git_status`, `git_diff`, `slice_commit`, `slice_merge`, `finalize_slice`, `git_push`.
- **Пул и модели:** `pool_show`, `pool_change` (оркестратору — с `ownerInstruction`),
  `pool_probe` (ручная проба недоступной модели реальным минимальным запросом),
  `model_catalog`.
- **Настройки и конфигурация процесса:** `setting_show`, `setting_change` (владелец всегда;
  оркестратор — по `ownerInstruction` и свитчу), `setting_propose` (значение не меняет);
  конфигурация процесса — `config_show` (действующие ключи и источник), `config_import`
  (dry-run по умолчанию, запись с `confirm`), `config_export` (в файл или объектом).
- **Метрики и журнал:** `metric_show` (агрегаты за окно), `log_tail` (хвост журнала по курсору),
  `tick_report` (отчёт тика), `journal_rotate` (ротация журнала процесса),
  `iteration_close` (закрытие итерации: метрика, ретро, guard),
  `journal_fix` (правка/удаление ошибочной строки журнала по id с событием и перерендером).
- **Релизы, CI и проверки:** `release_create`, `release_scope`, `release_show`, `release_checks`,
  `release_push`, `release_block`, `release_cancel`; `ci_status`, `check_run`;
  `guard_check`; git-хуки — `hook_install`, `hook_uninstall`.
- **Улучшения и уведомления:** `improvement_list`, `improvement_choose`, `improvement_close`;
  `notification_list`, `notification_ack`, `notification_ack_all`.
- **Обслуживание и эксперименты:** `backup_create`, `backup_restore`, `prune_run`;
  `experiment_list`, `experiment_start`, `experiment_stop`.
- **Соул ролей:** `soul_show`, `soul_insert`, `soul_remove`, `soul_set`, `soul_restore`.

**Панель** `@local/dsh-orchestrator` (главный слот DSH, старт на `/board`, запись в боковой
панели) читает тот же store через хост-роуты `/api/orchestrator/*`; её мутации идут теми же
`card_*`-инструментами с актором `user`. Действие панели и вызов из чата неотличимы в журнале,
кроме актора (паритет «чат = UI»).

**Процесс без модели:** фоновый тик (`tick.intervalSec`, по умолчанию 60 с) обслуживает store:
сверяет доску и открытые замеры, пишет live-status агентов, следит за TTL, хвостом пуша,
напоминаниями и ротацией журналов. Остальная механика (решение о спавне, интеграция срезов,
релизные проверки, наблюдение CI, метрики, backup/prune) — сервисы хоста, а не инструменты:
модель их не вызывает, а читает результат (`orchestrator_status`, `agent_status`, `ci_status`,
`metric_show`, `log_tail`, `check_run`).

## Базовые 12 практик (сжато)

1. **Нет карточки = нет задачи.** Сначала карточка (`card_create`; колонка по умолчанию —
   первая, обычно Triage). Описание, цель, критерий и числа живут в самой карточке (note и
   комментарии); если проект ведёт файл задачи, его путь указан в note. Доска — store, не JSON.
2. **Флоу карточки** ведут `flow_event` и `card_move` - оба штатные (k5907): пресеты
   lite/quick/standard/full повторяют фактический цикл `Todo → In Progress → Review → Done`
   (quick и lite без review, standard с review, full добавляет testing), переходы по фактам `start` / `accept` /
   `return`, проверки базовых этапов пусты. Тип карточки выбирает пресет (текст названия не
   участвует, k6000), переход пишет пресет в `flow_transition.preset`; дефолты пакета (k5990):
   feat - full с testing, bug - quick, process/tech/test - standard, docs/ci/chore - lite,
   пустой `flow.types` равен дефолту (`dsh-orchestrator/lib/flow-engine/flow-defaults.mjs`). На owner-этапе
   (`flow.manualMode=true`) решает оркестратор или владелец; на auto (`accept` без decision,
   `return`) переход идёт сразу, без обязательных
   `ready_for_accept`/плана. Каждый перенос пишет `manual_move`/`flow_transition` и пару
   колонок, закрытие в Done - событие `done` и снятие открытого замера; ручные обходы через
   ручные обходы не нужны. План/апрув/ревью ведутся `flow_event` и `review_verdict`/`test_verdict`.
3. **Guard и spawn-гейт до старта агента.** Читать `guard_check({ strict: true })` и
   `setting_show({ key: <ключ> })`; красный гейт → выполнить подсказки из problems / починить причину.
4. **Запуск потока — `spawn_request` (k5904), сервис делает всё сам:** при `assigned` он выделяет
   свежий worktree+lease, открывает замер, собирает бриф (сжатая выжимка карточки - k5967:
   цель/критерий/ограничения/файлы; Соул/вставки роли; активный инжект store; версия брифа
   сохраняется в store) и запускает субагента с `cwd` = worktree
   (без хост-API возвращает `launch.subagent` с готовыми name/cwd/prompt). Оркестратор не собирает
   worktree/таймер/промпт руками: ручные worktree, замер, dispatch и сборка промпта устарели
   и в новой схеме не используются.
5. **Пул и worktree:** состав пула — из store (`setting_show`, `pool_show`; см. практику 13),
   настройки конфигурации — `config_show`; каждому кодеру свой worktree (в штатном запуске его создаёт `spawn_request`;
   `worktree_list`/`worktree_add`/`worktree_sync`/`worktree_remove` — для ручного осмотра/сноса),
   общий стенд под замком.
6. **В работе — не больше пула.** Если Review переполнен (`reviewWipLimit`) — сначала ревью.
   Занятость считается по моделям активных замеров, имя агента — только метка.
7. **`iteration_close` после каждой итерации:** метрика + мини-ретро + наблюдение по гипотезе;
   каждые 5 итераций — большое ретро. Сводка метрик и хвост журнала — `metric_show` и `log_tail`.
   Теории из отчётов — в store (`theories`); внешний реестр — только рендер/экспорт:
   `dsh-orchestrator theories import|render|check` (штатный CLI пишет store).
8. **Ревью отдельным потоком с числами:** автор себя не ревьюит; ревью идёт по коммиту в
   read-only снимке (снимок готовит пакет, `lib/cli/review-checkout.mjs`), вердикт пишется в store штатным инструментом
   `review_verdict` (субагент — `agent` из контекста, lead — явный `agent`/`reviewer` или роль `lead`).
   Внешний реестр вердиктов — только рендер store, не источник правды и не
   обязательный шаг. **Весь новый функционал** и правки
   гейтов (`guard`, spawn-гейт, закрытие итерации, `flow`, `mode-guard`) проходят через
   независимого ревьюера.
9. **Отчёт числами (R6):** без прогона нет «зелено»; «не проверял» и «не применимо» пишутся честно.
10. **Данные владельца только чтение;** тестовые изменения — только в отдельном тестовом наборе
    проекта по его правилам; после проверок вернуть эталон.
11. **Дашборд и журналы** обновляются в той же сессии: журналы процесса — рендер store; числа из store за окно —
    `metric_show`, хвост журнала — `log_tail`, сводка — `tick_report`. Практики — журнал практик проекта
    (кандидат с доказательством, продвижение на интеграции), долги и журналы — только штатными командами.
12. **Передача между сессиями:** состояние читается из доски/git/guard/журналов
    (`references/session-start.md`), память чата источником не является.

## Новые практики (15–16.12.2026)

13. **Пул = модели с количествами** в настройках store `pool`
    (`models: [{model,count,supportsImages}]`, `branch`, правила ревью). Штука модели = 1 кодер +
    1 ревьюер; фактический состав — `pool_show`, не хардкод.
    UI-карточки (код и ревью) — только моделям с `supportsImages`; пул по максимуму; состав
    читается `pool_show`, меняется `pool_change` (оркестратору — с `ownerInstruction`), каталог
    профиля — `model_catalog`; состав меняется только с разрешения владельца.
14. **Цикл среза (k5966/k5967):** кодер работает в своём worktree и сдаёт отчёт без коммита
    (бриф - только код: выжимка карточки, файлы/границы, тесты среза, формат отчёта) →
    оркестратор доводит срез одним вызовом
    `finalize_slice {card}` (коммит worktree, тесты среза, мерж в `pool.branch`, события, карточка в Review;
    повтор идемпотентен, отказ с причиной при пустом диффе/чужих файлах/красных тестах/конфликте) →
    ревьюер проверяет коммит в read-only снимке (не кодит) → сносит worktree и lease (`worktree_remove`) →
    пушит и закрывает Done по локальной приёмке (зелёного CI для Done не ждём).
15. **Worktree-дисциплина (инструменты бандла, не shell):** в штатном запуске свежий worktree+lease
    под назначенного агента создаёт `spawn_request` (путь и строка «Изоляция: worktree <путь>»
    попадают в бриф, `cwd` субагента = worktree); `worktree_add`/`worktree_list`/`worktree_sync`/
    `worktree_remove` — для ручного осмотра, синхронизации и сноса (живой чужой lease - отказ,
    грязное дерево - `WORKTREE_DIRTY`); под каждый запуск — свежий worktree (упавший не
    переиспользовать); при Done сервис сам снимает worktree/lease (`worktree_cleanup_failed` в
    журнале, если дерево грязное). Ручной `git worktree` и внешние CLI worktree оркестратору не нужны.
16. **Пуш и CI — ворота:** тесты затронутой стороны перед пушем, числа в карточку; при красном CI
    не пушим — все кодеры на `ci-red` фикс, накопленное заливается вместе с фиксом;
    **«красный» = хоть один job не success** (`ci_status`; внешний файл — только импорт/экспорт,
    `dsh-orchestrator ci-status import|show|export`); pre-push гоняет локальный CI и guard `--strict --ci`.
17. **Гейты закрытия:** Done — по локальной приёмке (принятый результат + запись итерации
    `iteration_close`), пуша и CI не ждём; закрытие — полным guard закрытия с
    `closing-iteration` (его зовёт `iteration_close`). Пуш-гейт k4004 остаётся: guard
    красный при ветке цикла впереди `origin` дольше `gates.unpushedMainMinutes` или при незапушенных
    approve-коммитах. Внешний блокер — явная локальная очередь (`lib/guard/lib/local-queue.mjs open|close`),
    CI-резерв — `lib/guard/lib/ci-reserve.mjs`.
18. **Штатные обязанности оркестратора:** в цикле среза апрув плана, коммит/пуш/мерж принятого,
    коммит закрытия и перенос файла задачи — делает оркестратор, отдельного разрешения владельца
    на каждый коммит не нужно. Вне цикла среза коммит — только по прямой просьбе владельца.
19. **Status в файле задачи — производный от колонки:** если проект ведёт архивный файл задачи,
    его строку статуса пишет штатное средство проекта с пометкой «генерируется, не править руками»;
    помеченную строку руками не менять.
20. **Настройки процесса — в store** (pool/workers/gates); JSON-файл — только формат
    импорта/экспорта (`config_import`/`config_export`), временные файлы — только рантайм; читать
    `setting_show`/`config_show`/`pool_show`, не угадывать; настройки store менять
    `setting_change` (владелец всегда, оркестратор — по `ownerInstruction`), предлагать —
    `setting_propose`. Вайверы и гипотезы — штатными модулями пакета (`lib/cli/waivers.mjs`,
    `lib/cli/hypotheses.mjs`), ротация журналов — `journal_rotate`, правка строки — `journal_fix`;
    снимок/восстановление store — `backup_create`/`backup_restore`, чистка журналов — `prune_run`,
    JSON-обмен доски — `board_export`/`board_import`.
21. **Практики и теории:** кодер дописывает кандидата в журнал практик проекта с доказательством;
    интеграция продвигает кандидатов коммитом `chore(<card>): promote practices`;
    кандидат старше окна `practicesCandidateWindow` (1 итерация) — красный guard. Теория из отчёта
    проходит проверку с числами (штатный CLI `dsh-orchestrator theories`) и получает ровно один
    путь: карточка / инжект / практики; подтверждённая без пути — красный guard.
22. **Замеры и обрыв агента:** замер открывает `spawn_request` при назначении (ручной таймер не нужен; стоп агента = пауза (сегмент закрыт, время паузы в работу не идёт), старт/перезапуск = продолжение того же замера; закрытие — сервисом по `subagent/end` или при Done, тогда же
    снимается worktree/lease); именованные этапы замера пишутся автоматически из session-событий (hooks), явно — `stage_report` (card, stage, sec); замер только с `other` — `work_unknown` и в калибровку k не входит; живой статус читается
    `agent_status`, пинг готовит `agent_ping`, поток просится `spawn_request` (решает сервис;
    idle — не ошибка). Молчаливый
    обрыв — сначала пинг того же агента на продолжение (до 10 неответов), новый спавн только
    после лимита с причиной в карточке; оценка времени (C1–C5) — в каждом ответе.
    **Порядок «завис → перехват» (k5931):** признак «завис» виден в `agent_status` (`stalled`,
    `stalls`), тике (событие `agent_stall`) и панели: карточка в работе (running, не Suspended/
    Blocked), а у агента дольше `agents.stallMin` (дефолт 20 мин) нет событий/действий/замера и
    изменений файлов worktree (короткое «долго думает» до порога и пауза/стоп не флагуются).
    Сначала `agent_ping`; если не отвечает — штатный `agent_handover {card, reason}` (не новый
    worktree!): новый агент садится в ТОТ ЖЕ worktree/ветку, lease переходит ему, открытые замеры
    старого закрываются как пауза, новый продолжает с сохранением оценки/сложности, файлы и дифф
    пишутся в handover-файл (`tmp/handover-<card>.md`), событие `agent_handover` (кто→кому, причина, worktree,
    файлы), старая сессия останавливается через `ctx.subagents.interrupt` (`agent_stop`/кнопка
    «Стоп» панели — если API недоступен). Старому агенту отправить «СТОП, карточка передана
    <new>, не продолжай и не коммить»; новому — путь handover-файла в бриф/промпт и ту же ветку.

23. **Ревью функционала и гейтов:** `reviewMinPriority: high`, `reviewMinLines: 10`, `reviewSince`;
    UI-срезы ревьюит модель с картинками; вердикт потока (`review_verdict`/`test_verdict`) — с
    числами и заявлениями автора (5–7 пунктов); approve пишется в store инструментом `review_verdict`
    (commitRef среза); внешний реестр вердиктов — только рендер store, не обязателен.
24. **Гигиена:** Conventional Commits `type(scope): …` (scope — один k-id, ≤100); только явные
    пути, никакого `git add -A`, чужие файлы не трогать; не запускать лишние тесты, если сторона
    не менялась; логи читать хвостами; тик-отчёт — `tick_report` (9 разделов).
25. **PTC-режим:** батчинг независимых read-only вызовов одним `run_code` (`Promise.all`) с
    компактным возвратом, когда это быстрее и экономит токены; мутации последовательно;
    `timeoutMs`/фон для долгих команд; ошибки и известные грабли OPS (`ops_edit_file`
    `ACCESS_DENIED`) — по `references/ptc.md`, без циклов ретраев и правки ACL.

## Старт сессии (коротко)

1. `orchestrator_status` (сводка store по колонкам) → есть In Progress? бери её; нет: Review
   (ревью-первым), потом Todo по приоритету; нужный срез карточек ищет `card_find`. В PTC-сессии —
   внутри `run_code`: `await tools.orchestrator_status({})`; независимые проверки можно
   объединить одним `run_code` (см. `references/ptc.md`).
2. Открой карточку (`card_show`): note, бриф (`brief_show`), события флоу, комментарии.
3. `guard_check({ strict: true })`, `setting_show({})` / `pool_show({})`; красное чини по
   проблемам из guard.
4. `git_status` (или `git status --short`), `git log --oneline -5`, `metric_show` / `log_tail`,
   `tick_report` (последняя итерация, гипотезы, калибровка, пул).

Полный чеклист — `references/session-start.md`.

## Итерация

Карточка → In Progress → flow → (план/апрув оркестратором, если full) → `spawn_request` (сервис:
свежий worktree+lease, замер, бриф из карточки/Соула/инжекта, живой субагент с `cwd` = worktree) →
отчёт → ревью в read-only снимке → мерж → тесты → `iteration_close` → Done по локальной приёмке
(Done закрывает замер и сносит worktree/lease сервисом); пуш и CI идут отдельно. Ручные worktree,
замер, dispatch и сборка промпта не нужны. Пошаговые команды — `references/iteration.md`.

## Гейты и инструменты

- Гейты: guard, spawn-гейт, пул моделей, стенд, review-first, свежесть журналов, закрытие
  (`--closing-card` + `--closing-iteration`), локальная очередь, CI-резерв, теории/практики —
  `references/gates.md`.
- Инструменты: доска и карточки `card_*`/`epic_*`/`board_*` + сводка `orchestrator_status`,
  флоу `flow_event`/`stage_report`/`review_verdict`/`test_verdict`, поток `spawn_request`/
  `agent_status`/`agent_ping`, пул `pool_*`/`model_catalog`, worktree `worktree_*`, настройки `setting_*`, метрики
  `metric_show`/`log_tail`, релизы `release_*`, CI `ci_status`/`check_run`, обслуживание
  `backup_*`/`prune_run`, эксперименты `experiment_*`, Соул `soul_*`; агенты
  `subagent`/`send_message`/`list_agents`, напоминания `schedule_*`, команды
  `run_code`/shell-биндинги, этот режим `skill`. В PTC-сессии вызывай их только внутри
  `run_code` через `tools.<имя>(args)`; прямо — только `run_code`. См. `references/ptc.md`.
- **Очередь Review:** `card_find` с фильтром по колонке Review и `check_run` показывают, что
  готово к закрытию, что ждёт итерации/ревью/кода; `tick_report` даёт сводку по работе.
- **Активность агента:** `agent_status`, `log_tail` (фильтр по агенту/карточке), `metric_show`.
- Журналы и события руками не чистить: авто-ротация в тике (`rotateJournals`, конфиг
  `journalRotation`) и `storage.retentionDays` (store, по умолчанию 90 дней); штатная ротация —
  `journal_rotate`, правка строки — `journal_fix`.
- Пресет «Оркестратор» (persona + автозагрузка режима) — `cordis.patch.yml` в корне
  этого каталога, установка в `INSTALL.md`.

## Расщепление задач с владельцем (Grill me / brainstorming)

Когда задача крупная, неоднозначная или владелец сам просит «grill me / допроси /
разберись со мной» — не бросайся в код и не дроби наугад: 1) заземлись в карточке,
коде и фактах; 2) спрашивай владельца по одному вопросу (лучше с вариантами и
рекомендацией), проверяя требования на противоречия и пробелы; 3) предложи 2–3
варианта с trade-off и рекомендацией; 4) согласуй дизайн/декомпозицию до
реализации; 5) только потом заводи карточки/срезы и запускай.
Протокол: `references/grill-me/SKILL.md` (режим допроса —
`grilling-mode-reference.md`, расширенный дизайн — `expanded-design-guidance.md`,
ревью спеки — `spec-document-reviewer-prompt.md`). Это перенятый Aegis
brainstorming; проектные скилы и правила проекта остаются в силе.

## Aegis-практики (когда применимы)

Aegis - метод-пак, доступный в DSH. В работу встроены пять практик; когда какую грузить -
`references/aegis.md`. Коротко: verification-before-completion (перед любым «готово»),
requesting/receiving-code-review (правки guard/spawn-гейта и высокий риск),
subagent-driven-development/dispatching-parallel-agents (потоки и пул),
writing-plans/executing-plans (крупные срезы), systematic-debugging (красные баги).

## Что читать дальше

| Когда | Файл |
|---|---|
| Восстановить состояние в новой сессии | `references/session-start.md` |
| Провести итерацию целиком | `references/iteration.md` |
| Понять гейты, пул, срез, дрейф | `references/gates.md` |
| Обходы: ручка запрета, учёт `--no-verify`, что технически нельзя запретить | `references/bypass.md` |
| Базовые 12 + новые практики и их носители | `references/practices.md` |
| Как писать `run_code`, когда батчить, грабли PTC/OPS | `references/ptc.md` |
| Оценка карточек: C1–C5, база, P50/P80, калибровка, качество и бэктест | `references/estimation.md` |
| Какие практики Aegis применимы | `references/aegis.md` |
| Расщепить большую/неясную задачу вместе с владельцем (grill me) | `references/grill-me/SKILL.md` |
| Как установить режим | `INSTALL.md` |
