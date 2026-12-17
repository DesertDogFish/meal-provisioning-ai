# SPEC: оркестратор как плагин DSH со своим режимом

Status: READY (генерируется, не править руками)
Created: 2026-12-17 · версия 3.0 (полная спецификация, пишется секциями)
Карточка: k4618 · C5 (срезом не берётся, только дочерние C2-C3)
Источники: PROCESS-NOTES (D:/Study/Code/meal-provisioning-notes), ответы владельца 1-29; docs/grill-research.md; docs/recursive-improvement.md; docs/worker-distribution.md; UI-SPEC.md; AGENTS.md и skills проекта.

Пометки: **[TBD]** - заглушка, информации нет; **[РЕШЕНО]** - решение владельца; **[МОЁ]** - решил оркестратор; **[ПРАКТИКА]** - правило проекта.

---

# Оглавление

1. Назначение, границы, не-цели
2. Принципы и практики
3. Глоссарий
4. Роли участников
5. Архитектура
6. Модель данных
7. Store API
8. Движок флоу
9. Flow-runner
10. События и сообщения потоков
11. Доска
12. Релизы
13. Пул и агенты
14. Метрики
15. Экспериментальная петля
16. Инструменты оркестратора
17. UI
18. Декомпозиция и приёмка срезов
19. Критерии готовности процессов
20. Риски и заглушки
21. Журнал решений

---

# 1. Назначение, границы, не-цели

## 1.1 Назначение
Плагин DSH, который ведёт процесс разработки: доска, флоу карточек, пул агентов, замеры, метрики, релизы, улучшение процесса. Оркестратор - сессия-лидер, которая принимает решения на границах этапов; плагин исполняет механику.

## 1.2 Границы
- Внутри: ядро процесса (доска, карточки, флоу, пул, метрики, релизы, настройки, панель).
- Снаружи: сам код проекта (его пишут воркеры), внешние CI/Git-провайдеры (через интерфейс), дизайн-инструменты (поздняя интеграция).

## 1.3 Не-цели (v1)
- Не заменять Git и GitHub Actions: только вызывать и читать статусы.
- Не быть продуктовым приложением meal-provisioning - правила проекта подключаются конфигом.
- Не делать интеграцию с дизайн-плагинами в ядре - это отдельная подсистема «позже» [РЕШЕНО].
- Не заниматься удалённым доступом к панели в v1 - только заложить абстракцию [РЕШЕНО].
- Не переносить H-машину и старые журналы как есть - целевой механизм экспериментальная петля [РЕШЕНО].

---

# 2. Принципы и практики

| # | Принцип | Что значит на деле | Статус |
|---|---|---|---|
| P1 | Под будущий стейт | текущий стейт - база, с которой уходим; каждый срез отвечает «шаг к целевому или подпорка legacy?»; подпорка - названный долг с карточкой на снос | [РЕШЕНО] |
| P2 | Один владелец данных | SQLite единственный писатель; CLI - тонкие клиенты store; панель DSH-доски отключается | [РЕШЕНО] |
| P3 | Данные вместо ветвлений | флоу, типы, проверки, пресеты - конфиг и таблицы, а не if в коде | [МОЁ] |
| P4 | Валидация на входе | схемы конфига при загрузке, sec > 0, границы ротации по целым записям; ошибка сразу с текстом | [МОЁ] |
| P5 | Спавн решает сервис | решение о запуске агента - код по данным БД (очередь, лимиты, занятость, TTL, бюджет ошибок); модель только просит | [РЕШЕНО] |
| P6 | Модель - содержательное, DSH - механика | хуки, фоновые сервисы, структурные события; в промпт только релевантное | [РЕШЕНО] |
| P7 | Карточка - единственный вход | задача живёт в карточке; файлы tasks/*.md уходят | [РЕШЕНО] |
| P8 | Не утверждать без прогона | «зелено/прошло» только с числами; иначе «не проверял» | [ПРАКТИКА] |
| P9 | Фикстуры копируют транзитивные импорты | падение в чужом тесте - долг инфраструктуры, а не среды | [ПРАКТИКА] |
| P10 | Хвост важнее среднего | p85/p95, MTTR, а не только медиана | [МОЁ] |
| P11 | Одно правило - один владелец | не дублировать правила в guard, iteration-close, dispatch: общий lib | [ПРАКТИКА] |
| P12 | Разделение ролей | автор не ревьюит; ревьюер - код, тестировщик - поведение | [РЕШЕНО] |
| P13 | Числа вместо оценки на глаз | замер этапов, LOO, bootstrap; «на глаз» только с пометкой | [ПРАКТИКА] |
| P14 | Обратимость | снимок перед миграцией, откат при красном guard, no force без причины | [ПРАКТИКА] |
| P15 | Маленькие срезы | один срез = одно поведение + тест; эпик - только дочерними C2-C3 | [ПРАКТИКА] |

---

# 3. Глоссарий

| Термин | Значение |
|---|---|
| Карточка | Единица работы: id k####, заголовок, тип, статус, поля, комментарии, вложения |
| Эпик | Карточка с дочерними; C5, в работу не берётся целиком |
| Дочерняя | Карточка с parent; имеет ордер; может иметь prev/next |
| Срез | Один законченный кусок работы, сдаваемый кодером |
| Поток | Запущенный агент, работающий над карточкой |
| Пул | Набор моделей с количествами: count (штуки) и maxWorkers (потолок кодеров) |
| Слот | Единица мощности: штука модели = кодер + ревьюер |
| Замер | Запись времени работы агента по карточке с этапами |
| Итерация | Закрытый цикл с метрикой и ретро |
| Pre-release | Колонка-отстойник релиза: всё смержено, идут финальные проверки перед пушем |
| Release | Релиз как сущность: ветки, скоуп, ПР, блокировки |
| Режим доски | «Канбан» (поток) или «Релиз» (работа партией) |
| Горшочек | Народное имя рычага «Приём из Triage: открыт/закрыт» |
| Скоуп закреплён | Todo и In Progress пусты, всё в Pre-release |
| Внимание (attention) | Тип этапа: owner (нужно решение оркестратора) или auto (двигается сам) |
| Решение | true/false от оркестратора на owner-этапе: принять или вернуть |
| Версия правил | Идентификатор набора правил на момент события (для A/B и атрибуции) |
| Микрособытие | Единица наблюдения (прогон, отказ, возврат, переход), а не карточка |
| Экспериментальная петля | Механизм улучшения: A/B правила, bootstrap, откат |
| Suspended | Карточка приостановлена: этап её не берёт; причина manual или release-block |
| Стоп-кнопка | Рычаг: этапы не берут новые карточки в работу |
| ПР | Pull request из ветки релиза в целевую ветку |
| Dev-CI / Main-CI | Проверки после пуша в dev и проверки ПР перед мержем в main |

---

# 4. Роли участников

## 4.1 Владелец (DesertDogFish)
Ставит цели и правила, принимает продуктовые решения, нажимает финальные кнопки (пуш/ПР в ручном режиме), может менять настройки и состав пула. Не отвлекается на рутину (разбор и оценку делает оркестратор) [РЕШЕНО].

## 4.2 Оркестратор (lead)
- Разбирает карточки в Triage: оценка C1-C5 по skills/estimation.md, декомпозиция эпиков, ордер дочерних.
- На owner-этапах отдаёт решение true/false, на auto не вмешивается (или переключает тумблер «ручной режим»).
- Держит пул по максимуму, распределяет слоты, следит за релизом, решает конфликты и красный CI.
- Отчитывается в чат: что происходит, что решил, числа.
- Не видит свой контекст и статистику - поэтому решения о спавне принимает сервис, не он [РЕШЕНО].

## 4.3 Кодер (worker)
Пишет код в своём worktree, коммитит в свою ветку, сдаёт сообщением ready_for_accept с числами и артефактами, пишет stage-записи. Сам себя не ревьюит. На full-флоу тесты не пишет.

## 4.4 Ревьюер (worker)
Смотрит код: дифф, архитектуру, риск, читаемость. Тесты не пишет. Даёт вердикт approve/reject через review-record с evidence.

## 4.5 Тестировщик (worker, только full)
Пишет тесты, проверяет спеку против реализации, матрица/попарное, достаточность покрытия, A/B, нагрузку. Решает ок/не ок, может вернуть кодеру.

## 4.6 Сервис (плагин)
Исполняет механику: переходы, замеры, события, проверки, спавн по данным, метрики, уведомления.

---

# 5. Архитектура

## 5.1 Слои и зависимости

    ┌─────────────────────────────────────────────────────────────┐
    │ preset «режим оркестратора» (включает плагин в сессии)      │
    ├─────────────────────────────────────────────────────────────┤
    │ client-плагин: панель (доска, карточка, метрики, журнал,    │
    │   настройки, уведомления) - React/TS                          │
    ├─────────────────────────────────────────────────────────────┤
    │ инструменты плагина (tools.*)   │  PTC-песочница (runProgram) │
    ├───────────────────────────────┴─────────────────────────────┤
    │ сервисы: tick · guard · pool · metrics · experiments ·       │
    │   release                                                    │
    ├─────────────────────────────────────────────────────────────┤
    │ flow-runner (событие + store)  ←  flow-engine (чистые)       │
    ├─────────────────────────────────────────────────────────────┤
    │ store (repository API)                                       │
    ├─────────────────────────────────────────────────────────────┤
    │ SQLite (.dsh/orchestrator.db, WAL)                            │
    └─────────────────────────────────────────────────────────────┘

Правила зависимостей:
- flow-engine не знает ни про store, ни про DSH - чистая логика.
- flow-runner знает flow-engine и store, не знает про UI и DSH.
- сервисы знают store/flow-runner, не знают про React.
- tools - тонкая обёртка над сервисами; никакой бизнес-логики.
- client-плагин общается только через tools (никакого прямого SQL).

## 5.2 Потоки данных

**Цикл карточки:**
1. Владелец/оркестратор создаёт карточку в Triage (через панель или чат).
2. Оркестратор разбирает (оценка, дети) - состояние пишется в store.
3. Владелец/оркестратор переносит в Todo (или сервис при режиме Канбан и открытом приёме).
4. Сервис выбирает карточку по данным (очередь, лимиты, модели) и запускает агента (спавн по данным, не по модели).
5. Агент работает, пишет stage-события, коммитит в свою ветку, посылает ready_for_accept.
6. flow-runner применяет событие: auto-этап → переход сам; owner-этап → ждёт решения оркестратора (true/false).
7. Принять → Testing/Pre-release; вернуть → назад с комментарием.
8. В Pre-release скоуп закрепляется; релизные проверки; пуш; ПР; CI; Done.

**Обратная связь (метрики):** каждое событие пишется с карточкой, агентом, моделью и версией правил → метрики считаются из журнала, а не из пересказа.

## 5.3 Жизненный цикл агента
- Создан (spawn) → работает по карточке → сдал срез → idle.
- Переиспользование: та же карточка/этап - продолжаем; новая карточка, смена роли, грязный контекст или TTL 60 мин - пересоздаём (worktree переиспользуется: release lease → acquire новому → sync) [РЕШЕНО].
- Смерть агента (failed/unavailable) - событие agent_fail; задание пересоздаётся новым именем, состояние на диске (коммиты, отчёт) не теряется.

## 5.4 Жизненный цикл карточки
Triage → Todo → In Progress → Review → Testing → Pre-release → Done → Archive.
Боковые состояния: suspended (manual/release-block), blocked (prev/next или стоп), waiting (ревью/CI/решение), failed.
Переходы - таблица флоу, а не if [МОЁ].

## 5.5 Точки расширения
- Новый тип карточки: конфиг (имя, цвет, флоу, нужен Testing).
- Новый флоу: extends пресета + переопределение.
- Новый инструмент: tools + сервис.
- Новый проект: .dsh-orchestrator.json (пул, ветки, проверки, правила).

# 6. Модель данных

## 6.1 Таблицы (DDL-эскиз)

    CREATE TABLE columns (
      id TEXT PRIMARY KEY, title TEXT NOT NULL,
      position INTEGER NOT NULL, wip_limit INTEGER
    );

    CREATE TABLE cards (
      id TEXT PRIMARY KEY,
      column_id TEXT NOT NULL REFERENCES columns(id),
      title TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'feat',
      priority TEXT DEFAULT 'P2',            -- P0..P3
      status TEXT NOT NULL DEFAULT 'waiting',-- running|suspended|blocked|waiting|done|failed
      status_reason TEXT,                   -- manual|release-block|prev|stop
      complexity INTEGER,                   -- 1..5
      estimate_min INTEGER,
      release_id TEXT,
      parent_id TEXT REFERENCES cards(id),
      prev_id TEXT REFERENCES cards(id),
      order_no INTEGER,
      note TEXT DEFAULT '',
      tags_json TEXT DEFAULT '[]',
      attachments_json TEXT DEFAULT '[]',
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL, done_at TEXT
    );

    CREATE TABLE card_comments (
      id TEXT PRIMARY KEY, card_id TEXT NOT NULL REFERENCES cards(id),
      author TEXT NOT NULL, source TEXT NOT NULL CHECK (source IN ('human','agent')),
      text TEXT NOT NULL, requires_ack INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE card_comment_acks (
      comment_id TEXT NOT NULL REFERENCES card_comments(id),
      agent TEXT NOT NULL, acked_at TEXT NOT NULL,
      PRIMARY KEY (comment_id, agent)
    );

    CREATE TABLE events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts TEXT NOT NULL, kind TEXT NOT NULL,
      card_id TEXT, agent TEXT, model TEXT,
      payload_json TEXT NOT NULL DEFAULT '{}',
      rules_version TEXT NOT NULL
    );

    CREATE TABLE agents (
      name TEXT PRIMARY KEY, base_name TEXT NOT NULL, model TEXT NOT NULL,
      created_at TEXT NOT NULL, retired_at TEXT
    );

    CREATE TABLE measurements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      card_id TEXT NOT NULL, agent TEXT NOT NULL, model TEXT NOT NULL,
      start_ts TEXT NOT NULL, finish_ts TEXT,
      estimate_min INTEGER, complexity INTEGER,
      stages_json TEXT NOT NULL DEFAULT '{}',
      tokens_in INTEGER, tokens_out INTEGER,
      tool_calls INTEGER, retries INTEGER, rounds INTEGER
    );

    CREATE TABLE settings (
      key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at TEXT NOT NULL
    );

    CREATE TABLE experiments (   -- [TBD] схема уточняется при реализации
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, rule_id TEXT NOT NULL,
      arm_hash TEXT, started_at TEXT NOT NULL, stopped_at TEXT,
      decision TEXT, result_json TEXT
    );

## 6.2 Индексы
events(card_id, ts), events(kind, ts), measurements(card_id, start_ts), cards(column_id), cards(parent_id), cards(release_id), card_comments(card_id).

## 6.3 Миграции
- PRAGMA user_version; каждая миграция - одна транзакция; при сбое БД не остаётся полу-мигрированной (проверено в k4678).
- Добавление колонки - ALTER TABLE ADD COLUMN только для отсутствующих (PRAGMA table_info).
- Старые строки читаются с null в новых полях.

## 6.4 Лимиты и ретенция
- storage.maxDbBytes: дефолт 2 ГБ, минимум 256 МБ, warn > 10 ГБ [МОЁ, РЕШЕНО дефолт].
- prune: по времени (retention.eventsDays = 180, retention.measurementDays = 365) и по объёму (если размер > лимита); архив в tasks/archive или .dsh/archive.
- Размер считается PRAGMA page_count × page_size.

## 6.5 Секреты
- Таблица settings с ключами secret.*; значение шифруется AES-GCM ключом из окружения профиля (DSH_SECRET_KEY) или из .dsh/.secret (генерируется при первом запуске, 32 байта, git-ignore).
- Без ключа - открытый текст + предупреждение в логе и панели.
- Git-токен вводится в настройках панели (поле password), проверяется запросом к API.

## 6.6 Реестр настроек (все ключи settings)

Группы: **М** - модели и лимиты, **Д** - доступ и секреты, **К** - доска, **Ф** - флоу, **Р** - релиз, **А** - автоматизация, **У** - уведомления, **Э** - эксперименты, **Х** - хранилище, **Т** - тик, **С** - системные.

| Группа | Ключ | Дефолт | Кто меняет | Где в UI |
|---|---|---|---|---|
| М | pool.models[] { model, count, maxWorkers, supportsImages } | 1 savant + 2 flash | владелец (агент по запросу при свитче) | Настройки → Модели и лимиты |
| М | pool.branch | dev | владелец | Модели и лимиты |
| М | agents.maxSessionMinutes | 60 | владелец | Модели и лимиты |
| М | agents.maxContextTokens | 0 (выкл) | владелец | Модели и лимиты |
| М | agents.maxWorkersWarn | 12 | владелец | Модели и лимиты |
| М | pool.reviewWipLimit | 3 | владелец | Модели и лимиты |
| Д | git.token | - | владелец (секрет) | Доступ |
| Д | secretKeySource | env / .dsh/.secret | владелец | Доступ |
| К | board.columns[] { id, title, position, wipLimit } | Triage/Todo/In Progress/Review/Testing/Pre-release/Done/Archive | владелец | Доска |
| К | board.mode | kanban | владелец / оркестратор по просьбе | **на доске (рычаг)** |
| К | board.intakeOpen | true | владелец / оркестратор по просьбе | **на доске (рычаг «Приём из Triage»)** |
| К | board.doneLimit | 15 | владелец | Доска |
| К | board.archiveAfterDays | 30 | владелец | Доска |
| К | board.theme | system | владелец | Внешний вид |
| К | board.density | comfortable | владелец | Внешний вид |
| Ф | flow.presets[] | lite, standard, full | владелец | Флоу |
| Ф | flow.types[] { name, color, preset, testing } | feat, bug, process, docs, ci | владелец | Флоу |
| Ф | flow.manualMode | false (owner-этапы выкл) | владелец / оркестратор | **на доске (тумблер)** |
| Р | release.sourceBranch | dev (настройка) | владелец | Релиз и проверки |
| Р | release.branchPattern | release-{date} | владелец | Релиз и проверки |
| Р | release.targetBranch | main | владелец | Релиз и проверки |
| Р | release.checks[] { name, command, required, timeoutMin } | тесты + guard | владелец / оркестратор | Релиз и проверки |
| Р | release.ciTimeoutMin | 10 (на каждый CI-этап) | владелец | Релиз и проверки |
| Р | release.pushBy | owner | владелец | **на доске/в настройках** |
| Р | release.autoPush | false | владелец | **на доске (галка «Авто-пуш»)** |
| Р | release.autoMergePr | false | владелец | на доске (галка) |
| Р | release.blockRemindMin | 60 | владелец | Релиз и проверки |
| А | automation.autoRetry | true | владелец | Автоматизация |
| А | automation.failoverModels | false | владелец | Автоматизация |
| А | automation.sandboxWrite | full | владелец | Автоматизация |
| А | automation.agentCannotChangeSettings | true | владелец | Автоматизация (единый свитч) |
| У | notifications.events{} | только требующие действий | владелец | Уведомления |
| У | notifications.sound | click | владелец | Уведомления |
| У | notifications.volume | 0.6 | владелец | Уведомления |
| Э | experiments.painWeights{} | 1.0/0.8/0.6/0.5 | владелец / оркестратор | Настройки → Эксперименты |
| Э | experiments.maxConcurrent | 2 | владелец | Эксперименты |
| Э | experiments.nStopCards | 15 | владелец | Эксперименты |
| Э | experiments.nStopEvents | 50 | владелец | Эксперименты |
| Э | experiments.killCriterion | 0.4 | владелец | Эксперименты |
| Х | storage.maxDbBytes | 2 ГБ | владелец | Данные |
| Х | retention.eventsDays | 180 | владелец | Данные |
| Х | retention.measurementDays | 365 | владелец | Данные |
| Х | storage.pruneToMb | 1800 | владелец | Данные |
| Т | tick.intervalSec | 60 | владелец | Автоматизация |
| Т | suspended.remindMin | 120 | владелец | Автоматизация |
| С | metrics.calibrationWindow | 30 | владелец | Эксперименты |
| С | orchestration.singleOrchestrator | true | [TBD] | - |

### Что стоит проверить в UI (не забыли ли)
1. **Эксперименты** - их настройки (веса боли, n_stop, kill-критерий) пока не описаны ни на одном экране UI-SPEC: нужен подраздел «Эксперименты» в настройках с журналом экспериментов.
2. **Тик** - интервал и напоминания (suspended/release-block) не показаны в UI-SPEC: добавить в «Автоматизация».
3. **Ретенция и prune** - в UI-SPEC есть «Данные» с размером/лимитом, но нет полей retention и кнопки prune.
4. **Флоу и типы** - в UI-SPEC не описаны редактор типов карточек и пресетов (только Соул).
5. **Рычаги на доске** - режим, приём, ручной режим, авто-пуш, авто-мерж - должны быть именно на доске (владелец), а не только в настройках.
6. Свитч «агент не меняет настройки» - есть ли его тумблер в «Автоматизация» (в UI-SPEC описан косвенно через токен-раздел)?

# 7. Store API

Все функции - чистые контракты поверх SQLite; наружу отдаётся только этот API (никакого SQL).

## 7.1 cards
    list({ columnId?, releaseId?, parentId?, status?, type?, text?, limit? }): Card[]
    get(id): Card | null
    create({ title, columnId, type?, priority?, note?, parentId?, prevId?, orderNo?, complexity?, estimateMin? }): Card
    update(id, patch): Card            // title, type, priority, tags, complexity, estimateMin, note, releaseId, parentId, prevId, orderNo
    move(id, columnId, { reason }): Card
    setStatus(id, status, { reason }): Card
    addComment(cardId, { author, source, text, requiresAck }): Comment
    listComments(cardId): Comment[]
    ackComment(cardId, commentId, agent): void
    pendingAck(cardId, agent): Comment[]   // обязательные непрочитанные агентом
    children(parentId): Card[]
    attachments(id): Attachment[]
    addAttachment(id, { name, mime, size, path }): Attachment

Ошибки: CardNotFound, InvalidPatch, CycleInParent (parent не может быть потомком), OrderConflict (prev не из этого эпика).

## 7.2 events
    append({ kind, cardId?, agent?, model?, payload?, rulesVersion }): Event
    columnMove({ cardId, from, to, reason }): Event     // column_leave + column_enter одной транзакцией, общий ts
    list({ cardId?, kind?, since?, until?, limit? }): Event[]
    last(cardId, kind?): Event | null

## 7.3 agents
    upsert({ name, baseName, model }): Agent
    retire(name): void
    all(): Agent[]
    ageMinutes(name): number | null      // от первого start-замера
    byBaseName(base): Agent[]

## 7.4 measurements
    add({ cardId, agent, model, startTs, finishTs?, estimateMin?, complexity?, stages?, tokensIn?, tokensOut?, toolCalls?, retries?, rounds? }): Measurement
    list({ cardId?, agent?, model?, since?, until? }): Measurement[]
    summarize(filter): { n, medianMin, p90Min, stages }

Валидация счётчиков: целое >= 0 или null (k4678).

## 7.5 settings
    get(key): any | null
    set(key, value): void
    all(): Record<string, any>

Ключи: pool.models, pool.branch, agents.maxSessionMinutes, agents.maxContextTokens, agents.maxWorkersWarn, storage.maxDbBytes, retention.*, release.*, sandbox.write, theme, secret.*.

## 7.6 Транзакции
withTransaction(fn) - атомарно; вложенность запрещена (проверено в k4687: cannot start a transaction within a transaction). Сложные операции (columnMove, flow-переход, accept-slice) собирают несколько вызовов внутри одной транзакции.

# 8. Движок флоу

## 8.1 Контракт этапа
    {
      id: 'coding',
      column: 'c2',                 // колонка доски
      attention: 'owner',           // owner | auto
      checks: ['tests', 'guard'],   // что проверяется перед переходом
      onFail: 'back',               // back (вернуть) | block (пометить blocked)
      transitions: { accept: 'review', return: 'coding', block: 'blocked' },
      default: 'review'             // если событие не задано (только для нефинального)
    }

## 8.2 Пресеты

**lite** (Todo → кодер → Pre-release):
| Этап | Колонка | attention | Переходы |
|---|---|---|---|
| todo | c1 | auto | start → coding |
| coding | c2 | owner | accept → pre-release · return → coding · block → blocked |
| pre-release | c6 | owner | push → done |
| done | c4 | auto | - |

**standard** = lite + review:
| review | c3 | owner | accept → pre-release · return → coding |
Порядок standard: todo → coding → review → pre-release → done.

**full** = standard + testing:
| testing | c5 | owner | accept → pre-release · return → review |
Порядок full: todo → coding → review → testing → pre-release → done.

Примечание [РЕШЕНО]: пресеты по умолчанию БЕЗ owner (этапы auto); тумблер «ручной режим» включает owner. В таблицах выше owner указан как результат включённого ручного режима.

## 8.3 attention
- owner: нужен decision от оркестратора (true = accept, false = return).
- auto: переход по проверкам без участия модели.

## 8.4 Валидация (validateFlow)
Ошибки: пустой id; неизвестный этап в transition; этап без default и без transitions у нефинального; цикл без выхода (сообщение с путём цикла); дубликат id.

## 8.5 Расширение
preset('my') = { extends: 'standard', stages: { testing: {...} } } - мерж по этапу: transitions заменяется целиком, остальные поля наследуются.

# 9. Flow-runner

## 9.1 Контракт
    applyEvent({ store, cardId, event, decision, actor })
      → { ok: true, state, transition } | { ok: false, reason, state }

## 9.2 Алгоритм
1. Загрузить карточку; если нет - CardNotFound.
2. Восстановить состояние: реплей событий flow_transition от flow.start (поля from/to/event/decision/ts) [РЕАЛИЗОВАНО k4687].
3. Взять флоу по типу карточки (flowForCard) - пресет из конфига.
4. nextState(flow, state, event):
   - неизвестное событие → состояние не меняется, ok:false reason 'неизвестное событие';
   - decision undefined и этап owner → ok:false reason 'нужно решение оркестратора', без изменений;
   - decision true → переход по transitions.accept (или default);
   - decision false → переход по transitions.return (или onFail.back);
   - event block → onFail.block (status blocked).
5. Переход в одной транзакции:
   - cards.move(cardId, newColumn),
   - events.columnMove({ from, to, reason: event }),
   - events.append({ kind: 'flow_transition', payload: { from, to, event, decision, actor } }).
6. Идемпотентность: если последний flow_transition уже отражает этот переход (та же карточка, from, event) - ничего не делать, вернуть ok:true state.

## 9.3 Пример
Карточка k100 в coding (owner). Агент сдал: event = 'accept'. Без decision → отказ, карточка на месте. Оркестратор: applyEvent(decision = true) → review; записаны column_leave(c2), column_enter(c3), flow_transition(coding→review, accept, true, lead).

## 9.4 Что НЕ делает runner
- Не запускает агентов (это сервис пула).
- Не пишет ретро/метрику (это итерация).
- Не проверяет тесты сам (это checks сервиса).

# 10. События и сообщения потоков

## 10.1 Формат сообщения потока
    {
      "ts": "2026-12-17T10:00:00.000Z",
      "kind": "ready_for_accept",
      "card": "k4687",
      "agent": "coder-1m",
      "stage": "implement",          // только для kind stage
      "sec": 300,                     // только для kind stage, > 0
      "summary": "flow-runner + тесты",
      "numbers": { "passed": 17, "failed": 0 },
      "artifacts": ["tmp/report-k4687.md"],
      "reason": "..."                 // только для kind blocked
    }

## 10.2 kind
| kind | Обязательные поля | Зачем |
|---|---|---|
| started | card, agent | агент начал работу |
| stage | stage, sec (0 < sec ≤ 86400) | из чего состоят минуты |
| ready_for_accept | card, numbers, artifacts (непусто) | срез готов к приёмке |
| blocked | reason | что мешает |
| done | card | агент закончил |

## 10.3 Правила приёмки (acceptanceOf)
- accept: ready_for_accept, numbers.failed = 0, artifacts не пуст.
- return: нет numbers, failed > 0, artifacts пуст.
- escalate: blocked без reason, неизвестный kind.

## 10.4 Обязательные комментарии (requires_ack)
- Комментарий карточки с флагом; агент при старте получает непрочитанные в брифе;
- первое событие агента должно содержать read_ack по ним; без ack spawn-guard не пускает [РЕШЕНО];
- бейдж «N непрочитанных» на карточке; кто не прочитал - видно в панели.

## 10.5 Хранение
События потоков - строки events в SQLite (kind из 10.2 + служебные), а не текст в чате [РЕШЕНО: БД надёжнее и быстрее текста].

# 11. Доска

## 11.1 Колонки
Triage (c3467) · Todo (c1) · In Progress (c2) · Review (c3) · Testing (c5) · Pre-release (c6) · Done (c4) · Archive [РЕШЕНО; порядок и нейминг].

Фиксированные в v1, но код читает их из конфига (position), чтобы легко переделать.

## 11.2 Triage
- Беклог: новые карточки создаются здесь.
- Оркестратор разбирает: оценка C, декомпозиция, ордер детей, комментарий-разбор.
- В Todo само ничего не появляется: только вручную владельцем или оркестратором по запросу [РЕШЕНО].
- Приём из Triage блокируется рычагом «Приём: закрыт».

## 11.3 Режимы
- «Канбан»: непрерывный поток, карточки берутся из Todo по приоритету.
- «Релиз»: работа партией; скоуп закрепляется в Pre-release; второй релиз блокируется для релиза, но кодить в нём можно.
- Режим - свойство доски, не карточки; переключает владелец или оркестратор по просьбе [РЕШЕНО].

## 11.4 Статусы карточки
| Статус | Значение | Причина |
|---|---|---|
| running | агент работает | - |
| suspended | приостановлена | manual (кнопка, снимается) или release-block (снимается только снятием блокировки) |
| blocked | не может двигаться | prev/next или стоп
| waiting | ждёт внешнего | ревью, CI, решение
| done | завершена | -
| failed | агент упал | ошибка провайдера исчерпана и т.п.

Метка статуса кликабельна на карточке [РЕШЕНО]; running ↔ suspended по клику, кроме release-block.

## 11.5 Стоп-кнопка
- Этапы не берут новые карточки в работу; текущие этапы доделываются и передаются дальше.
- Карточки в работе получают Suspended (manual) [РЕШЕНО].
- Отличать от «стоп релиза» (блокировка мержа в Pre-release) - разные кнопки с разными именами [РЕШЕНО: последнее решение важнее раннего].

## 11.6 prev/next и ордер
- У дочерней обязателен parent; ордер нумерованный.
- prev/next - жёсткая зависимость по коду: дочерняя не стартует, пока предыдущая не закончила кодинг (ушла из In Progress); вернули предыдущую - зависимая ждёт снова [РЕШЕНО 24: но также «ждать Pre-release» - 25: ждать Pre-release. Действует последнее: ждать Pre-release].
- В релиз можно взять префикс: 1, 1-2 или весь эпик; с хвоста нельзя [РЕШЕНО].

## 11.7 Done и Archive
- Лимит Done - настройка, дефолт 15; сверх - в Archive [РЕШЕНО].
- В Done/Archive пометка релиза [РЕШЕНО].
- Done = пуш dev + dev-CI + ПР в main смержен + main-CI [РЕШЕНО].

## 11.8 DnD
Перетаскивание карточек между колонками и внутри; переходы валидируются флоу (нельзя перетащить в колонку, не разрешённую этапом) [РЕШЕНО DnD везде].

# 12. Релизы

## 12.1 Модель релиза
    Release { id, name, sourceBranch, releaseBranch, targetBranch,
              status: preparing|running|blocked|pushing|done|cancelled,
              cards: [ids], createdAt, pushedAt, prUrl }

## 12.2 Ветки
- Всё - настройки со свободным вводом: источник, ветка релиза, ветка мержа/ПР [РЕШЕНО].
- Нет ветки - создать, но только с подтверждением пользователя [РЕШЕНО].
- В этом проекте: код и пуш в dev, ПР в main [РЕШЕНО]. В другом проекте: источник dev → release-1 → таргет dev.
- Карточка привязана к релизу (release_id в модели); в UI поле не показывается - переключение релизов на доске фильтрует карточки [РЕШЕНО].
- Общие для релизов: Triage, Done, Archive; остальные колонки - в контексте релиза [РЕШЕНО].

## 12.3 Блокировки
- Одновременно релизить можно только один релиз; остальные блокируются для релиза (кодить можно) [РЕШЕНО].
- Блокировка ставится автоматически, снимается при завершении активного релиза.
- «Стоп релиза» - отдельный рычаг: запрещает новые мержи в Pre-release, чтобы стабилизировать скоуп.

## 12.4 Закрепление скоупа
Скоуп закреплён, когда Todo и In Progress пусты, все готовые карточки в Pre-release. Только после этого - релизные проверки [РЕШЕНО]. В разовом режиме «Канбан» это происходит, когда приём из Triage закрыт и очередь пуста.

## 12.5 Релизные проверки
release.checks: [{ name, command, required, timeoutMin, when }] [РЕШЕНО].
- База (всегда): полный набор тестов проекта + чистый guard.
- Проектные: e2e, паритет, полигон, стенд, миграции - настраивает оркестратор/владелец.
- Результат каждой проверки пишется событием gate_run с числами; панель показывает зелёное/красное.

## 12.6 Пуш и ПР
- Пуш в dev (ветка кода) → зелёный dev-CI → ПР (партия релиза; если нужен ПР на карточку, она одна в релизе) → зелёный main-CI на ПР → мерж (ручной: владелец; авто: оркестратор) → Done [РЕШЕНО].
- ПР в авто-режиме делает оркестратор через API с токеном; в ручном - кнопка только на пуш, ПР вручную (в идеале и на ПР кнопка) [РЕШЕНО].
- CI-таймаут: 10 мин на каждый из двух этапов, настраивается; по истечении оркестратор решает - чинить самому или поднимать фиксер-карточку [РЕШЕНО].
- Красный CI на ПР: карточки в Pre-release, чинит оркестратор [РЕШЕНО].
- Конфликты: последний работавший с кодом (при мерже релиза - оркестратор) [РЕШЕНО].

## 12.7 Отмена
Оркестратор разбирает причину; крайний случай - откат всего: карточки обратно в Triage, ветку и worktree удаляет ТОЛЬКО пользователь [РЕШЕНО].

# 13. Пул и агенты

## 13.1 Пул
    pool.models = [
      { model: 'sub/subq-savant-1.4', count: 1, maxWorkers: 1, supportsImages: false },
      { model: 'opencode-go/deepseek-v4.1-flash', count: 2, maxWorkers: 2, supportsImages: true }
    ]

- count = штуки модели (1 штука = кодер + ревьюер) [РЕШЕНО].
- maxWorkers = потолок одновременных кодеров модели (0 = только ревью), дефолт = count [РЕШЕНО].
- WIP кодеров = сумма maxWorkers [РЕШЕНО].
- MAX_POOL как константы нет: предел задаёт владелец; большая сумма → предупреждение (agents.maxWorkersWarn = 12) [РЕШЕНО].
- Занятость считается по моделям, имя агента - метка [ПРАКТИКА k3670].
- UI-карточки - модели с картинками, если есть [РЕШЕНО].

## 13.2 TTL
- agents.maxSessionMinutes = 60: при спавне новой карточки, если агент старше - пересоздать: release lease → acquire новому → worktree sync; worktree тот же [РЕШЕНО].
- agents.maxContextTokens = 0 (выкл): включается, когда runtime отдаст usage [РЕШЕНО].
- Возраст = от первого start-замера в measurements (null, если стартов нет).
- nextAgentName: coder-2d → coder-2d-2 (оригинал = жизнь 1).

## 13.3 Переиспользование
- Продолжаем того же агента, пока та же карточка и этап.
- Новый агент: смена карточки, смена роли (ревью всегда другой), грязный контекст, TTL [РЕШЕНО k4662].
- Факты: start_lag медиана 10.4 мин против работы 5.5 (n=36); 75% стартов на агентах старше 60 мин [k4662].

## 13.4 Ретраи и сбои провайдера
- classify: 429 → rate_limit, 401/403 → auth, 5xx/408/timeout → server, иначе unknown.
- Политика: 3 повтора 10/30/60 для rate_limit, auth, server.
- Смена модели: ТОЛЬКО при providers.failoverModels = true (дефолт false: модель не подменяется, поток встаёт с сообщением) [РЕШЕНО].
- События provider-error / provider-recovered в журнал; замер не закрывается; guard не краснеет [РЕАЛИЗОВАНО k4657].
- Пинок: сообщение «продолжи с места, не начинай заново» [РЕШЕНО].
- При TTL-пересоздании: закрыть всплеск, пинок в задание новой жизни, worktree переиспользовать.

## 13.5 Распределение слотов
- Между релизами: как получится, в идеале пополам [РЕШЕНО].
- Приоритет: Review/Pre-release перед новыми, ci-red первым, процессные карточки первыми (владелец: долги процесса раньше).
- Простой допустим только при отсутствии подходящей карточки - с причиной [ПРАКТИКА].
- Спавн: решает сервис по данным (очередь, лимиты, занятость, TTL, бюджет ошибок); модель только просит [РЕШЕНО].

# 14. Метрики

## 14.1 Что собираем (по этапам)
| Этап | Метрики |
|---|---|
| Запуск потока | start_lag (от решения до первого шага), время сборки брифа, размер брифа (строки/токены), модель, C, оценка, карточки у агента, возраст агента |
| Кодирование | study, implement, tests, gates, report, blocked, other; файлы и строки; tool_calls; tokens_in/out (если usage); прогоны тестов; красные→зелёные циклы; retries; падения |
| Сдача и интеграция | время от коммита до integrate; отказы integrate и причина (грязное дерево, файлы вне списка, красный CI, конфликт); время мержа dev; конфликты |
| Итерация | факт vs оценка, ошибка % и знак, k по подгруппам, rounds, gates, H-наблюдения, размер большого ретро |
| Ревью | ожидание, время ревью, вердикт, замечания, возвраты, evidence passed/failed |
| CI и пуш | время прогона, зелёный/красный, причина падения job, время до зелёного, время до пуша, размер пуша |
| Доска | время в каждой колонке, lead time, cycle time, WIP, простой слотов, откаты доски |
| Пул | слоты занято/свободно по моделям, простой и причина, очередь Todo, blocked |
| Гипотезы/теории | открытые, наблюдения, вердикты, путь подтверждённой, возраст без вердикта |
| Долги/гейты | нарушения guard по правилам, waivers (срок, причина), флейки, карантин, бюджет журналов |
| Экономика | токены/минуты на карточку, CPU и диск фоновых процессов, размер БД |

## 14.2 Лучшие практики (дополнительные)
| Метрика | Формула | Что даёт |
|---|---|---|
| Flow efficiency | активные stage-минуты / время карточки In Progress→Done | сколько карточка просто ждёт |
| Lead time p50/p85/p95 | перцентили от создания до Done | честный прогноз и хвост |
| Cycle time stability | IQR или CV cycle time | предсказуемость |
| WIP-aging | возраст карточек по колонкам, топ-3 | застрявшие до красного guard |
| Handoff count / touch time | число смен владельца карточки | цена передачи между агентами |
| Rework rate | доля срезов, вернувшихся в переделку | качество на входе |
| Escaped defects | дефекты после мержа (красный CI, откат, баг из Done) | качество проверки |
| Change failure rate (DORA) | доля пушей → красный CI/откат | стабильность доставки |
| MTTR (DORA) | от красного CI до зелёного | скорость восстановления |
| Throughput / deployment frequency | карточек в Done за день/неделю | пропускная способность |
| Queue time per stage | ожидание в Review, Testing, Pre-release | бутылочное горло |
| Review depth | замечаний на 100 строк, время до первого ревью | ревью результативное |
| Test signal quality | мутационная выживаемость по строкам среза | тесты ловят регрессии |
| Agent churn | падений/пересозданий/TTL на 10 карточек | качество брифа и среды |
| Context growth per card | размер контекста к концу | когда пересоздавать агента |

## 14.3 Где применяем
- **Эстимация**: estimate-calibration (k4595) - k по C × модель × тип × роль; факт = работа (stage без blocked); замеры с разгоном помечаются и не входят в k; иерархия доверия группа → C×модель×тип → C×модель → C → глобальный; прогноз печатает уровень доверия.
- **Регулирование потоков**: queue time, WIP-aging, flow efficiency, start_lag против работы - настройки WIP, размер среза, когда дробить задачу.
- **Улучшение**: экспериментальная петля (см. §15) - боль = частота × цена × неопределённость.

## 14.4 Отчёты
- metrics-report.mjs: секция «калибровка оценок» (n, исключённые, глобальный k, LOO, доверие групп, k по признакам).
- dashboard: секции KPI, графики, таблица последних итераций.
- agent-timer report: этапы и сбои провайдера.

# 15. Рекурсивное улучшение: механизм от начала до конца

## 15.1 Какие метрики ВЛИЯЮТ на улучшение (и почему именно они)

Влияют те, что (а) атрибутируются конкретному правилу, (б) реагируют быстро, (в) имеют числовую цену.

| Метрика | Источник | Как входит в боль | Вес по умолчанию |
|---|---|---|---|
| integrate_refusal_rate | events: integrate_refusal / integrate_attempt | число отказов × среднее время до успешной интеграции | 1.0 |
| rework_rate | events: review_return / ready_for_accept | число возвратов × среднее время переделки | 1.0 |
| guard_hits[rule] | events: guard_hit (payload.rule) | число × медиана минут починки этого правила | 1.0 |
| ci_red + MTTR | events: ci_red, ci_green | число красных × средний MTTR | 0.8 |
| agent_churn | events: agent_fail, agent_respawn | число × время перезапуска | 0.8 |
| start_lag | events: agent_assigned → первый stage | медиана × число запусков | 0.6 |
| queue_time | events: column_enter/leave | минуты ожидания × число карточек | 0.6 |
| provider_errors | events: provider_error | число × время восстановления | 0.5 |

**Не влияют на выбор рычага** (но идут в панель и планирование):
- throughput и lead time - это РЕЗУЛЬТАТ, по ним нельзя атрибутировать конкретное правило;
- tokens per card - нет usage в большинстве замеров (поле null);
- test signal quality - требует много карточек, медленно;
- flow efficiency - производная от queue time и stage.

Формула боли: pain(m) = value(m) × weight(m) × (1 + uncertainty(m)), где uncertainty = ширина CI / value.

## 15.2 Как собираются: конвейер

    событие агента/доски/CI  ──►  events.append (kind, card, agent, model, payload, rules_version)
                                          │
                                          ▼
                        агрегаты SQL за окно (30 дней, queries.mjs)
                                          │
                                          ▼
                        metric value + n + CI (bootstrap по карточкам)
                                          │
                                          ▼
                        pain(m) = value × weight × (1 + uncertainty)
                                          │
                                          ▼
                        ranking рычагов (Thompson sampling)

Все веса: settings.experiments.painWeights (меняются владельцем в настройках).

## 15.3 Что получаем на выходе механизма

Ровно четыре возможных действия (пишутся в журнал экспериментов):

| Выход | Когда | Действие в системе |
|---|---|---|
| adopt | 95% CI эффекта не пересекает 0 и в нужную сторону | флаг правила = true в конфиге + ОДИН путь результата (§15.8): карточка / инжект / практика |
| revert | CI пересекает 0 или эффект в другую сторону | флаг = false; изменение откатывается; дисперсия уходит в априор бандита |
| extend | n < n_stop | продолжаем сбор, ничего не меняем |
| set-aside | нет данных или нет рычага | запись «припарковано: причина»; вернуться при данных |

То есть на выходе - не «отчёт», а **изменённое правило в конфиге** (или отказ от изменения) с доказательством.

## 15.4 Алгоритм (шаги)

1. **Триггер**: каждые 5 итераций или вручную (кнопка в панели).
2. **Сбор**: посчитать метрики окна (§15.1) из events.
3. **Боль**: pain по каждому источнику, отсортировать.
4. **Кандидат**: для верхнего источника - рычаги из таблицы (12 штук), Thompson по P(эффект>0)×E|эффект|/стоимость; одновременно ≤ 2 эксперимента.
5. **Дизайн**: ДО старта зафиксировать решающее правило: метрика, направление, порог, n_stop (≥15 карточек или ≥50 событий на руку), кто чинит при провале. Запись в experiments.
6. **Прогон**: флаг включается для половины карточек: arm = hash(cardId + expId) % 2; события пишутся с arm и rules_version.
7. **Оценка**: при n_stop - кластерный bootstrap по КАРТОЧКАМ (не по событиям), 95% CI разницы.
8. **Решение**: adopt / revert / extend (по §15.3).
9. **Запись**: результат, априор обновлён, эксперимент закрыт.
10. **Доклад**: строка в панели и в ретро (что проверили, что решили, числа).

## 15.5 Пример прохода (с числами)

Наблюдаем за 30 дней: integrate_refusal - 12 отказов, среднее время до успешной интеграции 9 мин → боль = 108 мин-экв.
Рычаги: #7 integrate.preCheck (авто-список файлов): P(эффект>0) = 0.7, E|эффект| = 40 мин, стоимость 5 → 5.6 - лучший балл.
Правило: метрика integrate_refusal_rate; успех = снижение ≥ 50%; n_stop = 15 карточек на руку.
Через 3 дня: рука A (авто) - 4 отказа на 17 карточек; рука B (ручной список) - 9 на 16.
Bootstrap по карточкам: разница −24%, 95% CI [−41%, −6%] → 0 вне интервала → **adopt**.
Действие: integrate.autoFiles = true в конфиге; правило в инжект; эксперимент 17 закрыт «принят, эффект −24%».
Контрпример: CI [−40%, +8%] → **extend** (n мало); CI [−10%, +12%] → **revert**, дисперсия в априор.

## 15.6 Почему не все метрики влияют
- Результатные (throughput, lead time) - следствие; нельзя сказать, какое правило их изменило.
- Медленные (test signal quality) - нужны сотни карточек.
- Неатрибутируемые (tokens без usage) - нет источника.
Они остаются в панели и в планировании, но не выбирают рычаг.

## 15.8 Путь подтверждённого улучшения (три пути, как у теорий)

Подтверждённый результат не «просто уходит в инжект». Путь выбирается по природе улучшения:

| Путь | Когда | Что делаем |
|---|---|---|
| **карточка** | нужен код или настройка (новый инструмент, правка скрипта, миграция) | заводим карточку с результатом эксперимента, ссылками и числами; кодим обычным флоу |
| **инжект** | правило поведения агента (как действовать, чего избегать) | ОДНА отформатированная строка в инжект, не сырой текст отчёта |
| **практика** | привычка или чек-лист (что проверять, как сдавать) | строка в docs/practices.md |

Требования к строке инжекта (не «кривота агента»):
- одна строка, ≤ 200 символов, формат «<правило>: <что делать> (<доказательство-число>, <карточка>)»;
- переформулируется оркестратором из отчёта, а не копируется: агент пишет отчёт свободно, правило пишет оркестратор;
- проходит проверку формата (тест: длина, наличие числа и карточки-источника);
- лимит 10 строк, при переполнении вытесняется самая старая с записью в журнал.

## 15.7 Где видно
БД experiments + tasks/experiments.jsonl + секция панели: идущие (с CI), принятые (с эффектом), откаченные, бэклог по ожидаемой информации, бюджет ошибок.

# 16. Инструменты оркестратора

Контракты (имена предварительные [TBD] при реализации):

## 16.1 Доска и карточки
| Инструмент | Аргументы | Ответ | Назначение |
|---|---|---|---|
| card.find | { query?, column?, status?, agent?, model?, type?, release?, tag?, parent?, limit? } | Card[] (кратко) | найти нужную карточку из чата |
| card.get | { id } | Card + comments + events + children + attachments | прочитать всё |
| card.create | { title, column?, type?, priority?, note?, parent?, orderNo? } | Card | завести |
| card.update | { id, patch } | Card | изменить любые атрибуты |
| card.comment | { id, text, requiresAck? } | Comment | оставить комментарий |
| card.move | { id, column, reason } | Card | переставить |
| card.status | { id, status, reason? } | Card | running/suspended/blocked |
| epic.children | { parent, children: [{ title, orderNo }] } | Card[] | декомпозиция с ордером |
| epic.stack | { parent } | Card[] в ордере | посмотреть стек |

## 16.2 Флоу и релизы
| flow.event | { card, event, decision? } | { ok, state } | применить событие (owner-этап требует decision) |
| release.create | { name, sourceBranch, releaseBranch, targetBranch, cards? } | Release | создать релиз |
| release.addCards | { release, cards } | Release | набрать скоуп (префикс эпика) |
| release.push | { release, confirm } | { pushed, prUrl } | пуш/ПР (confirm обязателен) |
| release.checks | { release, run: true } | [{ name, ok, numbers }] | прогнать проверки |
| release.block | { release, blocked: true|false, reason } | Release | заморозить мержи |

## 16.3 Пул, настройки, метрики
| pool.list | {} | [{ model, count, maxWorkers, busy, free }] | состояние пула |
| pool.set | { model, count?, maxWorkers? } | Pool | только владелец (или по запросу при разрешённом свитче) |
| settings.get/set | { key, value? } | any | единый свитч: агент не меняет сам, только предлагает |
| metrics.query | { from, to, metrics } | числа | метрики из журнала |
| experiment.list/start/stop | { ruleId, note } | Experiment | экспериментальная петля |

## 16.4 Правила инструментов
- Все мутации пишут событие с actor (lead/user) и rulesVersion.
- Опасные операции (release.push, удаление ветки, prune) требуют явного confirm.
- Агент не может менять настройки: settings.set от агента отклоняется, если включён единый свитч [РЕШЕНО]; в ответ - предложение владельцу.

# 17. UI

Полная спецификация - UI-SPEC.md (рядом с ноутсами).

## 17.1 Соул ролей (владелец 17.12)
- У каждой роли (кодер, ревьюер, тестировщик, оркестратор) есть **Соул** - текст, который на старте рассказывает агенту, кто он и зачем он нужен.
- Владелец пишет и меняет Соул **через UI** (редактор markdown); оркестратор может **присоединяться** - добавлять свои вставки отдельным слоем, не перезаписывая текст владельца.
- Частично это заменяет инжект: если владелец уже описал правило в Соуле, дублировать его в инжекте не нужно.
- Сборка брифа: `Соул роли → вставки оркестратора → инжект → задание → карточка`.
- Хранение: `settings.role.soul.<role>` (текст владельца) и `settings.role.insertions.<role>` (слой оркестратора, массив {author, text, ts}), в БД.
- Единый свитч: агент не меняет Соул и вставки сам, только предлагает [РЕШЕНО].
- UI: раздел настроек «Роли и Соул»: выбор роли, две колонки (Соул владельца | вставки оркестратора с автором и временем), предпросмотр собранного брифа, история версий. Значит UI докрутить надо - да.

Сводка:
- Полная панель: Доска · Метрики · Журнал · Настройки; пул в настройках.
- Боковая: компактная доска с полным функционалом; Triage и Done/Archive выезжают; guard не отсвечивает.
- Карточка: краткая в списке, «наезд» drawer с описанием, обязательными комментариями (read_ack), вложениями (UI сейчас, бэк потом), историей.
- Цвета: полоска типа, точка критичности, обводка эпика, динамичные иконки статуса. Темы светлая/тёмная/системная.
- Фильтры по всем параметрам + быстрый поиск по полям.
- Уведомления: по умолчанию требующие действия; строка в чат + тост + настраиваемый звук.
- Инструменты оркестратора доступны из чата.

# 18. Декомпозиция и приёмка срезов

Порядок [МОЁ, storage-first]: C → A → B → D → E → F.

## 18.1 Срез C: storage
- Что: db.mjs, schema.sql, миграции, repository (cards, comments, acks, events, agents, measurements, settings, experiments), PTC-песочница, метрики-поля.
- Приёмка: миграция v1→v2 без потерь; песочница не выпускает наружу (тесты); store.test зелёный; guard чист.
- Статус: часть уже влита (k4636, k4678, k4675).

## 18.2 Срез A: инструменты
- Что: tools.* поверх store: card.find/get/create/update/comment/move/status, epic.children/stack, flow.event, settings.get (set только владелец), pool.list.
- Приёмка: каждый инструмент покрыт тестом на temp-БД; опасные операции требуют confirm; агент не может settings.set.

## 18.3 Срез B: сервис тика и guard
- Что: фоновый тик (проверки: зависшие замеры, TTL агентов, CI, пуш, релизные проверки, просроченные блокировки), guard как сервис (не CLI), авто-stage.
- Приёмка: тик не жжёт токены модели (нет вызовов LLM); проблемы пишутся в панель/журнал; простой агентов по TTL автоматический.

## 18.4 Срез D: панель
- Что: client-плагин по UI-SPEC: доска, карточка, метрики, журнал, настройки, уведомления.
- Приёмка: все экраны из чек-листа UI-SPEC; светлая и тёмная тема; DnD; фильтры; без ошибок консоли.

## 18.5 Срез E: preset режима
- Что: preset «режим оркестратора», включает плагин, инструкции поведения.
- Приёмка: в новой сессии с пресетом инструменты доступны, режим подписан.

## 18.6 Срез F: миграция CLI
- Что: старые CLI-скрипты переписаны на store или обёрнуты; старая DSH-панель доски отключена; JSON - только импорт/экспорт.
- Приёмка: нет второго писателя; guard не краснеет; история импортирована.

# 19. Критерии готовности процессов к миграции

1. Доска - один писатель, расхождений нет (P-32 закрыт структурно или правилом с предупреждением).
2. Итерация закрывается без обходов: stage-записи автоматически, ownerApprovals не нужен.
3. Снимок и evidence не требуют чистого HEAD; пуш-гейт не блокирует коммит доски.
4. Пул и имена агентов считаются честно (TTL, нормализация имён).
5. Ускорители #1-#17 живут 5 итераций подряд без ручных обходов.
6. guard-правила стабильны между итерациями (кроме решений владельца).

Проверка: 5 итераций подряд без строк «обход», «owner-ok», «stages-na», «force-reason», «no-verify» в журналах.

# 20. Риски и заглушки

## 20.1 Риски
| Риск | Вероятность | Влияние | Смягчение |
|---|---|---|---|
| DSH API отличается от предположений | высокая | среднее | проверить на старте среза C (cordis_inspect или исходники) |
| Два писателя на переходе (панель + плагин) | высокая | высокое | панель отключить, SQLite единственный писатель |
| Потеря истории доски при миграции | средняя | высокое | импорт всех карточек + снапшот БД |
| Расползание «ядра» проектной логикой | средняя | среднее | .dsh-orchestrator.json, тест «в ядре нет проектных путей» |
| Слишком сложный флоу-конфиг | средняя | среднее | один движок + данные, валидатор, минимум lite/standard |
| Тестер дублирует ревьюера | средняя | среднее | разделённые чек-листы, тестер только full |
| Пере-инженерия до стабилизации | высокая | высокое | критерии готовности процессов, 5 итераций |
| Контекст оркестратора переполняется | высокая | среднее | TTL, пересоздание, события вместо текста |

## 20.2 Заглушки [TBD]
1. Точные API DSH (tools, client slots, storage, hooks, preset) - в этой сессии проверить нельзя: нет cordis_inspect_*, исходники в app.asar не читаются по путям.
2. Итоговая схема БД и имена инструментов - при реализации среза C/A.
3. Стоимость Testing в токенах - прикидка 10-30k на C3, точный замер не сделан.
4. Фоновый тик: состав проверок и частота - срез B.
5. Экспериментальная петля: схема experiments и статистика - при реализации.
6. Формат release.checks - при реализации.
7. HTTP/MCP для удалённого доступа - абстракция заложена, реализация позже.
8. Бэкап/restore БД - команды не определены.
9. Миграция старой доски - детали импорта (схема, комменты, история) не описаны.

# 21. Журнал решений

Полный ход - PROCESS-NOTES (D:/Study/Code/meal-provisioning-notes), ответы владельца 1-29 от 17.12.2026, плюс исследования docs/.

Правило: при расхождении решений действует ПОЗДНЕЕ решение владельца [РЕШЕНО 25: «в любом вопросе более поздний ответ актуальнее»].

Основные вехи:
- 17.12: цель - плагин, универсальное ядро, SQLite, панель.
- 17.12: Release/Archive, режимы доски, статусы, события, фильтры, поля, вложения, цвета.
- 17.12: MAX_POOL отменён; prev/next ждёт Pre-release; Testing после Review; Done = пуш + dev-CI + ПР в main + main-CI.
- 17.12: обходы гасятся настройкой ownerApprovals; модель не подменяется без failoverModels.

# Приложение A. Спавн: алгоритм выбора карточки и модели по данным

Спавн решает сервис, не модель [РЕШЕНО]. Вход - только данные БД.

    function chooseNext({ store, pool, now }) {
      // 1) карточки, которые МОЖНО начинать
      const todo = store.cards.list({ columnId: 'c1' });
      const eligible = todo.filter(c =>
        !isBlocked(c) &&                          // статус не blocked
        prevSatisfied(c, store) &&                // prev в Pre-release (или нет prev)
        !hasOpenRun(c, store)                     // нет уже запущенного агента по ней
      );

      // 2) приоритет (детерминированный, не «на усмотрение модели»)
      const ranked = eligible.sort((a, b) =>
        catRank(a) - catRank(b) ||                // ci-red=0, process=1, product=2
        prioRank(a) - prioRank(b) ||              // P0..P3
        a.order_no - b.order_no ||               // ордер в эпике
        (a.created_at < b.created_at ? -1 : 1)    // старшая раньше
      );

      // 3) свободные слоты по моделям
      const free = poolModels(pool).map(m => ({
        model: m.model,
        free: m.maxWorkers - busyCoders(m.model, store),  // 0 = только ревью
        images: m.supportsImages,
      })).filter(m => m.free > 0);

      if (!free.length) return { idle: true, reason: 'все слоты заняты' };

      // 4) первая карточка + подходящая модель
      for (const card of ranked) {
        const slot = free.find(m => needsImages(card) ? m.images : true);
        if (!slot) continue;
        return { card, model: slot.model, worktree: freeWorktree(store) };
      }
      return { idle: true, reason: 'нет подходящей карточки под свободные модели' };
    }

Правила:
- UI-карточки - только модель с картинками, если она есть в пуле; иначе любая [РЕШЕНО].
- Возраст агента: если агент старше maxSessionMinutes - пересоздать в том же worktree (release lease → acquire → sync) [РЕШЕНО].
- Простой допустим только при пустом eligible или без слотов - причина пишется строкой.
- Красный CI: все кодеры на ci-red, первый слот под неё [ПРАКТИКА].

# Приложение B. Фоновый тик: что проверять

Тик - сервис плагина на внутреннем таймере (DSH scheduler), без вызовов LLM [РЕШЕНО]. Частота: 60 с (настраивается tick.intervalSec).

    tick():
      1. reconcile: карточка In Progress без открытого замера → вернуть в Todo или открыть замер;
                    открытый замер без карточки → закрыть с причиной.
      2. TTL агентов: age > maxSessionMinutes → пересоздать (новое имя, тот же worktree).
      3. CI: прочитать статус ветки (dev) и ПР; красный → событие ci_red, пометить карточки скоупа;
             восстановление → ci_green, MTTR посчитан.
      4. Пуш-хвост: dev впереди origin > gates.unpushedMainMinutes → событие push_overdue.
      5. Релиз: если скоуп закреплён и идут проверки - собрать их статусы; если проверка упала -
             событие gate_failed с числами.
      6. Блокировки: release-block старше release.blockRemindMin (60) → напомнить владельцу.
      7. Suspended вручную дольше suspended.remindMin (120) → напомнить.
      8. ПР: CI на ПР красный дольше release.ciTimeoutMin (10) → событие pr_ci_timeout.
      19. Уведомления: собрать события, требующие внимания → тост/чат/звук по настройкам.

Каждая проверка пишет событие в events (kind, payload, rules_version) и ничего не делает с моделью.
Ошибка одной проверки не валит тик: catch → событие tick_error с текстом.

# Приложение C. Sequence: путь карточки

    Владелец/оркестратор               Сервис                          Агент
    ─────────────────────────────────────────────────────────────────────────
    card.create (Triage)
       │
    Оркестратор: разбор, оценка C, декомпозиция
       └─ store.cards.update + epic.children (ордер)
       │
    card.move (Todo)  ◄── или «Приём: открыт» + режим Канбан
       │
       └────────────► chooseNext (Приложение A)
                          │ spawn-slice: brief из карточки (+ Соул роли)
                          │ agent-timer.start (замер)
                          ▼
                      subagent (coder-x)
                          │  stage-события (study/implement/tests/gates)
                          │  коммит в свою ветку
                          │  ready_for_accept (numbers, artifacts)
                          ▼
                    flow-runner.applyEvent
                       ├─ auto-этап → переход сам
                       └─ owner-этап → ждёт solution оркестратора
                                       │
    Оркестратор: decision true/false ◄──┘
       ├─ true  → store.cards.move (Review/Testing) + events.columnMove
       └─ false → вернуть кодеру с комментарием (requiresAck?)
       │
    Ревьюер/Тестер (по флоу)
       │
    Pre-release (скоуп закреплён, когда Todo и In Progress пусты)
       │  release.checks (тесты, guard, e2e, паритет)
       ├─ упало → фиксер-карточка → снова проверки
       ▼
    push dev → dev-CI → ПР в main → main-CI → merge → Done → Archive (по лимиту)

Каждый шаг пишет событие. Владелец может в любой момент: card.get, card.update, release.block, стоп-кнопка.

# Приложение D. Релизы: алгоритм

## D.1 Создание
    release.create({
      name: 'release-17.12',
      sourceBranch: settings.release.sourceBranch,   // свободный ввод, в этом проекте dev
      releaseBranch: settings.release.branchPattern, // например release-17-12 (можно ввести своё)
      targetBranch: settings.release.targetBranch     // в этом проекте main
    })
      → если ветки releaseBranch нет: спросить подтверждение → git branch releaseBranch sourceBranch
      → запись Release в БД (status: preparing)
      → событие release_created

## D.2 Набор скоупа
    release.addCards(release, [kA, kB, kC])
Правила:
- карточки только из Triage/области релиза;
- если в списке есть эпик - берётся префикс дочерних (1, 1-2 или все): добавить можно только связный префикс;
- карточка, уже взятая в другой релиз, недоступна [РЕШЕНО];
- добавление пишет release_id в карточку и событие release_add.

## D.3 Блокировка
    release.block(release, true, 'заморозили скоуп')
- Блокировка мержа в Pre-release; кодить можно [РЕШЕНО].
- Второй релиз: полностью рабочий, но релизить нельзя, пока активен первый [РЕШЕНО].
- Снимается оркестратором/владельцем или при завершении активного релиза.

## D.4 Готовность к проверкам
    scopeLocked = todoCount === 0 && inProgressCount === 0 && allReleaseCardsInPreRelease
Только тогда идут релизные проверки [РЕШЕНО].

## D.5 Проверки
    for (const check of settings.release.checks) {
      const r = run(check.command, { timeoutMin: check.timeoutMin });
      store.events.append({ kind: 'gate_run', payload: { name: check.name, ok: r.ok, numbers: r.numbers } });
    }
- База: все тесты проекта + guard. Проектные: e2e, паритет, стенд, полигон.
- Упала обязательная → событие gate_failed, карточка-фиксер в тот же релиз, повтор после фикса [РЕШЕНО].
- Можно несколько фикс-карточек параллельно [РЕШЕНО].

## D.6 Пуш и ПР
    1. git push dev                                 // проверки dev прошли
    2. wait dev-CI (timeout 10 мин)                  // красный → ci_red → чинит оркестратор/кодер
    3. create PR releaseBranch → targetBranch       // в авто - оркестратор, в ручном - кнопка
    4. wait main-CI на ПР (timeout 10 мин)           // красный → pr_ci_red → чинит оркестратор (решает сам или поднимает кодера)
    5. merge PR                                     // в ручном - владелец, в авто - оркестратор
    6. Done для всех карточек релиза [РЕШЕНО]

## D.7 Таймауты и решения
- CI timeout: release.ciTimeoutMin = 10 на каждый из двух этапов, настраивается [РЕШЕНО].
- По истечении: оркестратор решает - чинить самому, параллелить или поднять фиксер-карточку [РЕШЕНО].
- Конфликт при мерже: последний работавший с кодом; при мерже релиза - оркестратор [РЕШЕНО].

## D.8 Отмена
    release.cancel(release, reason, { confirm: true })   // только оркестратор/владелец
- Карточки обратно в Triage, release_id сброшен.
- Ветку и worktree удаляет ТОЛЬКО пользователь [РЕШЕНО].

# Приложение E. Доска: переходы и DnD

## E.1 Кто может двигать
| Кто | Как | Что разрешено |
|---|---|---|
| Сервис (flow-runner) | applyEvent | только переходы, описанные в флоу карточки |
| Оркестратор | flow.event с decision | owner-этапы, и любые переходы по флоу |
| Владелец (UI) | DnD | любые колонки; пишется событие manual_move с причиной |
| Агент | не двигает | только сообщает событие |

## E.2 DnD-валидация
    canDrop(card, targetColumn, actor):
      if (actor === 'user')   return { ok: true, event: 'manual_move' }   // владелец может всё
      if (actor === 'lead')   return { ok: isFlowTransition(card, targetColumn) || isOwnerStep(card), event: 'flow_event' }
      return { ok: false, reason: 'агент не двигает карточки' }

При недопустимом drop - карточка возвращается анимацией, тост с причиной.

## E.2 Порядок
- Внутри колонки - position (число), сортировка position затем приоритет.
- Внутри эпика - order_no (1..N), prev/next из него.
- Перетаскивание внутри колонки меняет position; в эпике - order_no (с пересчётом prev/next).

## E.3 prev/next
- Дочерняя не стартует, пока предыдущая не в Pre-release [РЕШЕНО, последнее].
- В релиз берётся связный префикс.
- При ручном переносе владельцем prev/next пересчитываются по order_no.

## E.4 События доски
column_enter, column_leave, manual_move, flow_transition, release_add, release_block, status_change, comment_ack. Каждое - строка в events с actor, payload и rules_version.

# Приложение F. Инструменты: примеры вызовов и ответов

    // найти карточки
    card.find({ query: "ретраи", status: "running" })
    → [{ id: "k4657", title: "Ретраи и сбои провайдера", column: "Review", status: "waiting", agent: "coder-2j", C: 2 }]

    // прочитать
    card.get({ id: "k4657" })
    → { id, title, type: "process", priority: "P1", complexity: 2, status: "waiting",
        agent: "coder-2j", model: "sub/subq-savant-1.4", release: null, parent: null, prev: null,
        tags: ["process"], attachments: [],
        comments: [{ id, author: "lead", text: "…", requiresAck: true, acks: ["coder-2j"] }],
        children: [], events: [{ ts, kind: "ready_for_accept", payload: { passed: 19, failed: 0 } }] }

    // изменить
    card.update({ id: "k4657", patch: { priority: "P0", tags: ["process", "ci"] } })
    → { ok: true, card, event: "card_updated" }

    // комментарий с обязательным прочтением
    card.comment({ id: "k4657", text: "Модель не подменять без failoverModels", requiresAck: true })
    → { ok: true, commentId: "c_17" }

    // переставить
    card.move({ id: "k4657", column: "Testing", reason: "нужен тестер" })
    → { ok: true, from: "Review", to: "Testing" }

    // статус
    card.status({ id: "k4657", status: "suspended", reason: "manual" })

    // эпик
    epic.children({ parent: "k4618", children: [
      { title: "storage: БД и store", orderNo: 1 },
      { title: "инструменты доски", orderNo: 2 },
      { title: "сервис тика", orderNo: 3 }
    ] })
    → [{ id: "k4700", orderNo: 1, prev: null }, { id: "k4701", orderNo: 2, prev: "k4700" }, …]

    // событие флоу
    flow.event({ card: "k4657", event: "accept", decision: true })
    → { ok: true, state: "testing", transition: { from: "coding", to: "testing" } }

    // релиз
    release.create({ name: "rel-17.12", sourceBranch: "dev", releaseBranch: "release-17-12", targetBranch: "main" })
    release.addCards({ release: "rel-17.12", cards: ["k4657", "k4687"] })
    release.block({ release: "rel-17.12", blocked: true, reason: "заморозили скоуп" })
    release.checks({ release: "rel-17.12", run: true })
    release.push({ release: "rel-17.12", confirm: true })

    // пул и настройки
    pool.list() → [{ model: "sub/subq-savant-1.4", count: 1, maxWorkers: 1, busy: 0, free: 1 }, …]
    settings.get({ key: "release.pushBy" })
    settings.set({ key: "release.pushBy", value: "owner" })   // агент - только предложение

# Приложение G. Уведомления

## G.1 События и каналы
| Событие | По умолчанию | Каналы |
|---|---|---|
| требует решения оркестратора (owner-этап) | вкл | чат + тост + звук |
| красный CI (dev или ПР) | вкл | чат + тост + звук |
| релиз готов к пушу | вкл | чат + тост + звук |
| карточка завершена | выкл | настройка |
| переход стадии | выкл | настройка |
| integrate_refusal / guard_hit | выкл | настройка |
| provider_error исчерпал повторы | вкл | чат + тост |

Правило: по умолчанию включены только требующие действия пользователя [РЕШЕНО]; остальные - в настройках.

## G.2 Как выглядит
- Чат: одна лаконичная строка с иконкой и цветом: «⚠ нужно решение: k4618 · Pre-release»; не запускает оркестратора, если ему не нужно [РЕШЕНО].
- Тост: правый низ, 360 px, иконка + заголовок + текст в 2 строки + до 2 действий (Открыть/Скрыть), авто-скрытие 6 с.
- Звук: настройка - тихий щелчок / «уву» / без звука [РЕШЕНО]; громкость.
- Центр уведомлений: колокол с бейджем, список, непрочитанные точкой.

## G.3 Дедупликация
Одно событие - одно уведомление; повтор того же (карточка, событие) в течение 10 мин - обновляет существующее, а не плодит новое.

# Приложение H. Тест-стратегия

| Уровень | Что проверяем | Где |
|---|---|---|
| unit | store-репозитории, движок флоу, runner, песочница, тик, события | scripts/lib/**/*.test.mjs |
| контракт | инструменты оркестратора: аргументы/ответы/события | scripts/lib/tools/*.test.mjs |
| интеграция | событие → runner → store (карточка двигается, события пишутся) | scripts/lib/flow-runner.test.mjs |
| миграция | старая БД v1 → v2 без потерь, старая доска → SQLite на фикстуре | scripts/lib/store/store.test.mjs |
| безопасность | песочница: побег через constructor/import/reject/лимиты | scripts/lib/store/sandbox.test.mjs |
| процесс | guard --strict, dispatch/lease/worktree, iteration-close | существующие сюиты |
| UI | макеты и панель | позже, по UI-SPEC (визуальная проверка владельцем) |

Правило: тест на каждое поведение из этой спеки, где есть код; заглушки TBD - без тестов до реализации.

# Приложение I. План внедрения (порядок работ)

    Фаза 0 (сейчас, до миграции):
      0.1 операционные долги процесса (#12-#21) - сделаны
      0.2 стабилизация: 5 итераций без ручных обходов
      0.3 ответы владельца на открытые вопросы (Release/PR/тесты) - идёт

    Фаза 1 (ядро данных, срез C):
      1.1 store + миграции + песочница + метрики-поля     [частично влито]
      1.2 PTC-слой run(program) + лимиты                    [k4675]
      1.3 инструменты карточки поверх store                 [k4709 в работе]
      1.4 бэкфилл старых журналов в SQLite                 [TBD]

    Фаза 2 (сервис, срез B):
      2.1 фоновый тик                                      [k4711 в работе]
      2.2 guard как сервис, авто-stage
      2.3 спавн по данным (chooseNext) + TTL
      2.4 экспериментальная петля (метрики -> рычаг -> A/B -> решение)

    Фаза 3 (панель, срез D):
      3.1 каркас панели + доска + фильтры
      3.2 карточка (drawer), Соул ролей                    [k4703 в работе]
      3.3 метрики + журнал + настройки + уведомления

    Фаза 4 (режим, срез E): preset «режим оркестратора», установка в профиль.

    Фаза 5 (миграция, срез F): CLI на store, старая панель отключена, JSON - только импорт/экспорт.

Зависимости: фаза 1 → 2 → 3 → 4 → 5. Внутри фаз - срезы можно параллелить по разным worktree.

# Приложение J. Ручные действия в UI и их обработка

Общая схема любого действия:

    клик/драг → оптимистичное обновление (мгновенно)
             → вызов инструмента (tools.*)
             → [валидация сервера] ok → событие в журнал → подтверждение
                                  err → откат оптимистичного + тост с причиной

| # | Действие в UI | Где | Валидация | Инструмент | Событие | Ответ UI |
|---|---|---|---|---|---|---|
| 1 | Перетащить карточку в колонку | Доска, боковая | canDrop (владелец - можно, оркестратор - только по флоу) | card_move | manual_move или flow_transition | карточка на месте, тост «перемещено» |
| 2 | Клик по метке статуса | Карточка | release-block не снимается кликом | card_status | status_change | метка running↔suspended |
| 3 | Тумблер «Режим: Канбан/Релиз» | Тулбар доски | владелец/оркестратор | settings_change (board.mode) | settings_change | бейдж режима, перерисовка колонок релиза |
| 4 | Тумблер «Приём из Triage» | Тулбар | владелец/оркестратор | settings_change (board.intakeOpen) | settings_change | иконка открыт/закрыт |
| 5 | Тумблер «Ручной режим» | Тулбар | владелец/оркестратор | settings_change (flow.manualMode) | settings_change | owner-бейджи на этапах |
| 6 | Галка «Авто-пуш» | Тулбар | владелец | settings_change (release.autoPush) | settings_change | галка, бейдж в релизе |
| 7 | Кнопка «Проверить релиз» | Pre-release | скоуп закреплён | release_checks | gate_run ×N | прогресс проверок, зелёные/красные |
| 8 | Кнопка «Залить» | Pre-release | проверки зелёные, confirm | release_push | push → pr_created | модалка подтверждения → прогресс → ссылка ПР |
| 9 | Кнопка «Заблокировать мержи» | Pre-release | - | release_block | release_block | полоса «скоуп заморожен» |
| 10 | «Создать релиз» | Модалка | ветки непустые, карточки из Triage | release_create | release_created | новый релиз в переключателе |
| 11 | Добавить карточку в релиз | Drag в релиз-зону | префикс эпика, не в другом релизе | release_add | release_add | карточка с пометкой релиза |
| 12 | Редактировать поле карточки | Drawer | по типу поля | card_update | card_updated | поле сохранено, бейдж «изменено» |
| 13 | Комментарий | Drawer | 1..2000 | card_comment | comment_added | комментарий, бейдж ack |
| 14 | Вложение | Drawer | ≤10 файлов, 5 МБ | card_attach | attachment_added | превью |
| 15 | Создать карточку | Кнопка + | title 3..120 | card_create | card_created | новая карточка в Triage |
| 16 | Эпик: создать дочерние | Drawer эпика | - | epic_children | children_added | стек с ордерами |
| 17 | Эпик: перетащить ордер | Стек | - | epic_reorder | order_changed | новый порядок, prev/next |
| 18 | Сохранить настройки | Настройки | схема ключей | settings_change | settings_change | тост «сохранено», применение на лету |
| 19 | Сохранить Соул | Настройки → Роли | непустой/лимит | soul_save | soul_saved | версия +1, предпросмотр |
| 20 | Добавить вставку оркестратора | Роли | - | soul_insert | soul_inserted | лента вставок |
| 21 | Фильтр/поиск | Доска | - | (локально) | - | мгновенная фильтрация |
| 22 | Прочитать обязательный комментарий | Drawer | - | card_ack | comment_ack | бейдж уменьшается |

Правила обработки:
- Все мутации идут через инструменты (никакого прямого fetch к файлам).
- Оптимистичное обновление откатывается при ошибке с текстом причины из ответа инструмента.
- Опасные действия (8, 9, 10, перенос в Done) - модалка подтверждения с числами («в релизе 5 карточек, пуш отправит 12 коммитов»).
- Каждое действие пишет событие с actor (user/lead), поэтому журнал полон.

# Приложение K. Инструменты оркестратора: нативный интерфейс

Цель: в режиме оркестратора инструменты выглядят как продолжение чата - простые имена, понятные аргументы, готовый ответ для отчёта, ошибка с подсказкой. Оркестратор не должен думать «как вызвать плагин».

## K.1 Принципы
1. **Один инструмент = одно намерение** (card_show - прочитать, card_change - изменить; не «do anything»).
2. **Только человеческие идентификаторы**: карточка по k-id или по поисковой строке; никаких внутренних int-id и sha в аргументах, где можно обойтись.
3. **Ответ - для отчёта**: краткие поля + числа + ссылка (id/путь), а не сырые дампы.
4. **Ошибки с подсказкой**: «k9999 не найдена. Похожие: k9998, k9996 - используй card_find(query)».
5. **Идемпотентность там, где можно**: повтор card_move в ту же колонку - ok без второго события.
6. **Никаких shell-обёрток**: оркестратор не вызывает pwsh, чтобы сделать то, что умеет плагин.

## K.2 Полный список (v1)

| Инструмент | Аргументы | Ответ | Пример в чате |
|---|---|---|---|
| card_find | query?, column?, status?, type?, agent?, parent?, limit? | [{id,title,column,status}] | «найди карточки про ретраи» |
| card_show | id | карточка + комментарии + дети + последние события | «покажи k4657» |
| card_create | title, column?, type?, priority?, note?, parent? | card | «заведи карточку на ...» |
| card_change | id, patch {type?, priority?, complexity?, tags?, note?, release?, prev?, orderNo?} | card | «пометь k4657 как P0» |
| card_comment | id, text, requiresAck? | comment | «напиши комментарий ...» |
| card_ack | id, commentId | {ok} | «прочитай обязательный комментарий» |
| card_move | id, column, reason | card | «переведи k4657 в Review» |
| card_status | id, status, reason? | card | «поставь на паузу» |
| card_attach | id, path | attachment | «прицепи картинку ...» |
| epic_children | parent, [{title, orderNo}] | card[] | «разбей эпик на три части» |
| epic_stack | parent | card[] | «покажи стек эпика» |
| epic_reorder | parent, id, orderNo | card[] | «поменяй порядок 2 и 3» |
| flow_event | card, event, decision? | {ok, state} | «прими срез k4687» / «верни на доработку» |
| release_create | name?, sourceBranch?, releaseBranch?, targetBranch? | release | «создай релиз» |
| release_scope | release, cards | release | «добавь k1, k2 в релиз» |
| release_checks | release | checkRun[] | «прогони релизные проверки» |
| release_push | release, confirm | {pushed, prUrl} | «залей релиз» |
| release_block | release, blocked, reason? | release | «заморозь скоуп» |
| release_show | release? | release + карточки | «что в релизе сейчас» |
| pool_show | {} | [{model,count,maxWorkers,busy,free}] | «что с пулом» |
| pool_change | model, count?, maxWorkers? | pool | «добавь 1 flash» (только при разрешённом свитче) |
| setting_show | key? | value или всё дерево | «покажи настройки релиза» |
| setting_change | key, value | {ok, applied} | «включи авто-пуш» (только при свитче) |
| metric_show | from?, to?, metrics? | числа | «сколько заняло за неделю» |
| experiment_list | {} | experiment[] | «что проверяем сейчас» |
| experiment_start | ruleId, note? | experiment | «запусти эксперимент на TTL» |
| experiment_stop | id, reason | experiment | «останови эксперимент» |
| soul_show | role | roleSoul | «покажи Соул кодера» |
| soul_insert | role, text | roleSoul | «добавь вставку: ...» |
| tick_report | {} | отчёт тика | «что происходит» |
| log_tail | kind?, card?, limit? | event[] | «последние события по k4687» |

## K.3 Антипаттерны
- Нет инструментов вида `exec(command)`, `sql(query)`, `edit_file(path)` - это обход модели доступа.
- Нет обязательных внутренних полей (column_id='c2' - принимаем 'In Progress' и 'c2').
- Нет «молчаливых» мутаций: каждая возвращает событие и новое состояние.
- Опасное не делается без confirm (release_push, перенос в Done, снятие release-block).

## K.4 Как это выглядит в чате
Оркестратор: «перевожу k4657 в Review» → вызов card_move({id:'k4657', column:'Review', reason:'срез сдан'}) → ответ {ok:true, from:'In Progress', to:'Review', event:441} → строка в чат: «k4657 → Review (событие 441)».

