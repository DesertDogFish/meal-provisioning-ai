# Гейты, пул, цикл среза, стенд и диагностика

## guard (`scripts/guard.mjs`)
- `node scripts/guard.mjs` — мягкий: печатает нарушения и команды починки, exit 0.
- `node scripts/guard.mjs --strict` — exit 1 при нарушениях (CI, pre-commit хук).
- `node scripts/guard.mjs --json` — то же ядро в JSON; `--ci` — чистый чекаут/CI (правила,
  зависящие от настроек сессии, пропускаются).
- `node scripts/guard-api.mjs --measure --strict` — API-фасад оркестратора: один JSON с проблемами,
  бюджетами, nextActions и настройками. Код guard ради «что проверить» не читать.
- Ловит: карточки без файла задачи и файлы без карточки; больше пула карточек In Progress;
  журналы метрик/ретро старше последнего коммита кода; дрейф доски/итераций/инжекта/метрик;
  дубли номеров итераций; устаревшую ревизию инжекта; схему комментариев доски
  (`source` только `human|agent`); гипотезы вне реестра, без наблюдений, букующие, без ротации;
  висящие старты таймера; мусорные файлы доски; задачи со `Status: DONE`, не перенесённые
  в `tasks/done/`; простой воркеров без обоснования в последнем ретро; кандидата практик старше
  окна; подтверждённую теорию без пути; отставшее/просроченное освобождение worktree (lease);
  недопушенный main дольше `gates.unpushedMainMinutes` или незапушенные approve-коммиты.
- Красный → выполнить `починить:` / `nextActions`, а не обойти (`--no-verify` только осознанно).

## spawn-guard (`scripts/spawn-guard.mjs`)
`node scripts/spawn-guard.mjs --agent <имя> --card <id> --brief <файл>`
- карточка есть в доске и в её note есть путь `tasks/<имя>.md`;
- кодер не стартует на карточке в Review без approve-ревью;
- при переполненном Review новый код не стартует (сначала ревью; локальная очередь снимает лимит);
- не больше объявленного на модель пула и не больше пула в работе (занятость — по моделям
  активных замеров, имя агента — метка; подсказка «свободен слот на <модель>»);
- UI-карточки — только моделям с `supportsImages: true`;
- замер агента открыт ДО spawn-guard: его открывает `spawn_request`/`spawn_assigned` с моделью
  из пула (ручной `agent-timer start` не нужен и идемпотентен — второго замера не создаёт);
- журналы метрик/ретро свежее последнего коммита кода;
- в брифе обязательны блоки `Гипотеза цикла: H…`, `Правила:`, `Проверки:`, `Не коммить`,
  строка «Изоляция: worktree <своё дерево>» (чужой/упавший worktree не подходит);
- при свежем красном CI по `pool.branch` продуктовые карточки не стартуют; `ci-red`-карточки
  стартуют всегда (первый слот пула), починка бюджетных гейтов dep/lint/dup/coverage — `ci-red`;
- пока в работе нет ни одной продуктовой карточки, старты починки CI/гейтов (`ci-red`) не
  ограничиваются флейк-гейтом, лимитом пула и `processWipLimit` (k3576);
- dispatch без живого субагента (проверка `list_agents` + `spawn-ack`) — задание в пустоту, guard ловит.

## Ревью
- **Весь новый функционал и правки гейтов** (`guard`, `spawn-guard`, `iteration-close`, `flow`,
  `mode-guard`) идут через независимого ревьюера: вердикт пишется в store инструментом
  `review_verdict` (approve/block, commitRef среза, numbers, notes); автор кода себя не ревьюит.
  `tasks/reviews.jsonl` — рендер store (`reviews render`), не источник и не обязательный шаг.
- Ревью идёт по коммиту в read-only снимке:
  `node scripts/review-checkout.mjs create --card <id> --commit <sha> --reviewer <имя> --from <worktree кодера>`.
  Ревьюер не кодит — только чтение, проверки, вердикт.
- Вердикт: штатный инструмент `review_verdict` (субагент — `agent` из контекста; lead — явный
  `agent`/`reviewer` или роль `lead`), block пишет `review_return`, повтор по тому же срезу
  идемпотентен. Approve без целого снимка или от того, кто
  стартовал кодером по карточке, отклоняется механически.
- Пороги из `scripts/process-config.json` → `pool`: `reviewRequiredForUi`, `reviewMinPriority: high`,
  `reviewMinLines: 10`, `reviewSince`; UI-ревью — моделью с картинками.
- После approve: `node scripts/flow.mjs review --card <id>`.

## Пул (`scripts/process-config.json` → `pool`)
Отслеживаемый файл (в git — видят CI и все worktree; `tmp/` — только рантайм). Рядом разделы
`workers`: `processWipLimit`, `reviewWipLimit`, `reviewFirst`, и `gates`: `unpushedMainMinutes`.
Значения смотреть: `node scripts/process-settings.mjs --key pool.size` (или `--json`), не угадывать.
```json
{ "pool": { "models": [
    { "model": "sub/subq-savant-1.4", "count": 1, "supportsImages": false },
    { "model": "opencode-go/deepseek-v4.1-flash", "count": 2, "supportsImages": true }
  ], "branch": "main", "worktreePolicy": "all-coders",
  "reviewRequiredForUi": true, "uiCardsOnlyForImageModels": true,
  "reviewMinPriority": "high", "reviewMinLines": 10, "reviewSince": "2026-12-16T04:00:00Z",
  "approvedBy": "owner", "date": "2026-12-15",
  "midSessionChange": { "allowed": true, "requiresApproval": "owner" },
  "ciReserve": { "enabled": true, "extra": "pool.size", "journal": "tasks/ci-reserve.jsonl" } } }
```
- Штука модели = 1 кодер + 1 ревьюер этой модели; `1 × A + 2 × B = 3 кодера + 3 ревьюера`.
  Сейчас: `1 × sub/subq-savant-1.4` (без картинок) + `2 × opencode-go/deepseek-v4.1-flash`
  (картинки) = 3 кодера и 3 ревьюера.
- UI-карточки (код и ревью) — только моделям с `supportsImages: true`; если таких нет — любому слоту.
- Пул по максимуму: свободный слот не держим при готовых карточках; простой обосновывается строкой.
- Смена состава посреди сессии — только с разрешения владельца (`approvedBy` + `date`).
- `tmp/` — эфемерный рантайм (брифы, dispatch, spawned, stand-lock);
  legacy `tmp/coder-pool.json` / `tmp/worker-settings.json` читаются только как фолбэк.

## Цикл среза и работа (`scripts/slice.mjs`, `integrate.mjs`)
1. Кодер в своём worktree (первый шаг — `node scripts/worktree.mjs sync <имя>`) коммитит срез
   до сдачи в Review.
2. Ревьюер проверяет коммит в read-only снимке (`review-checkout.mjs create`), не кодит.
3. Отклонено → карточка обратно в In Progress тому же кодеру.
4. Принято → оркестратор мержит в ветку `pool.branch` (`integrate.mjs` или `slice.mjs merge`).
   `integrate.mjs` не мержит новый срез при свежем красном CI на main, кроме `ci-red`-карточек.
5. Сразу после мержа worktree сносится (`worktree.mjs remove`), lease освобождается
   (`worktree-lease.mjs`); после Done живой lease ловится guard.
6. Тесты перед пушем (оркестратор, после мержа): `npm run test` для `src/**`, полный `mvn test`
   для `backend/**`, при сомнении оба; числа — в карточку. Красный прогон — не пушим.
7. Пуш в `origin/<pool.branch>` (Git for Windows: `"/d/Program Files/Git/cmd/git.exe" -C <repo>
   push origin main`) и CI идут своим темпом: Done закрывается по локальной приёмке, не дожидаясь
   пуша и зелёного CI. Целевые тесты среза — в main сразу после merge; кодеры после merge
   мержат/ребейзят main.
- Автоматика шагов: `node scripts/slice.mjs commit|finish|snapshot|review|merge|done|run`.
  `commit`/`finish` — в worktree кодера; `merge`/`done` — только из главного checkout.

## Пуш и CI как ворота
- **Пуш при красном CI запрещён** (правило владельца, 16.12.2026): пока последний прогон по
  `pool.branch` красный, не пушим; все кодеры бросаются на фикс CI (`ci-red`, первый слот пула),
  накопленное заливается вместе с фиксом (хотя бы одним). Статус: `node scripts/ci-status.mjs`
  → store `ci_status` (sha + упавшие job'ы; нужен `GH_TOKEN`/`GITHUB_TOKEN`; `--out` — файл).
- **«Красный» = хоть один job не success** (`failure`, `cancelled`, `timed_out`), а не только
  conclusion всего прогона. Статус от другого sha spawn-guard не блокирует, но и зелёным не
  считается — пересобирать перед стартами при сомнениях.
- Pre-push и хуки: `scripts/install-hooks.mjs` ставит `pre-commit` (guard --strict), `commit-msg`
  (Conventional Commits), `pre-push` (`check-coverage-include`, `scripts/ci-local.mjs`,
  `guard --strict --ci`). `--no-verify` — только аварийно с причиной и планом в файле задачи.
- `node scripts/ci-local.mjs` — локальный прогон того, что CI проверит после отправки.

## Гейты закрытия, локальная очередь, CI-резерв
- Закрытие карточки — только полным `guard --closing-card <id> --closing-iteration <n>`
  (его зовёт `iteration-close.mjs`); голый `--closing-card` без номера итерации — красный.
- Done закрывается по локальной приёмке (принятый результат + запись итерации `iteration-close`),
  без ожидания пуша и зелёного CI; worktree после Done ловится по живому lease.
- Ворота k4004: `guard` красный, если `pool.branch` впереди `origin/<branch>` дольше
  `gates.unpushedMainMinutes` (сейчас 30) или содержит незапушенные approve-коммиты (нет
  `origin/<branch>` — гейт не блокирует и пишет строку).
- Внешний блокер (нет пуша/CI) → явная локальная очередь:
  `node scripts/lib/local-queue.mjs open --reason "…"` (`tasks/local-queue.jsonl`) снимает
  `reviewWipLimit` в guard/spawn-guard; выход по свежему зелёному CI — `close` (без зелёного CI
  отказывает).
- CI-резерв: пул встал (CI красный / пул кончился) → временное расширение на размер пула под
  CI-only карточки: `node scripts/lib/ci-reserve.mjs open --card <id> --reason "…"`; после
  зелёного CI — `close`.

## Worktree (`scripts/worktree.mjs`, `scripts/worktree-lease.mjs`)
- `node scripts/worktree.mjs add <имя>` → новый worktree + ветка от текущего main, junction
  `node_modules`, копия `.env`; `sync <имя>` — fetch + merge origin/main (отказ при грязном дереве;
  отставшее дерево — ложный красный guard, k4191); `remove <имя>` — снос дерева и ветки + запись
  в журнал сносов.
- Worktree упавшего кодера не переиспользовать; под каждый запуск — свежее дерево.
- Lease — `node scripts/worktree-lease.mjs acquire|...`; после Done живой lease — нарушение.
- Субагент запускается с `cwd` = его worktree: OPS-инструменты пишут в корень workspace сессии,
  иначе правки в worktree получают `ACCESS_DENIED` (k3958, k4303, k4156).

## Стенд (`scripts/stand-lock.mjs`)
`acquire --owner <имя> [--reason e2e] [--timeout 60]` · `release --owner <имя>` · `status`.
TTL 30 минут: упавший агент не держит стенд вечно. Перед гейтами стенд должен быть поднят:
`node scripts/backend.mjs status` (:8080), фронт :5173; готовность — короткой пробой порта,
а не «на глаз» (`backend.mjs ensure|doctor|up|wait|down`).

## Review-first (`scripts/process-config.json` → `workers`)
`reviewWipLimit` (сейчас 3) и выключатель правила `reviewFirst`. Если Review переполнен, кодеру
сначала дают ревью. Локальная очередь снимает `reviewWipLimit`. Ревьюер стартует на
Review-карточке без approve — approve выдаёт он сам.

## Свежесть журналов
Метрики и ретро должны быть свежее последнего коммита кода (`src backend e2e`); подтверждение —
запись итерации с k-id коммита, а не mtime. Поэтому `iteration-close` пишется до коммита закрытия.

## Долги, журналы, практики, теории (только штатные команды)
```bash
node scripts/waivers.mjs list --expiring 14   # исключения: renew/resolve/add — жизненный цикл
node scripts/rotate-journal.mjs --file tasks/retro-log.md [--apply]  # ротация с архивом
node scripts/hypotheses.mjs verdict <H> --status подтверждена|опровергнута|снята|ожидает-ci --evidence "…"
node scripts/practices.mjs list               # активных/кандидатов/бюджет; promote-all на интеграции
node scripts/theories.mjs gate                # подтверждённая без пути — exit 1
```
- `scripts/process-config.json` — pool/workers/gates; `tmp/` — только рантайм;
  `process-settings.mjs --key <ключ>` — значение, источник, смысл; пороги — в
  `scripts/process-budget.json`, молча поднимать нельзя (waiver в `tasks/waivers.jsonl`).
- Вайверы: просроченный снова блокирует; ручная правка `tasks/waivers.jsonl` — обход.
- Журналы: после ротации `node scripts/iterations.mjs --check` и `guard-api`; ручная резка запрещена.
- Практики: `docs/practices.md` — бюджет 60 активных / 18 КБ; кандидат старше окна
  `practicesCandidateWindow` (1 итерация) — красный guard; `integrate.mjs` после мержа вызывает
  `practices.mjs promote-all` и коммитит `chore(<card>): promote practices`.
- Теории: store (`theories`), `tasks/theories.jsonl` — рендер: `add --card --agent --report` → `check --id T-… --status … --evidence "…"`
  → `route --path card|inject|practices --reason "…"` (ровно один путь) → `gate`; перенос/экспорт —
  `dsh-orchestrator theories import|render|check`.

## PTC-режим и вызовы инструментов
- В пресете «Оркестратор» действует `tool-executor-ptc`: напрямую вызывается только `run_code`;
  остальные инструменты — `await tools.<имя>(args)` внутри программы; прямой вызов любого другого
  инструмента даёт `UNKNOWN_TOOL` до политики. Имена и сигнатуры — из SDK текущего шага.
- Независимые read-only проверки (доска + guard-api + drift + process-settings + git и т.п.) можно
  выполнять одним `run_code` с `Promise.all`, возвращая наружу только компактную сводку, если это
  быстрее и экономит токены. Мутации — последовательно; долгие команды — через `timeoutMs` (по
  умолчанию 120 с, потолок 600 с) или в фоне. После аборта/таймаута проверь эффекты перед повтором.
- Известные грабли: `ops_edit_file` может отдать OS `ACCESS_DENIED` на writable-по-ACL файле (в
  `tasks/` и worktree; баг OPS-воркера, k3992/k1848) — не править ACL и не ретраить циклом; один
  fallback — нативный `edit` из SDK или `ops_write_file` полной записью по ревизии. Подробности и
  каркасы — `references/ptc.md`.

## Инструменты плагина в гейтах

Источник правды гейтов — store `.dsh/orchestrator.db` (SQLite, схема v5), а не JSON доски:
`.dsh-kanban.json` — архив и формат импорта/экспорта (`board_export`/`board_import`; импорт
по умолчанию dry-run, запись только с `confirm`). Store один на корень проекта (worktree
сводится к главному checkout). Панель `@local/dsh-orchestrator` читает тот же store через
`/api/orchestrator/*`, её мутации идут теми же `card_*`-инструментами с актором `user`:
действие панели и вызов из чата неотличимы в журнале, кроме актора. Метаданные определения
(`metadata`) — name, description, JSON-схема аргументов и `output.render`; но имена и аргументы
берутся из SDK шага.

| Семейство | Инструменты | Что закрывает гейт |
|---|---|---|
| Доска | `orchestrator_status`, `card_find`, `card_show`, `card_create`, `card_change`, `card_comment`, `card_ack`, `card_move`, `card_status`, `card_attach`, `card_detach` | колонка и статус карточки, комментарии-обязательства, перенос в Done (`confirm`) |
| Эпики | `epic_children`, `epic_stack`, `epic_reorder` | уникальный `orderNo`, контракт параллельности детей |
| Флоу | `flow_event`, `stage_report`, `review_verdict`, `test_verdict` | checks этапа, owner-решение, вердикты ревью и тестов |
| Поток | `spawn_request`, `agent_status`, `agent_ping` | слоты пула, живой/завис/мёртв, пинг без модели |
| Пул | `pool_show`, `pool_change`, `model_catalog` | состав и занятость пула, регистрация модели в профиле DSH |
| Настройки | `setting_show`, `setting_change`, `setting_propose` | свитч прав: владелец всегда, оркестратор по `ownerInstruction` и `automation.leadCanChangeSettings`, агент только предлагает |
| Метрики | `metric_show`, `log_tail` | агрегаты store за окно и хвост журнала по курсору |
| Релизы | `release_create`, `release_scope`, `release_show`, `release_checks`, `release_push`, `release_block`, `release_cancel` | скоуп закреплён, проверки, push/PR/merge (`confirm`), блокировка и отмена |
| CI | `ci_status`, `check_run` | статус ветки/ПР через GitProvider; сохранённые проверки релиза и stage-события карточки |
| Обслуживание | `backup_create`, `backup_restore`, `prune_run` | снимок store, восстановление копии (только владелец, `confirm`, в `target`), ретенция журналов (`confirm`) |
| Эксперименты | `experiment_list`, `experiment_start`, `experiment_stop` | A/B-петля настроек и её статусы |
| Соул | `soul_show`, `soul_insert`, `soul_set`, `soul_restore` | текст роли, вставки оркестратора, версии и откат |

Процесс без модели: фоновый тик (`tick.intervalSec`, по умолчанию 60 с) сверяет доску и замеры,
пишет live-status, следит за TTL, хвостом пуша, напоминаниями и ротацией журналов; решение
о спавне, интеграция срезов, релизные проверки, наблюдение CI, метрики и prune — сервисы хоста.
Модель читает их результат (`orchestrator_status`, `agent_status`, `ci_status`, `metric_show`,
`log_tail`, `check_run`), а не вызывает механику.

## Диагностика процесса
```bash
node scripts/iterations.mjs        # дубли и разрывы номеров итераций
node scripts/hypotheses.mjs        # что движется, буксует, мёртво
node scripts/metrics-report.mjs    # агрегат по карточке и куда бить циклу
node scripts/drift.mjs             # все расхождения источников правды
node scripts/feedback-verify.mjs   # советы агентов, уже исправленные в коде
node scripts/tools-map.mjs --check # каждый скрипт описан в AGENTS.md
node scripts/dashboard.mjs --write # пересобрать docs/dashboard.md
node scripts/card-context.mjs --card <id>  # история карточки, файлы, k-id
node scripts/tick-report.mjs       # тик-отчёт 9 разделов из источников правды
node scripts/process-settings.mjs  # все настройки процесса разом
node scripts/guard-api.mjs --measure --strict  # API-фасад guard
```

## Данные
- Писать в походах можно только в полигон 37 «AGENT TEST»; походы владельца 1 и 2 — чтение.
- После проверок: `node scripts/polygon.mjs --reset` → эталон (0 чеков, 0 отметок, 1 приём).

## Чтение вывода: хвосты, а не полотно (владелец 13.12.2026)

- Сначала `tail`/`grep` по выводу, а не полный лог:
  `git log -3 --oneline`, `mvn … | grep -E "Tests run:|BUILD" | tail -3`, `node scripts/guard.mjs | head -10`.
- Большие отчёты (mvn, eslint json, диффы) оставляй в файле и бери оттуда только цифры и номера строк.
- В контекст оркестратора попадает только сводка; полотно читает сабагент или оно лежит в `tmp/`.
- Исключение: когда нужна причинно-следственная связь (разбор падения) - читай нужный фрагмент целиком, а не хвост.

## Пул по максимуму (владелец 13.12.2026)

**Пул по максимуму:** свободный слот при работе в Todo не держим - сразу поднимаем следующий поток (лимит - размер пула). Простой слота допустим ТОЛЬКО когда подходящей карточки физически нет (Todo пуст или все blocked) - причина пишется одной строкой. «Пул занят», «жду ревью», «жду CI» простоем не считаются: на них поднимается следующий поток или CI-резерв.
Проверяется guard-правилом простоя: Todo>0 и кодеров меньше пула - замечание.
