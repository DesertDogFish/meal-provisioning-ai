# STATUS: оркестратор как плагин DSH

Снимок: 2026-12-19 15:39 MSK (12:39 UTC) · эпик k4618. Источники: `orchestrator_status` (store `.dsh/orchestrator.db`), `pool_show`, `guard_check`, `ci_status`, живой реестр инструментов. Доска живая: числа ниже — снимок на момент, а не постоянные.

## Коротко
- **Cutover store завершён** (18.12): в `.dsh/orchestrator.db` маркер `migration.complete = true`, `migration.at = 2026-12-18T16:08:10.820Z`, `migration.counts = {cards: 219, comments: 101, measurements: 52}`. Store — источник правды, `.dsh-kanban.json` — только импорт/экспорт.
- **Store** (schema v10, `SCHEMA_VERSION = 10`, `PRAGMA user_version` = 10): **325 карточек**, 8 колонок; 3731 событие, 194 комментария, 148 замеров, 12 агентов, 43 настройки, 5 версий Соула, 1 релиз (`legacy-2026-12`, done), 1052 receipt'а; `iterations` — 8 строк. Остальные перенесённые журналы пока пусты (`retros`, `hypotheses`, `theories`, `experiment_journal`, `ci_status`, `notifications`, `briefs`) — перенос файловых журналов в store в Todo (k5887).
- **Доска**: Triage 0 / Todo 8 / In Progress 4 / Review 0 / Testing 0 / Pre-release 0 / Done 8 / Archive 305.
- **Пул**: 2 модели × 2 воркера, все 4 слота заняты (`busy` 2/2 и 2/2, `free` 0).
- **Инструменты**: 59 — 58 определений `SPECS` (`dsh-orchestrator/lib/tools/registry.mjs:350`) + `orchestrator_status` (`dsh-orchestrator/index.js:119`).
- **DDL**: единственный источник — `dsh-orchestrator/lib/store/schema.sql`; O.1 спеки ссылается на него и не дублирует DDL (k5886).

## В работе (In Progress 4)
| карточка | что | агент | модель |
|---|---|---|---|
| k5877 | Настройки процесса: store — единственный источник | coder-1s | sub/subq-savant-1.4 |
| k5879 | Тесты бандла: найти и починить зависание npm test | coder-2s | sub/subq-savant-1.4 |
| k5886 | Спека и STATUS: schema v10 vs O.1 v6; schema.sql — единственный DDL | coder-2d-7 | opencode-go/deepseek-v4.1-flash |
| k5891 | Метрики недостоверны: ручной agent-timer без stage-отчётов, выдуманные t-code/t-review | coder-1d-3 | opencode-go/deepseek-v4.1-flash |

## Todo (8)
- k5882 — Экран Метрики и Настройки: проверить на живых данных после рестарта и доделать пустые блоки.
- k5887 — Файловые журналы процесса → store (метрики, ретро, гипотезы, CI-статус, ревью).
- k5892 — EPIC: Рекурсивное улучшение — авто-сигналы → инжект/карточки/практики → эффект → чистка мёртвого.
- k5893 — Сигналы улучшения: авто-наблюдения из событий store.
- k5894 — Жизненный цикл улучшения: кандидат → один путь → эффект → авто-архив.
- k5895 — Инжект в бриф и карточку: активные правила по условию, лимит, без мёртвых.
- k5896 — Старый груз: гипотезы/теории/практики — архив, живой инжект только из доказанного.
- k5897 — Панель: экран улучшений — сигналы, кандидаты, активный инжект, эффект, архив.

## Пул
- Ветка цикла: `dev` (`pool.branch`).
- `sub/subq-savant-1.4`: count 2, maxWorkers 2, supportsImages false, busy 2, free 0.
- `opencode-go/deepseek-v4.1-flash`: count 2, maxWorkers 2, supportsImages true, busy 2, free 0.

## Гейты и проверки
- `guard_check`: 37 проверок passed, **1 проблема** — `дрейф: мёртвых стартов без finish: 2` (полный отчёт: `node scripts/drift.mjs`; там же «открытые замеры: живых 2, мёртвых стартов 2»).
- `ci_status` по ветке `dev`: `unknown` — «статус ветки dev ещё не введён владельцем или оркестратором»; успешный CI на HEAD не подтверждён.
- Локальная очередь (`tasks/local-queue.jsonl`): последняя запись — `open` от 2026-12-16 22:00 UTC (причина «CI красный: E2E shared stand (k3450)»); записи о закрытии нет.
- `spec-drift` (k5886): элементов 144, расхождений 1; O.1 DDL 0 из 2, O.2 1 из 66 (`soul_remove`, k5824), настройки 0 из 76; отчёт — `docs/spec-drift.md`.

## Решения
- Канонический UI режима — `dsh-orchestrator/client.js`, собирается из `dsh-orchestrator/client-src/`; `provisions/orchestrator-panel-app/` — макет-эталон, не рантайм (k5885).
- DDL не дублируется: единственный источник формы таблиц — `dsh-orchestrator/lib/store/schema.sql`; O.1 спеки — ссылка + список таблиц/версий (k5886).

## Осталось / риски
- `guard_check` красный по дрейфу: 2 мёртвых старта без `finish` в замерах — разобрать и закрыть.
- Файловые журналы процесса ещё не полностью в store: `retros`, `hypotheses`, `theories`, `experiment_journal`, `ci_status` в store пусты (k5887 в Todo).
- CI по `dev` не подтверждён (`ci_status` = unknown), локальная очередь не закрыта.
- `soul_remove` — единственное оставшееся расхождение spec-drift (вид живёт в коде вне O.2 с причиной k5824; дополнение O.2 отдельной карточкой).
