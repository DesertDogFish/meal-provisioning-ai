# Карта инструментов оркестратора (App K)

Инструменты режима оркестратора по SPEC v4.1, канонический список - Приложение K
(`tasks/orchestrator-plugin-epic.md`), права и акторы - §16.1/§16.4, действия панели -
Приложение J. Имена - с подчёркиванием (`card_find`, `flow_event`), как у инструментов DSH.

В PTC-режиме напрямую вызывается только `run_code`; все инструменты этой карты - биндинги
внутри программы: `await tools.card_find({...})`. Прямой вызов любого из них вне
`run_code` даёт `UNKNOWN_TOOL`.

## Права (кто может звать)

| Метка | Кто | Пояснение |
|---|---|---|
| user | владелец | UI панели или чат от своего имени; всегда все ключи |
| lead | оркестратор | главная сессия пресета «Оркестратор»; настройки - по `ownerInstruction` |
| agent | поток | дочерняя сессия сабагента: только ролевые инструменты по своей карточке |
| system | сервисы плагина | тик, runner, spawn, integrate, release, CI - механика без модели |

Deny by default: незарегистрированная агентная сессия считается `agent`, а не `lead`.

## Доска и карточки

| Инструмент | Что делает | Когда звать | Права |
|---|---|---|---|
| `card_find` | поиск карточек: query, column, status, type, agent, model, release, tag, parent, limit → краткий список | когда нужен срез доски или карточка перед действием | все |
| `card_show` | полная карточка: поля, комментарии, дети, события | перед работой с карточкой и для отчёта | все; agent - только своя |
| `card_create` | создать карточку (title 3..120, column по умолчанию triage, type, priority, note, parent+orderNo, prevId) | новая работа в Triage; ребёнок эпика | user/lead |
| `card_change` | изменить поля карточки (id и created_at неизменяемы) | разбор Triage, оценка C, правки из drawer | user/lead |
| `card_comment` | добавить комментарий, при необходимости `requiresAck` | решения, числа проверок, замечания; обязательные к прочтению - с флагом | user/lead |
| `card_ack` | подтвердить прочтение обязательного комментария | первым делом после спавна: readAck по списку брифа | agent - своей карточки |
| `card_move` | перенести карточку в колонку (manual_move; в Done - confirm/override) | DnD владельца; оркестратор - по флоу или по запросу; Triage→Todo по запросу | user/lead |
| `card_status` | сменить статус карточки (клик по метке) | снять suspended(manual), пометить статус | user/lead |
| `card_attach` | вложить файл (≤10 на карточку, ≤5 МБ, png/jpeg/webp/gif) | скриншоты, артефакты среза | user/lead |
| `epic_children` | создать дочерние эпика с orderNo | декомпозиция эпика в Triage | lead/user |
| `epic_stack` | стек детей эпика по ордеру | показать стек, разбор эпика | lead/user |
| `epic_reorder` | переупорядочить детей (orderNo уникален) | меняется контракт параллельности эпика | lead/user |

## Флоу и этапы

| Инструмент | Что делает | Когда звать | Права |
|---|---|---|---|
| `flow_event` | событие флоу: card, event из transitions этапа, decision на owner-этапе → {ok, state} или причина с checks | owner-этап: принять/вернуть; на auto переход делает runner сам | lead (owner); system (auto по checks) |

## Потоки и агентские события

| Инструмент | Что делает | Когда звать | Права |
|---|---|---|---|
| `stage_report` | отчёт этапа замера: stage, sec или timestamps, summary | агент докладывает этап/тайминг (fallback к хукам) | agent своего потока |
| `review_verdict` | вердикт ревью: approve/reject, numbers, notes, commitRef | после ревью среза, по тому же commitRef | агент-ревьюер |
| `test_verdict` | вердикт тестирования: ok/fail, numbers, checksRef | full-карточка C3+ после тестов | агент-тестировщик |
| `agent_status` | живой статус агента/карточки | проверить «идёт/висит/ждёт/упал» | все |
| `agent_ping` | пинг агента шаблонной фразой | агент завис дольше `agents.stalePingMin` | system/lead |

## Спавн и пул

| Инструмент | Что делает | Когда звать | Права |
|---|---|---|---|
| `spawn_request` | просьба поднять поток: card?, role? → решение сервиса (assigned или idle с причиной) | нужен поток; решение принимает сервис по данным | lead |
| `pool_show` | пул: модель, count, maxWorkers, supportsImages, статус active/unregistered/broken, занято/свободно | планирование, проверка слотов | все |
| `pool_change` | изменить модель/слоты; честный ответ registered:true или reason+snippet | добавление/смена модели | user; lead - с ownerInstruction |

## Worktree и lease

Инструменты универсальные: работают с любым git-репозиторием, где установлен бандл. Корень
репозитория берётся из store/workspace, ветка цикла - `pool.branch` из store или аргумент
`baseBranch`, lease - реестр `worktree-leases.json` общего git-каталога; проектных путей и
скриптов `scripts/` инструменты не вызывают. Путь по умолчанию - `<родитель репозитория>/wt-<name>`
(переопределяется `path` или `baseDir`); `worktree_add` по возможности линкует `node_modules`
главного checkout и копирует `.env`. Ответы содержат путь, ветку, lease (`owner`, `card`,
`heartbeat`, `live`) и код ошибки в `{ok:false, code, message}`.

| Инструмент | Что делает | Когда звать | Права |
|---|---|---|---|
| `worktree_list` | зарегистрированные worktree: `path`, `branch`, `head`, `main`, lease (`owner/card/live`) и осиротевшие lease; фильтр `agent` | проверить деревья и занятость перед запуском/сносом | все; agent - только свой worktree |
| `worktree_add` | `git worktree add` (новая ветка или переиспользование), `node_modules`/`.env`, lease; `agent`/`name`/`card`/`branch`/`path`/`baseDir`/`baseBranch`; повтор того же владельца идемпотентен и продлевает lease; живой чужой lease - `WORKTREE_BUSY` | под каждый запуск - свежий worktree и lease | user/lead - любой; agent - только свой (owner/name = себя) |
| `worktree_sync` | `fetch origin` + `merge` `origin/<pool.branch>` (или `baseBranch`) в worktree; берёт `path` или `agent`/`name`; tracked-грязь - `WORKTREE_DIRTY`, untracked паркуются в `tmp/parked/` (или остаются с `keepUntracked:true`) | первый шаг кодера в дереве; дерево отстало от ветки цикла | user/lead - любой; agent - только свой |
| `worktree_remove` | снимает worktree и lease, удаляет ветку через `git branch -d` когда git разрешает; грязное дерево - `WORKTREE_DIRTY`, живой lease чужого владельца - `WORKTREE_BUSY` (владелец указывается `agent` или actor-агентом); главный checkout - `WORKTREE_MAIN` | после мержа среза/закрытия карточки | user/lead - свой/указанный `agent`; agent - только свой |

Ошибки: `WORKTREE_FORBIDDEN`, `WORKTREE_BUSY`, `WORKTREE_DIRTY`, `WORKTREE_NOT_FOUND`,
`WORKTREE_PATH_EXISTS`, `WORKTREE_MAIN`, `WORKTREE_GIT_FAILED`, `WORKTREE_MERGE_CONFLICT`,
`WORKTREE_BASE_NOT_FOUND`, `CONFIG` (не git-репозиторий), `INVALID_ARGUMENT`.

## Настройки

| Инструмент | Что делает | Когда звать | Права |
|---|---|---|---|
| `setting_show` | значение ключа из реестра O.6 | прочитать настройку перед действием | user/lead |
| `setting_change` | изменить ключ с валидацией и свитчем прав; пишет settings_change | по явной команде владельца | user всегда; lead - с ownerInstruction и при leadCanChangeSettings |
| `setting_propose` | предложить значение без изменения | воркер видит проблему настройки | любой agent |

## Метрики и экспериментальная петля

| Инструмент | Что делает | Когда звать | Права |
|---|---|---|---|
| `metric_show` | метрики из журнала за окно (from/to/metrics); агрегат `signals` - авто-наблюдения сигналов (n, значение, доля, тренд) и открытые кандидаты улучшения | планирование, ретро, отчёт | все |
| `experiment_list` | список экспериментов со статусом и CI | посмотреть идущие/принятые | lead/user |
| `experiment_start` | запуск A/B с пре-регистрацией правила решения | есть боль и рычаг из §15.3 | lead/user |
| `experiment_stop` | остановить эксперимент | вручную владельцем или петлёй | lead/user |

## Соул ролей

| Инструмент | Что делает | Когда звать | Права |
|---|---|---|---|
| `soul_show` | Соул роли и вставки | старт сессии и команда «обнови Соул» | user/lead |
| `soul_insert` | добавить вставку оркестратора в роль | принятое правило/решение для потоков; в свою роль - только по команде владельца | lead |
| `soul_set` | заменить текст Соула (с версией) | владелец правит Соул в UI | user только (§17.2) |
| `soul_restore` | восстановить версию Соула из снапшота | откат неудачной правки | user/lead |

## Проверки и CI

| Инструмент | Что делает | Когда звать | Права |
|---|---|---|---|
| `guard_check` | вердикт process-guard из пакета: `{strict?, ci?, section?}` → `{ok, problems[], passedChecks[]}`; секция фильтрует проблемы | перед коммитом/сдачей, диагностика красного guard | все (read-only) |
| `check_run` | прогнать проверки этапа/релиза | scope закреплён; диагностика прогонов | system; lead |
| `ci_status` | статус CI ветки или ПР от адаптера GitProvider | перед пушем, при красном CI | все |

## Релизы

| Инструмент | Что делает | Когда звать | Права |
|---|---|---|---|
| `release_create` | создать релиз (ветки из настроек, confirmBranch) | начало релиза | user/lead по настройкам |
| `release_scope` | добавить карточки в скоуп (префикс эпика, не занятые другим релизом) | набор партии | user/lead |
| `release_show` | состояние релиза: статус, скоуп, проверки, ПР | проверка перед действием | user/lead |
| `release_checks` | прогнать релизные проверки хостом | после scope lock | user/lead |
| `release_push` | push/PR/merge по состоянию релиза (confirm) | checks зелёные - push; ПР есть - merge | user/lead по release.pushBy |
| `release_block` | заблокировать мержи в Pre-release | стабилизация | user/lead |
| `release_cancel` | отменить релиз (confirm); ветку/worktree снимает только владелец | разбор причины отмены | user/lead |

## Обслуживание и журнал

| Инструмент | Что делает | Когда звать | Права |
|---|---|---|---|
| `tick_report` | отчёт тика по разделам | диагностика, простой, отчёт | lead/user |
| `log_tail` | хвост событий: kind?, card?, since?, limit? | журнал панели, realtime-poll | lead/user |
| `model_catalog` | каталог моделей профиля DSH (read-only) | мастер добавления модели, проверка пула | все |
| `backup_create` | создать backup БД | перед миграцией/риском | user |
| `backup_restore` | восстановить из backup (confirm, проверка после) | авария | user |
| `prune_run` | почистить журналы по порогам с числами (confirm) | хранилище у лимита | user |
| `board_import` | импорт старой доски с отчётом сверки N→N | миграция | user |
| `notification_list` | уведомления и счётчик непрочитанных (unackedOnly - только непрочитанные) | центр уведомлений, бейдж | все |
| `notification_ack` | отметить уведомление прочитанным (идемпотентно) | центр уведомлений | user/lead |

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
| «закрой приём» | `setting_change(board.intakeOpen=false)` |
| «ручной режим» | `setting_change(flow.manualMode=true)` |
| «стоп» | `setting_change(board.stop=true)` |
| «добавь 1 flash» | `pool_change(pool.models)` / `setting_change(pool.models)` |
| «покажи пул» | `pool_show` (read-only, инструкция не нужна) |
| «останови эксперимент X» | `experiment_stop` |

Владелец от своего имени (`user`) инструкцию не прикладывает; воркер (`agent`) получает
отказ и предлагает `setting_propose`.

## Расхождения в именах внутри SPEC

- Приложение J в действии «Редактировать поле» называет `card_update`; канон Приложения K -
  `card_change` (здесь используется канон).
- Стоп-кнопка: `board_stop` встречается в Приложении J (действие) и в O.2 (kind события
  `board_stop{stop:bool}`); отдельного инструмента в каноне Приложения K нет, §16.4 задаёт
  рычаг как `setting_change(board.stop=true)` - это и есть канонический путь.
