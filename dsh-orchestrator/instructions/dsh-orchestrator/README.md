# dsh-orchestrator

Плагин-оркестратор проекта meal-provisioning для DeepSeek Harness: доска и карточки,
пул агентов, цикл среза (кодинг → ревью → мерж → CI), guard и метрики процесса.
Модель решает содержательное, харнесс делает механическое: тик, спавн, интеграция,
проверки и замеры идут кодом плагина. Полная спека - `tasks/orchestrator-plugin-epic.md`.

## Установка

Порядок, предусловия, откат и риски профиля - в
[`docs/install-plan.md`](../../docs/install-plan.md). Одна команда для бандла:

```text
plugin_manager { action: "install_bundle", target: "<repo>/skills/dsh-orchestrator" }
```

Совместимость: DSH 0.2.2-rc.5 (`engines.dsh`). После установки выбери пресет
«Оркестратор» в Settings → режимы и перезапусти DSH; проверка -
`plugin_manager list_plugins` → `orchestrator-mode` активен.

## Инструменты

Полный канонический список с аргументами, ответом и правами - [`docs/tools.md`](docs/tools.md);
таблица ниже - краткая сводка по группам.

| Инструмент | Что делает |
|---|---|
| `card_find`, `card_show` | поиск по доске; полная карточка: поля, комментарии, дети, события; сводка по колонкам - `orchestrator_status` |
| `card_create`, `card_change`, `card_move`, `card_status` | создать/изменить карточку, перенести в колонку, сменить статус |
| `card_comment`, `card_ack`, `card_attach`, `card_detach` | комментарий (в т.ч. `requiresAck`), подтверждение прочтения, вложение и его удаление |
| `epic_children`, `epic_stack`, `epic_reorder` | дети эпика с ордером, стек, переупорядочивание |
| `brief_set`, `brief_show`, `brief_list` | бриф карточки в store: новая версия, текущая версия, история версий |
| `board_export`, `board_import` | JSON-дамп store; импорт старой доски с отчётом сверки N→N |
| `flow_event` | переход флоу; на owner-этапе `decision` принимает или возвращает |
| `stage_report`, `review_verdict`, `test_verdict` | отчёты потоков: этап и тайминг, вердикты ревью и тестов |
| `spawn_request`, `agent_status`, `agent_ping`, `agent_stop`, `agent_handover`, `recover_agents` | просьба поднять поток (решает сервис), живой статус/завис, пинг, остановка сессии, штатный перехват в том же worktree и восстановление сессий после рестарта DSH |
| `pool_show`, `pool_change`, `pool_probe`, `model_catalog` | состав пула, смена модели, ручная проба недоступной модели, каталог моделей профиля (read-only) |
| `worktree_list`, `worktree_add`, `worktree_sync`, `worktree_remove` | worktree и lease: осмотр, создание/переиспользование, синхронизация с веткой цикла, снос |
| `git_status`, `git_diff`, `slice_commit`, `slice_merge`, `finalize_slice`, `git_push` | git-цикл среза: состояние/дифф, коммит только файлов среза, мерж в ветку цикла, финализация среза одним вызовом (коммит+тесты+мерж+события), пуш |
| `setting_show`, `setting_change`, `setting_propose` | настроечные ключи: чтение, смена по свитчу прав, предложение |
| `config_show`, `config_import`, `config_export` | конфигурация процесса в store: действующие ключи с источником, импорт файла (dry-run/confirm), экспорт в файл или объектом |
| `metric_show`, `log_tail`, `tick_report` | метрики из журнала, хвост событий и отчёт тика |
| `journal_rotate`, `iteration_close`, `journal_fix` | ротация журнала процесса, закрытие итерации (метрика + ретро + guard) и правка ошибочной строки журнала по id |
| `experiment_list`, `experiment_start`, `experiment_stop` | петля A/B: список экспериментов, старт, стоп |
| `improvement_list`, `improvement_choose`, `improvement_close` | кандидаты улучшения: список, выбор пути, закрытие/оценка эффекта |
| `check_run`, `ci_status`, `guard_check`, `hook_install`, `hook_uninstall` | проверки этапа/релиза; статус CI; вердикт guard; установка и снятие git-хуков бандла |
| `release_create`, `release_scope`, `release_show`, `release_checks`, `release_push`, `release_block`, `release_cancel` | релизный конвейер: ветки, скоуп, проверки, push/PR/merge, блокировка, отмена |
| `soul_show`, `soul_insert`, `soul_remove`, `soul_set`, `soul_restore` | Соул ролей, вставки оркестратора и их удаление, версии и откат |
| `backup_create`, `backup_restore`, `prune_run` | бэкап, восстановление (confirm), чистка журналов (confirm) |
| `notification_list`, `notification_ack`, `notification_ack_all` | уведомления и счётчик непрочитанных; отметить прочитанным одно или все |

Guard, решение о спавне, интеграция срезов, замеры этапов и iteration-close, релизные
проверки и CI-наблюдение, петля метрик, live-status, уведомления, backup/prune - это
сервисы хоста, а не инструменты: модель их не вызывает, а читает результат
(`tick_report`, `agent_status`, `ci_status`). Статус доступа к данным - настройка
`access.dataAuth` (заголовок `X-Orchestrator-Token`, §6.8 спеки).

## Пресет orchestrator

Строка режима `preset(orchestrator): lead` означает: активен пресет «Оркестратор»,
актор сессии - `lead` (главная сессия пресета). Права: `lead` принимает owner-решения,
ведёт доску и просит спавн; `user` (панель или чат владельца) может всё; `agent`
(поток-сабагент) - только ролевые инструменты по своей карточке. Настройки `lead`
меняет лишь по явной команде владельца с `ownerInstruction`.

## Режимы

- **orchestrator** - пресет «Оркестратор»: persona режима, плагин
  `@local/dsh-orchestrator`, доска, пул, релизы, панель, делегирование
  (`subagent`/`fork`), jobs/schedule, скиллы.
- **subq** - компактный режим модели subq: напрямую доступен только `run_code`,
  остальные инструменты подключаются как `tools.<имя>` внутри программы.
  В оркестраторском пресете действует то же PTC-правило (`references/ptc.md`).

## Спека и приёмка

- Спека: `tasks/orchestrator-plugin-epic.md` - режим §5.2, инструменты Приложение K,
  приёмка срезов §18.
- Приёмка: `docs/acceptance.md` (появится отдельным срезом; до него - §18 спеки).
- Архитектура - `ARCHITECTURE.md`, карта инструментов и права - `docs/tools.md`,
  установка - `INSTALL.md`, история версий - `CHANGELOG.md`.

## Как проверять

- `npm test` - тесты проекта из корня репозитория.
- `node scripts/guard.mjs --strict` - процессные гейты: доска, журналы, итерации, worktree.
- `node skills/dsh-orchestrator/scripts/check.mjs` - структура канона режима.
