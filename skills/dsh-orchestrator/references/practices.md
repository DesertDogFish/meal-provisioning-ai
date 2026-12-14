# 12 практик: что перенесено в режим и что нет

Срез 13.12.2026. Статус по каждой практике: **перенесено** (есть процедура + носитель в DSH),
**перенесено частично** (процедура есть, автоматики/UI нет), **не переносится** (носителя в DSH нет,
есть замена с причиной). Проверка полноты: `scripts/check.mjs` требует 12 строк и статус у каждой.

| # | Практика прошлого чата | Носитель в режиме | Статус |
|---|---|---|---|
| 1 | Канбан — единственный вход: нет карточки = нет задачи; у карточки файл задачи | `kanban_*`/`scripts/kanban.mjs`, правило в `SKILL.md` §12 п.1 | перенесено |
| 2 | Флоу по режимам, порядок план → апрув → код → отчёт → тесты | `scripts/flow.mjs` | перенесено |
| 3 | Guard и spawn-guard до старта агента | `scripts/guard.mjs`, `scripts/spawn-guard.mjs` | перенесено |
| 4 | Dispatch только через `dispatch.mjs`; бриф из `brief.mjs`, задание из файла | `scripts/brief.mjs` + `scripts/dispatch.mjs` | перенесено |
| 5 | Пул (3 кодера + 1 ревьюер, модели слотов); worktree всем; общий стенд под замком | `scripts/process-config.json` (pool), `scripts/worktree.mjs`, `scripts/stand-lock.mjs` | перенесено |
| 6 | Не больше пула карточек в работе; ревью-первым, если Review переполнен | `spawn-guard` + `scripts/process-config.json` (workers) | перенесено |
| 7 | `iteration-close`: метрика + мини-ретро + гипотеза; каждые 5 итераций большое ретро | `scripts/iteration-close.mjs` | перенесено |
| 8 | Ревью отдельным потоком с числами; автор себя не ревьюит; весь новый функционал через ревьюера; вердикт в `tasks/reviews.jsonl` | `subagent`/`send_message` + `scripts/review-record.mjs` | перенесено |
| 9 | Отчёт числами (R6): без прогона нет «зелено» | правило + проверка в `flow.mjs report` | перенесено |
| 10 | Данные владельца только чтение; полигон 37 для тестовых изменений | правило + `scripts/polygon.mjs` | перенесено |
| 11 | Дашборд и журналы: `docs/dashboard.md`, метрики, ретро, цикл улучшений | `scripts/dashboard.mjs --write` + журналы | перенесено частично |
| 12 | Передача оркестратора: состояние из доски/git/guard, а не из памяти чата | `references/session-start.md` | перенесено |

## Подробно по практикам

### 1. Канбан — единственный вход
- Карточка = единица работы; файл задачи `tasks/<имя>.md` — содержание, карточка — статус и обсуждение.
- Инструменты доски приоритетны; CLI `node scripts/kanban.mjs` только когда инструментов нет
  (headless), после CLI при живой панели её надо перезагрузить.
- Файл доски руками не править никогда: один писатель `scripts/lib/board.mjs`.
- Без доски совсем: статус в шапке `tasks/*.md` (`Status: READY/IN_PROGRESS/DONE`), для владельца —
  «Заметки» с пометкой `[BOARD]`.

### 2. Флоу по режимам
`node scripts/flow.mjs start --card <id> --agent <имя>` сам выбирает режим по карточке:
`lite` (P3/один файл), `quick` (очевидный баг, RED→GREEN), `micro` (1–2 файла, без плана/апрува),
`full` (крупное/рискованное: план → апрув → код → отчёт → тесты). Дальше:
`plan --file`, `approve`, `report --file`, `tests --file`, `review`, `status`.
Состояние флоу: `tmp/flow/<card>.json` (рабочий журнал, не коммитится).

### 3. Guard и spawn-guard
- `node scripts/guard.mjs` — мягкий: печатает нарушения и команду починки. `--strict` — exit 1
  (так в CI и pre-commit хуке).
- `node scripts/spawn-guard.mjs --agent <имя> --card <id> --brief <файл>` — запрет запуска.
- Красный гейт → выполнить строку `починить:`; обход = нарушение.

### 4. Dispatch
`node scripts/brief.mjs --card <id> --agent <имя>` собирает бриф с обязательным инжектом и
скилами по типу карточки. Задание пишется в файл. Затем:
`node scripts/dispatch.mjs --agent <имя> --card <id> --brief tmp/brief-<имя>.md --task <файл>`.
Он прогоняет spawn-guard ДО отправки, печатает сообщение и пишет `tmp/dispatch-<имя>.json`.
Прямой `send_message` в обход dispatch запрещён.

### 5. Пул и worktree
- Пул и лимиты воркеров — в отслеживаемом `scripts/process-config.json`: раздел `pool` (`size`,
  `members`, `models`, `reviewer`, `approvedBy`, `date`, `worktreePolicy`, `midSessionChange`),
  раздел `workers` (`processWipLimit`, `reviewWipLimit`, `reviewFirst`). `tmp/` — только рантайм.
- Worktree каждому кодеру: `node scripts/worktree.mjs add <имя>` → `../wt-<имя>` + junction
  `node_modules` + копия `.env`.
- Общий стенд: `node scripts/stand-lock.mjs acquire --owner <имя> [--reason e2e]`,
  `release --owner <имя>`, `status`; TTL 30 минут.
- Состав пула посреди сессии меняется только с разрешения владельца.

### 6. Одна In Progress, ревью-первым
- spawn-guard блокирует второго кодера сверх пула и нового кодера, когда в Review больше
  `reviewWipLimit` (по умолчанию 2; настройка в `scripts/process-config.json` → `workers`).
- Ревьюер — третий слот, он стартует всегда (в т.ч. на карточке в Review без approve).

### 7. iteration-close
`node scripts/iteration-close.mjs --card <id> --t-code <мин> --retro "…" \
  [--observation "…" | --new-hypothesis "…" --prediction "…"] \
  [--t-review N | --review-na "причина"] [--files N] [--lines N] [--rounds N] [--gates N] [--model …] [--kind …] \
  [--auto-scan] [--stages-na "причина"]`
пишет метрику и мини-ретро, каждые 5 итераций требует `--big-retro`, в конце гоняет
`guard --strict` и откатывает записи, если тот не чист. Обязательный минимум полей проверяется
до записей; files/lines, t-review/rounds, gates/model и flakes собираются из журналов
(`--auto-scan`, `tasks/reviews.jsonl`, stage `gates` + `start`, `e2e/flakes.json`).
Оценка итерации = время × объём.

### 8. Ревью отдельным потоком
- **Весь новый функционал идёт через независимого ревьюера** (правило владельца 14.12.2026): новая функциональность не закрывается без approve ревьюера с записью в `tasks/reviews.jsonl`; автор кода себя не ревьюит.
- Автор кода не ревьюит себя. Ревьюер получает бриф по формату `skills/subagent-brief.md`:
  5–7 заявлений автора, каждое проверяется действием и числом.
- Вердикт: `node scripts/review-record.mjs --card <id> --reviewer <имя> --verdict approve|block \
  --notes "…" --commit <sha>` → строка в `tasks/reviews.jsonl`.
- После approve: `node scripts/flow.mjs review --card <id>` (сверяет commit).

### 9. Отчёт числами
- «Готово/зелено/прошло» только с числами из реального прогона; флейки — долей.
- `flow.mjs report` не принимает отчёт без чисел; «не применимо»/«не проверял» с причиной обязательны.

### 10. Данные владельца
- Писать можно только в полигон 37 «AGENT TEST»; походы владельца 1 и 2 — строго чтение.
- После проверок: `node scripts/polygon.mjs --reset` → эталон (0 чеков, 0 отметок, 1 приём).
- Другой поход для проверки — создать `AGENT TEST — <что>` и удалить после.

### 11. Дашборд и журналы
- `docs/dashboard.md` пересобирается из журналов и доски: `node scripts/dashboard.mjs --write`
  (`--print` — только показать).
- Журналы: `tasks/metrics-log.md`, `tasks/retro-log.md`, `tasks/improvement-cycle.md`,
  `tasks/metrics-raw.jsonl` (сырые замеры `agent-timer`).
- Диагностика: `iterations.mjs`, `hypotheses.mjs`, `metrics-report.mjs`, `drift.mjs`, `feedback-verify.mjs`.

### 12. Передача оркестратора
Новая сессия не наследует память чата. Состояние восстанавливается по источникам правды
(доска → файл задачи → git → guard/drift → журналы), чеклист — `session-start.md`.
При завершении сессии итог пишется в карточку (комментарий) и файл задачи, чтобы следующая
сессия не зависела от переписки.

## Не переносится (с причиной)

| Что | Почему | Замена в режиме |
|---|---|---|
| Автокоммит принятого | Золотое правило 1: коммит только по прямой просьбе владельца | Коммит остаётся явным решением владельца после приёмки |
| Полинг каждые 5 минут | Агент не живёт между шагами, «ждать 5 минут» нечего | `schedule_create` для напоминания; состояние читается из доски на старте |
| Память чата как состояние | Новая DSH-сессия не видит прошлую переписку как контекст | Доска/git/guard/журналы (практика 12) |
| Живая панель дашборда в сайдбаре | Это UI-плагин dsh-market, а не часть режима | Генератор `dashboard.mjs --write` + `docs/dashboard.md` |
