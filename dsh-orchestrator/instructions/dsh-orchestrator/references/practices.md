# Практики оркестратора: базовые 12 + новые 13–25

Срез 13.12.2026, обновлено 16.12.2026. Статус по каждой практике: **перенесено** (есть
процедура + носитель в DSH), **перенесено частично** (процедура есть, автоматики/UI нет),
**не переносится** (носителя в DSH нет, есть замена с причиной). Проверка полноты:
`scripts/check.mjs` требует все строки практик со статусом и раздел «Не переносится».

## Базовые 12 практик

| # | Практика прошлого чата | Носитель в режиме | Статус |
|---|---|---|---|
| 1 | Канбан — единственный вход: нет карточки = нет задачи; у карточки файл задачи; Status — производный от колонки (k4156) | `card_*`/`scripts/kanban.mjs`, `kanban status --apply`, правило в `SKILL.md` | перенесено |
| 2 | Флоу по режимам, порядок план → апрув → код → отчёт → тесты; апрув плана даёт оркестратор | `scripts/flow.mjs`, `skills/orchestrator.md` | перенесено |
| 3 | Guard и spawn-guard до старта агента | `scripts/guard.mjs`, `scripts/guard-api.mjs`, `scripts/spawn-guard.mjs` | перенесено |
| 4 | Dispatch только через `dispatch.mjs`; бриф из `brief.mjs`, задание из файла; замер открывает spawn (ручной таймер не нужен), `spawn-ack` после живого субагента | `scripts/brief.mjs` + `scripts/dispatch.mjs` + `scripts/spawn-ack.mjs` | перенесено |
| 5 | Пул моделей с количествами; worktree всем; read-only снимок ревью; общий стенд под замком | `scripts/process-config.json` (pool), `pool_show`, `worktree.mjs`, `review-checkout.mjs`, `stand-lock.mjs` | перенесено |
| 6 | Не больше пула карточек в работе; ревью-первым, если Review переполнен | `spawn-guard` + `scripts/process-config.json` (workers), `lib/local-queue.mjs` | перенесено |
| 7 | `iteration-close`: метрика + мини-ретро + гипотеза; каждые 5 итераций большое ретро; теории в `theories.jsonl` | `scripts/iteration-close.mjs`, `scripts/agent-timer.mjs`, `scripts/theories.mjs` | перенесено |
| 8 | Ревью отдельным потоком с числами; автор себя не ревьюит; весь новый функционал и правки гейтов через ревьюера; вердикт в `tasks/reviews.jsonl` | `subagent`/`send_message` + `review-checkout.mjs` + `review-record.mjs` + `review_verdict` | перенесено |
| 9 | Отчёт числами (R6): без прогона нет «зелено» | правило + проверка в `flow.mjs report` | перенесено |
| 10 | Данные владельца только чтение; полигон 37 для тестовых изменений | правило + `scripts/polygon.mjs` | перенесено |
| 11 | Дашборд и журналы: `docs/dashboard.md`, метрики, ретро, цикл улучшений; практики — циклический файл | `scripts/dashboard.mjs --write`, журналы, `metric_show`/`log_tail`, `docs/practices.md`, `practices.mjs` | перенесено |
| 12 | Передача оркестратора: состояние из доски/git/guard, а не из памяти чата | `references/session-start.md` | перенесено |

## Новые практики (15–16.12.2026)

| # | Практика | Носитель в режиме | Статус |
|---|---|---|---|
| 13 | Пул = модели с количествами (`models: [{model,count,supportsImages}]`): штука модели = 1 кодер + 1 ревьюер; сейчас 1×савант + 2×flash = 3+3; UI-карточки только моделям с картинками; пул по максимуму | `scripts/process-config.json` → pool, `scripts/process-settings.mjs`, `pool_show`/`pool_change`/`model_catalog`, `spawn-guard` | перенесено |
| 14 | Цикл среза: коммит в worktree → ревью по коммиту в read-only снимке → мерж оркестратором → снос worktree/lease → тесты → Done по локальной приёмке (пуш и CI отдельно) | `scripts/slice.mjs`, `review-checkout.mjs`, `integrate.mjs`, `review-record.mjs` | перенесено |
| 15 | Worktree-дисциплина: sync первым шагом, свежий worktree на запуск, lease, `cwd` субагента = worktree, строка «Изоляция: worktree …» в брифе | `scripts/worktree.mjs`, `scripts/worktree-lease.mjs`, `brief.mjs`, `dispatch.mjs` | перенесено |
| 16 | Пуш и CI как ворота: тесты перед пушем, запрет пуша при красном CI, `ci-red` первым слотом, «красный» = любой job не success, pre-push гейт | `scripts/ci-status.mjs`, `scripts/ci-local.mjs`, `scripts/install-hooks.mjs` | перенесено |
| 17 | Гейты закрытия, локальная очередь, CI-резерв: `guard --closing-card` + `--closing-iteration`, k4004 (недопушенный main), очередь и резерв | `guard.mjs`, `lib/local-queue.mjs`, `lib/ci-reserve.mjs`, `integrate.mjs` | перенесено |
| 18 | Штатные обязанности оркестратора: апрув плана, коммит/пуш/мерж/закрытие в цикле среза — без отдельного разрешения; вне цикла — только по просьбе владельца | `skills/orchestrator.md`, `AGENTS.md`, `flow.mjs` | перенесено |
| 19 | Status задачи — производный от колонки доски: пишет `kanban.mjs status --apply`, помеченную строку не править руками | `scripts/kanban.mjs`, `scripts/lib/board.mjs`, `guard.mjs` | перенесено |
| 20 | Настройки процесса и долги — только штатными командами: `process-config.json`, `process-settings.mjs`, `guard-api.mjs`, `waivers.mjs`, `rotate-journal.mjs`, `hypotheses.mjs verdict` | скрипты проекта, `setting_*`, `backup_*`, `prune_run` | перенесено |
| 21 | Практики и теории: кандидат в `docs/practices.md` с доказательством, `promote-all` на интеграции, окно кандидата; теория → check с числами → ровно один путь (карточка/инжект/практики) | `docs/practices.md`, `scripts/practices.mjs`, `scripts/theories.mjs`, `tasks/theories.jsonl` | перенесено |
| 22 | Замеры и обрыв: замер открывает `spawn_request`/`spawn_assigned` (ручной `agent-timer start` идемпотентен и не нужен); стоп = пауза, закрытие по Done; обязательные поля `iteration-close` + автосбор; молчаливый обрыв — пинг того же агента до 10 неответов; оценка C1–C5 в каждом ответе | `agent-timer.mjs`, `iteration-close.mjs`, `dispatch.mjs`, `spawn-ack.mjs`, `stage_report`, `agent_status` | перенесено |
| 23 | Независимое ревью функционала и гейтов: пороги `reviewMinPriority`/`reviewMinLines`/`reviewSince`, UI-ревью моделью с картинками, 5–7 заявлений автора с числами | `process-config.json` → pool.review*, `review-record.mjs`, `review_verdict`/`test_verdict`, `tasks/reviews.jsonl` | перенесено |
| 24 | Гигиена оркестратора: Conventional Commits с одним k-id, явные пути (не `git add -A`), не гонять backend-тесты без правок backend, хвосты логов, тик-отчёт 9 разделов, данные владельца | правило + `tick-report.mjs`, `polygon.mjs` | перенесено |
| 25 | PTC-режим: только `run_code` напрямую, батчинг независимых read-only вызовов через `Promise.all` с компактным возвратом; мутации последовательно; `timeoutMs`/фон для долгих команд; известные грабли OPS (`ops_edit_file` `ACCESS_DENIED`) и безопасный fallback | `references/ptc.md`, `tool-executor-ptc` + `run_code` | перенесено |

## Подробно по базовым практикам

### 1. Канбан — единственный вход
- Карточка = единица работы; файл задачи `tasks/<имя>.md` — содержание, карточка — статус и обсуждение.
- Инструменты доски (`card_*`, `epic_*`, `board_export`/`board_import`, сводка
  `orchestrator_status`) приоритетны; CLI `node scripts/kanban.mjs` только когда инструментов
  нет (headless), после CLI при живой панели её надо перезагрузить.
- Источник правды — store `.dsh/orchestrator.db` (SQLite, схема v5); `.dsh-kanban.json`
  — архив и формат импорта/экспорта, в рантайме не читается. Файл доски руками не править
  никогда: для легаси-формата один писатель `scripts/lib/board.mjs`, store меняется только
  инструментами.
- Статус в шапке файла задачи — производное от колонки (k4156):`node scripts/kanban.mjs status --apply`
  пишет строку с пометкой «генерируется, не править руками». Помеченную строку руками не менять;
  непомеченный `Status:` считается ручным и сверяется с колонкой.
- Без доски совсем: статус в шапке `tasks/*.md`, для владельца — «Заметки» с `[BOARD]`.

### 2. Флоу по режимам
`node scripts/flow.mjs start --card <id> --agent <имя>` сам выбирает режим по карточке:
`lite` (P3/один файл), `quick` (очевидный баг, RED→GREEN), `micro` (1–2 файла, без плана/апрува),
`full` (крупное/рискованное: план → апрув → код → отчёт → тесты). Дальше:
`plan --file`, `approve`, `report --file`, `tests --file`, `review`, `status`.
**Апрув плана выдаёт оркестратор**, проверив план по требованиям `flow.mjs`; вне scope — сначала
вопрос владельцу. Состояние флоу: `tmp/flow/<card>.json`.

### 3. Guard и spawn-guard
- `node scripts/guard-api.mjs --measure --strict` — API-фасад: проблемы, бюджеты, nextActions,
  настройки; `guard.mjs --json` — то же ядро в JSON; `guard.mjs --strict` — exit 1 (CI, pre-commit).
- `node scripts/spawn-guard.mjs --agent <имя> --card <id> --brief <файл>` — запрет запуска.
- `node scripts/process-settings.mjs --key <ключ>` — значение настройки с источником.
- Красный гейт → выполнить строку `починить:`/`nextActions`; обход = нарушение.

### 4. Dispatch
`node scripts/brief.mjs --card <id> --agent <имя>` собирает бриф с обязательным инжектом и
скилами по типу карточки. Задание пишется в файл. Замер работы открывает сам спавн
(`spawn_request`/`spawn_assigned`) с моделью из пула — ручной `agent-timer start` не нужен. Затем:
`node scripts/dispatch.mjs --agent <имя> --card <id> --brief tmp/brief-<имя>.md --task <файл>`.
Он прогоняет spawn-guard ДО отправки и пишет `tmp/dispatch-<имя>.json`. После отправки — реальный
субагент (с `cwd` = его worktree), проверка `list_agents`, `node scripts/spawn-ack.mjs`.
Прямой `send_message` в обход dispatch запрещён; dispatch без живого сабагента — задание в пустоту.

### 5. Пул и worktree
- Пул и лимиты — в отслеживаемом `scripts/process-config.json`: `pool` (`models` с количествами и
  `supportsImages`, `branch`, `reviewRequiredForUi`, `uiCardsOnlyForImageModels`, `reviewMinPriority`,
  `reviewMinLines`, `reviewSince`, `approvedBy`, `worktreePolicy`), `workers` (`processWipLimit`,
  `reviewWipLimit`, `reviewFirst`), `gates` (`unpushedMainMinutes`). `tmp/` — только рантайм.
- Штука модели = 1 кодер + 1 ревьюер; `1 × A + 2 × B = 3 кодера + 3 ревьюера`.
  Занятость считается по моделям активных замеров, имя агента — метка.
- Worktree каждому кодеру: `node scripts/worktree.mjs add <имя>`, первый шаг в дереве —
  `node scripts/worktree.mjs sync <имя>`; lease — `node scripts/worktree-lease.mjs acquire`,
  снос — `remove <имя>`; упавший worktree не переиспользовать.
- Фактический пул store: `pool_show`; смена одной модели — `pool_change` (оркестратору с
  `ownerInstruction`), каталог моделей профиля DSH — `model_catalog`.
- Общий стенд: `node scripts/stand-lock.mjs acquire --owner <имя> [--reason e2e]`,
  `release --owner <имя>`, `status`; TTL 30 минут.
- Состав пула посреди сессии меняется только с разрешения владельца.

### 6. Лимит пула, ревью-первым
- spawn-guard блокирует старт сверх объявленного на модель и нового кодера, когда в Review больше
  `reviewWipLimit` (сейчас 3; настройка в `scripts/process-config.json` → `workers`).
- Ревьюер — отдельный слот (по модели пула), стартует на Review-карточке без approve.
- Локальная очередь (`node scripts/lib/local-queue.mjs open --reason "…"`) снимает `reviewWipLimit`;
  выход — по свежему зелёному CI (`close`).
- Пока в работе нет ни одной продуктовой карточки, старты починки CI/гейтов (`ci-red`) не
  ограничиваются флейк-гейтом, лимитом пула и `processWipLimit` (k3576).

### 7. iteration-close и теории
`node scripts/iteration-close.mjs --card <id> --t-code <мин> --retro "…" \\
  [--observation "…" | --new-hypothesis "…" --prediction "…"] \\
  [--t-review N | --review-na "причина"] [--files N] [--lines N] [--rounds N] [--gates N] [--model …] [--kind …] \\
  [--auto-scan] [--stages-na "причина"]`
пишет метрику и мини-ретро, каждые 5 итераций требует `--big-retro`, в конце гоняет
`guard --strict` и откатывает записи, если тот не чист. Обязательный минимум полей проверяется
до записей; files/lines, t-review/rounds, gates/model и flakes собираются из журналов.
Теория из отчёта: `theories.mjs add --card <id> --agent <имя> --report <файл>` → `check` с числами →
`route --path card|inject|practices` (ровно один путь) → `theories.mjs gate`.
Оценка итерации = время × объём.

### 8. Ревью отдельным потоком
- **Весь новый функционал и правки гейтов** проходят через независимого ревьюера с записью approve
  в `tasks/reviews.jsonl`; автор кода себя не ревьюит.
- Ревью идёт по коммиту в read-only снимке:
  `review-checkout.mjs create --card <id> --commit <sha> --reviewer <имя> --from <worktree кодера>`;
  ревьюер не кодит — читает, проверяет, выносит вердикт.
- Вердикт потока: `review_verdict` (approve|block, numbers, notes), тесты — `test_verdict`.
- Запись процесса: `node scripts/review-record.mjs --card <id> --reviewer <имя> --verdict approve|block \\
  --notes "…" --commit <sha> --review-dir <снимок>` → строка в `tasks/reviews.jsonl`.
- После approve: `node scripts/flow.mjs review --card <id>` (сверяет commit).
- UI-срезы (код и ревью) — только модель с `supportsImages`; пороги ревью — `reviewMinPriority: high`,
  `reviewMinLines: 10`, `reviewSince`.

### 9. Отчёт числами
- «Готово/зелено/прошло» только с числами из реального прогона; флейки — долей.
- `flow.mjs report` не принимает отчёт без чисел; «не применимо»/«не проверял» с причиной обязательны.

### 10. Данные владельца
- Писать можно только в полигон 37 «AGENT TEST»; походы владельца 1 и 2 — строго чтение.
- После проверок: `node scripts/polygon.mjs --reset` → эталон (0 чеков, 0 отметок, 1 приём).
- Другой поход для проверки — создать `AGENT TEST — <что>` и удалить после.

### 11. Дашборд, журналы, практики и долги
- `docs/dashboard.md` пересобирается из журналов и доски: `node scripts/dashboard.mjs --write`.
- Журналы: `tasks/metrics-log.md`, `tasks/retro-log.md`, `tasks/improvement-cycle.md`,
  `tasks/metrics-raw.jsonl` (сырые замеры `agent-timer`); числа из store за окно — `metric_show`,
  хвост журнала событий — `log_tail`.
- Практики — циклический файл `docs/practices.md` (бюджет 60 активных / 18 КБ): кодер дописывает
  кандидата с доказательством, интеграция `integrate.mjs` зовёт `practices.mjs promote-all` и
  коммитит `chore(<card>): promote practices`; кандидат старше окна `practicesCandidateWindow`
  (1 итерация) — красный guard.
- Вайверы — `node scripts/waivers.mjs list --expiring 14 | renew | resolve | add`;
  ротация журналов — `node scripts/rotate-journal.mjs --file tasks/retro-log.md [--apply]`;
  вердикты гипотез — `node scripts/hypotheses.mjs verdict <H> --status … --evidence "…"`.
  Ручная правка этих файлов — обход.
- Диагностика: `iterations.mjs`, `hypotheses.mjs`, `metrics-report.mjs`, `drift.mjs`,
  `feedback-verify.mjs`, `tools-map.mjs --check`, `guard-api.mjs`.

### 12. Передача оркестратора
Новая сессия не наследует память чата. Состояние восстанавливается по источникам правды
(доска → файл задачи → git → guard/drift/process-settings → журналы), чеклист — `session-start.md`.
При завершении сессии итог пишется в карточку (комментарий) и файл задачи, чтобы следующая
сессия не зависела от переписки.

## Подробно по новым практикам

### 13. Пул моделей с количествами
- `scripts/process-config.json` → `pool.models`: `{model, count, supportsImages}`.
  Сейчас: `sub/subq-savant-1.4` ×1 (без картинок) + `opencode-go/deepseek-v4.1-flash` ×2 (картинки).
  Штука модели = 1 кодер + 1 ревьюер этой модели; сумма count = слоты кодеров и ревьюеров.
- Занятость считается по моделям активных замеров (`agent-timer`), имя агента — метка; модель вне
  пула или сверх count отклоняется spawn-guard с подсказкой «свободен слот на <модель>».
- UI-карточки (кодинг и ревью) — только моделям с `supportsImages: true`; если таких в пуле нет —
  любому слоту. Слот с картинками не держать пустым, пока есть UI-карточки.
- Инструменты пула: `pool_show` (count/maxWorkers/busy/free/status), `pool_change` (одна
  модель; оркестратору нужен `ownerInstruction`), `model_catalog` (каталог профиля DSH).
- Пул по максимуму: свободный слот при готовых карточках не держим; простой допустим только при
  объективном отсутствии подходящей карточки (строка обоснования в ретро/карточке).
- Пул встал (CI красный / пул кончился) → CI-резерв: `node scripts/lib/ci-reserve.mjs open --card <id>
  --reason "…"`; после зелёного CI — `close`.

### 14. Цикл среза
1. Кодер в своём worktree синхронизирует дерево (`worktree.mjs sync`) и коммитит срез до Review.
2. Ревьюер проверяет коммит в read-only снимке (`review-checkout.mjs create`), не кодит.
3. Отклонено → карточка обратно в In Progress тому же кодеру; пока идёт ревью, кодер ждёт.
4. Принято → оркестратор мержит в `pool.branch` (`integrate.mjs` / `slice.mjs merge`), сносит
   worktree и lease.
5. Тесты затронутой стороны перед пушем (оркестратор после мержа): `npm run test` для `src/**`,
   полный `mvn test` для `backend/**`; числа в карточку.
6. Пуш (Git for Windows: `"/d/Program Files/Git/cmd/git.exe" -C <repo> push origin main`) и CI идут
   отдельно: Done закрывается по локальной приёмке, не дожидаясь их. Целевые тесты среза — в main
   сразу после merge; живые кодеры после merge ребейзят/мержат main в свои ветки.
- Автоматика шагов — `scripts/slice.mjs` (`commit`, `finish`, `snapshot`, `review`, `merge`, `done`, `run`).

### 15. Worktree-дисциплина
- Под каждый запуск — свежий worktree от текущего main; worktree упавшего кодера не переиспользовать.
- Первый шаг кодера — `node scripts/worktree.mjs sync <имя>` (fetch + merge origin/main).
- Субагент запускается с `cwd` = его worktree: OPS-инструменты пишут в корень workspace сессии, при
  `cwd` = main правки в worktree получают `ACCESS_DENIED`.
- В брифе — строка «Изоляция: worktree <путь>» (пишет оркестратор; `brief.mjs` её не генерирует).
- Lease — `node scripts/worktree-lease.mjs acquire/...`; живой lease после Done ловит guard.

### 16. Пуш и CI как ворота
- Пуш при красном CI запрещён (правило владельца 16.12.2026): пока последний прогон по
  `pool.branch` красный — не пушим; все кодеры бросаются на фикс CI (`ci-red`, первый слот пула),
  накопленное заливается вместе с фиксом. Починка бюджетных гейтов (dep/lint/dup/coverage) —
  тоже `ci-red` и при красном CI разрешена.
- «Красный» = хоть один job не success (`failure`, `cancelled`, `timed_out`), а не только
  conclusion всего прогона. Статус: `node scripts/ci-status.mjs` → store `ci_status` (sha + jobs;
  нужен `GH_TOKEN`/`GITHUB_TOKEN`). Статус от другого sha не блокирует, но и зелёным не считается.
- Pre-push и хуки: `scripts/install-hooks.mjs` ставит `pre-commit` (guard --strict),
  `commit-msg` (Conventional Commits), `pre-push` (`check-coverage-include`, `ci-local.mjs`,
  `guard --strict --ci`). `--no-verify` — только аварийно с причиной и планом в файле задачи.
- `node scripts/ci-local.mjs` — локальный прогон того, что CI проверит после отправки.
- Заголовок коммита: `type(scope): описание`, scope — один k-id, ≤100 символов.

### 17. Гейты закрытия, локальная очередь, CI-резерв
- Закрытие карточки считается только полным `guard --closing-card <id> --closing-iteration <n>`
  (его делает `iteration-close.mjs`); голый `--closing-card` — красный.
- Done закрывается по локальной приёмке (принятый результат + запись итерации), без ожидания
  пуша и зелёного CI; worktree после Done ловится по живому lease.
- Ворота k4004: `guard` красный, если `pool.branch` впереди `origin/<branch>` дольше
  `gates.unpushedMainMinutes` (сейчас 30) или содержит незапушенные approve-коммиты.
- `integrate.mjs` не мержит срез при свежем красном CI на main (кроме `ci-red`-карточек).
- Внешний блокер (нет пуша/CI) → `node scripts/lib/local-queue.mjs open --reason "…"`
  (`tasks/local-queue.jsonl`) снимает `reviewWipLimit`; выход по свежему зелёному CI — `close`.

### 18. Штатные обязанности оркестратора
- В цикле среза оркестратор сам апрувит план, коммитит/мержит принятое, коммитит закрытие
  карточки и пушит — это штатная работа, а не отдельный запрос владельца.
- Вне цикла среза золотое правило 1 AGENTS.md действует: коммит — только по прямой просьбе владельца.
- Коммит и файл задачи: untracked файл задачи при закоммиченной карточке ловит guard — файл задачи
  и доска коммитятся вместе (явными путями).

### 19. Status — производный от колонки
- Состояние ведёт доска; строка `Status:` в файле задачи — история.
- `node scripts/kanban.mjs status --apply` пишет её с пометкой «(генерируется, не править руками)».
- Помеченную строку не править руками; непомеченный Status — ручной, guard сверяет его с колонкой.

### 20. Настройки процесса и долги — только штатными командами
- Настройки: `scripts/process-config.json` (pool, workers, gates); значения —
  `node scripts/process-settings.mjs --key <ключ>` / `--json`. `tmp/` — эфемерный рантайм;
  legacy `tmp/coder-pool.json` / `tmp/worker-settings.json` читаются только как фолбэк.
- Вайверы: `node scripts/waivers.mjs list --expiring 14 | renew "<rule:id>" --until … --reason "…" |
  resolve "<rule:id>" | add …`. Просроченный вайвер снова блокирует.
- Журналы: `node scripts/rotate-journal.mjs --file tasks/retro-log.md --apply`; после —
  `iterations.mjs --check` и `guard-api.mjs`.
- Гипотезы: `node scripts/hypotheses.mjs verdict <H> --status подтверждена|опровергнута|снята|ожидает-ci
  --evidence "…"`. Ручная правка `waivers.jsonl` и журналов — обход.
- Настройки store: `setting_show`; `setting_change` (владелец всегда, оркестратор по
  `ownerInstruction` и `automation.leadCanChangeSettings`), `setting_propose` (значение не меняет).
  Обслуживание store: `backup_create`/`backup_restore` (восстановление только владельцу, `confirm`,
  копия в `target`), `prune_run` (confirm); JSON доски —
  `board_export`/`board_import` (импорт dry-run по умолчанию).

### 21. Практики и теории
- `docs/practices.md` — циклический файл, бюджет 60 активных записей / 18 КБ. Жизненный цикл:
  кандидат с доказательством → `integrate.mjs` после мержа вызывает `practices.mjs promote-all`
  и коммитит `chore(<card>): promote practices` → вытеснение избытка в архив.
  Кандидат старше `practicesCandidateWindow` (1 итерация) — красный guard.
- Теории: `node scripts/theories.mjs add --card <id> --agent <имя> --report <файл>` (наблюдал: нет
  не пишется); `check --id T-… --status проверяется` → вердикт с числами `подтверждена|опровергнута
  --evidence "…"` → `route --path card|inject|practices --reason "…"` (ровно один путь); `gate`.
  Подтверждённая без пути — красный guard; опровергнутая не даёт ни карточки, ни бюджета.

### 22. Замеры, отчёт итерации, обрыв агента
- Замер открывает `spawn_request`/`spawn_assigned` ДО spawn-guard (модель из пула, оценка из
  карточки); ручной `agent-timer start` не нужен, а если позван — идемпотентен (тот же замер).
  Этапы `stage`; стоп агента = пауза (`finish` закрывает сегмент), закрытие замера — по Done
  карточки. Дубли открытых замеров сводятся штатно: `agent-timer collapse [--card <id>] [--dry-run]`.
- `iteration-close` требует `t-code`, `t-review` (или `--review-na "<причина>"`), `files`, `lines`,
  `rounds`, `gates`, `model`, `kind`; что можно — собирается само (`--auto-scan`, `reviews.jsonl`,
  stage `gates` + `start`, `e2e/flakes.json`); нет этапов — `--stages-na "<причина>"`.
- Молчаливый обрыв агента: сначала пинг того же агента на продолжение (до 10 неответов или лимита
  фреймворка); замер не закрывать и нового не спавнить; нового — только после лимита с причиной.
- Этапы замера докладываются `stage_report` (stage, sec или timestamps, summary); живой статус
  агента читается `agent_status`, пинг готовит `agent_ping`, поток просится `spawn_request`
  (решает сервис; idle — не ошибка).
- Оценка времени сообщается в каждом ответе: сложность C1–C5, калиброванные минуты, после
  закрытия — факт, ошибка в минутах и %.

### 23. Независимое ревью функционала и гейтов
- Весь новый функционал и все правки гейтов (`guard.mjs`, `spawn-guard.mjs`, `iteration-close.mjs`,
  `flow.mjs`, `mode-guard.mjs`) проходят независимое ревью с approve в `tasks/reviews.jsonl`.
- Автор кода себя не ревьюит; ревьюер работает по read-only снимку коммита и не кодит.
- Бриф ревьюера — по `skills/subagent-brief.md`: 5–7 заявлений автора, каждое проверяется
  действием и числом. Пороги: `reviewRequiredForUi`, `reviewMinPriority: high`, `reviewMinLines: 10`,
  `reviewSince`. UI-ревизия — моделью с `supportsImages`.
- Вердикт потока фиксируют `review_verdict` и `test_verdict` (approve|block, numbers, notes).
- Approve без целого снимка или от того, кто стартовал кодером по карточке, отклоняется механически.

### 24. Гигиена оркестратора
- Conventional Commits: `type(scope): описание`, type ∈ {feat, fix, refactor, test, docs, chore, ci, perf},
  scope — один k-id, ≤100; проверка `scripts/check-commit-msg.mjs`.
- Только явные пути, никогда `git add -A`; чужие незакоммиченные файлы не трогать. Пуш — после
  каждой задачи через Git for Windows; при красном CI — не пушить.
- Не запускать backend-тесты, если backend не правили; логи читать хвостами
  (`git log -3 --oneline`, `mvn … | grep -E "Tests run:|BUILD" | tail -3`); большие отчёты — в файл,
  в контекст только сводка.
- Тик-отчёт (раз в 3 минуты): `node scripts/tick-report.mjs`, 9 обязательных разделов (задачи в
  работе, последняя итерация, ретро, практики, k, снесённые worktree, гипотезы, следующая задача, пул).
- Данные: полигон 37 «AGENT TEST», походы владельца 1 и 2 — только чтение; после проверок эталон.
- Окружение Windows: Maven через `cmd.exe /c "mvn …"`; `.env` подхватывать явно; Docker проверять
  (`docker info`), ждать подъём до минуты; стенд проверять пробой порта, а не «на глаз».

### 25. PTC-режим (run_code)
- В пресете действует `tool-executor-ptc`: напрямую вызывается только `run_code`, остальные
  инструменты — `await tools.<имя>(args)` внутри программы (имя с дефисом — `tools["имя"]`);
  набор имён и сигнатур берётся из SDK текущего шага (`ops_*` в ops-пресетах, официальные
  `pwsh`/`bash`/`read`/`write`/`edit` в оркестраторском стандартном составе).
- Когда быстрее и экономит токены: несколько независимых read-only проверок (доска + guard-api +
  drift + process-settings + git, пачка файлов, карточка + журналы) одним `run_code` с
  `Promise.all`; наружу возвращать/печатать только компактную сводку (числа, пути, хвосты).
  Механические обходы — циклом внутри программы. Не батчить зависимые шаги, решения/approval,
  визуальные проверки (картинка приходит после завершения программы), долгие операции и
  параллельные мутации; мутации — последовательно.
- Надёжность: только `return`/`print` попадает в контекст; ошибки независимых вызовов —
  `try/catch`/`Promise.allSettled` (`ToolCallError` с `toolName`/`message`); Node-таймаут 120 с по
  умолчанию (потолок 600 с, лимит ~2048 вызовов при 120 с) — для `mvn test`/e2e/долгого guard
  ставить `timeoutMs` или запускать в фоне; после аборта/таймаута проверять эффекты перед явным
  повтором; не держать состояние между `run_code`; отсутствующий ops-API грузить через
  `ops_discover_tools` на следующий шаг, а не в том же вызове.
- Грабли: `ops_edit_file` может вернуть `ACCESS_DENIED` (`os error 5`) на файле, writable по ACL,
  при `danger-full-access` (в `tasks/` и worktree; баг OPS-воркера, k3992, ранее k1848). Не править
  ACL и не ретраить циклом: проверить `effectState`, затем один fallback — нативный `edit` из SDK
  или `ops_write_file` полной записью по актуальной ревизии; ошибку — в отчёт. Подробности,
  каркасы и таблица грабель — `references/ptc.md`.
- `workflow` — только по явной просьбе владельца о workflow/большой многoагентной оркестрации;
  обычная итерация — dispatch + `subagent`/`send_message`.

## Не переносится (с причиной)

| Что | Почему | Замена в режиме |
|---|---|---|
| Автокоммит вне цикла среза | Золотое правило 1 AGENTS.md: вне цикла среза коммит только по прямой просьбе владельца | В цикле среза коммит/пуш/мерж — штатная работа оркестратора (практика 18); вне цикла — явное решение владельца |
| Полинг каждые 5 минут | Агент не живёт между шагами, «ждать 5 минут» нечего | `schedule_create` для напоминания; тик-отчёт `tick-report.mjs`; состояние читается из доски на старте |
| Память чата как состояние | Новая DSH-сессия не видит прошлую переписку как контекст | Доска/git/guard/журналы (практика 12) |
| Живая панель дашборда в сайдбаре | Это UI-плагин dsh-market, а не часть режима | Генератор `dashboard.mjs --write` + `docs/dashboard.md` |
