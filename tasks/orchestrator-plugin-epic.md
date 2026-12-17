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

<!-- END -->
