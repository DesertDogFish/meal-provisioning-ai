Status: READY (генерируется, не править руками)
# SPEC: оркестратор как плагин DSH со своим режимом

Created: 2026-12-17 · версия 4.0 (полная переработка по PROCESS-NOTES, UI-SPEC, UI-DATA-MODEL; консолидация решений владельца 1–25)
Карточка: k4618 · C5 (срезом не берётся, только дочерние C2-C3)
Источники: `D:/Study/Code/meal-provisioning-notes/PROCESS-NOTES.md` (видение и ответы владельца 1–25), `UI-SPEC.md`, `UI-DATA-MODEL.md`; `docs/grill-research.md`, `docs/recursive-improvement.md`, `docs/worker-distribution.md`; AGENTS.md и skills проекта; фактический Cordis-профиль `~/.dsh/profiles/desktop` (cordis.patch.yml, пакеты плагинов).

Пометки: **[РЕШЕНО]** — решение владельца из PROCESS-NOTES (номер пачки ответов); **[МОЁ]** — решил автор спеки (оркестратор), владелец может переопределить; **[ПРАКТИКА]** — правило проекта; **[ОТКРЫТО]** — нужен ответ владельца, см. §22. При расхождении источников действует ПОЗДНЕЕ решение владельца; отменённые варианты собраны в реестре §21, а не в тексте норм.

Что нового в v4 относительно v3: (1) все решения из notes внесены и сведены, противоречия v3 сняты (лимит БД 1 ГБ, Testing→кодер, intake вручную, singleOrchestrator, column-id); (2) схема данных v3 спроектирована по UI-DATA-MODEL §2, а не по эскизу v3 §6; (3) добавлено Приложение L — глубокая интеграция с DSH API по фактическому профилю Cordis: анатомия пакета и пресета, инструменты и актор, сабагенты, хуки/session-события, jobs/schedule, клиентские роуты, plugin_manager, LAN-доступ, донорские паттерны dsh-kanban; (4) проработаны недостающие подсистемы: spawn-сервис целиком, интеграция срезов, релизный git/CI-адаптер, экспериментальная петля с таблицей рычагов и эффективным правилами per-card, бэкфилл, backup/prune, token-авторизация, жизненный цикл tmp/worktree, retirement waivers; (5) декомпозиция §18 перестроена (спайк DSH, schema v3 до инструментов, панель D1–D4).

---

# Оглавление

1. Назначение, границы, не-цели
2. Принципы и практики
3. Глоссарий
4. Роли участников
5. Архитектура (логическая и физическая, пакеты DSH)
6. Модель данных v3
7. Store API
8. Движок флоу
9. Flow-runner
10. События и сообщения потоков
11. Доска
12. Релизы
13. Пул, агенты, спавн
14. Метрики
15. Экспериментальная петля
16. Инструменты оркестратора
17. UI
18. Декомпозиция и приёмка срезов
19. Критерии готовности процессов к миграции
20. Риски и оставшиеся заглушки
21. Реестр решений (консолидация ответов владельца)
22. Открытые вопросы владельцу
Приложения: A Спавн v2 · B Тик v2 · C Sequence · D Релизы v2 · E Доска/DnD v2 · F Примеры инструментов · G Уведомления · H Тест-стратегия · I План внедрения · J Действия UI · K Канонический список инструментов · L Интеграция с DSH API · M Миграция и бэкфилл · N Ресурсы: tmp, worktree, waivers, без git

---

# 1. Назначение, границы, не-цели

## 1.1 Назначение
Плагин DSH, который ведёт процесс разработки: доска, флоу карточек, пул агентов, замеры, метрики, релизы, улучшение процесса. Оркестратор — сессия-лидер, принимающий содержательные решения на owner-этапах; плагин-хост исполняет механику. Принцип владельца: **модель решает содержательное, харнесс делает механическое** — хуки, фоновые сервисы, замеры, проверки, спавн по данным выполняются кодом плагина без токенов модели [РЕШЕНО, notes:64-71].

## 1.2 Границы
- Внутри: ядро процесса — доска, карточки, флоу, пул, спавн, интеграция срезов, метрики, экспериментальная петля, релизы, настройки, панель, Соул ролей, уведомления.
- Снаружи: код проекта (его пишут воркеры), внешний Git/GitHub (через адаптер §12.5), дизайн-инструменты DSH (поздняя подсистема), LLM-провайдеры (через сабагентный API DSH §13, L.4).

## 1.3 Масштаб и не-цели (v1)
- Плагин **глобальный** (устанавливается в профиль DSH один раз), доска и состояние — **на каждый проект**; папка состояния в проекте, по умолчанию git-ignore, настройка [РЕШЕНО, ответы 1/2–3].
- Плагин работает **в пустой папке без git**: предупреждение, без пуш-гейтов (§N.4) [РЕШЕНО, ответ 10 Q8].
- Не заменять Git/GitHub Actions: вызывать и читать статусы через адаптер.
- Не продуктовое приложение meal-provisioning: правила проекта — конфигом и настройками БД проекта (§5.4), скиллы проекта подключаются, а не вшиты [РЕШЕНО, notes:113-114].
- Дизайн-интеграции — отдельная поздняя подсистема «Интеграции» после ядра; сначала переносим свои скиллы переноса в плагин как справочные практики, потом смотрим на дизайн-плагины [РЕШЕНО, notes:54-60, 76].
- Удалённый доступ к панели в v1 не строим: используем существующий механизм DSH (LAN-плагин на loopback + launch-token cookie, `ds-harness-remote` в профиле — Приложение L.8); для собственного data-интерфейса token-авторизация закладывается сразу (§6.8) [РЕШЕНО, ответы 5/4, 6/4].
- H-машину, theories.jsonl, waivers как целевые механизмы НЕ переносим: целевые — экспериментальная петля (§15) и чистый guard без исключений (§N.3) [РЕШЕНО, notes:179, 584].
- `tasks/*.md` уходят как источник правды: задача целиком живёт в карточке БД (note/комментарии) [РЕШЕНО, notes:174].

---

# 2. Принципы и практики

| # | Принцип | Что значит на деле | Статус |
|---|---|---|---|
| P1 | Под будущий стейт | текущий стейт — база, с которой уходим; каждый срез отвечает «шаг к целевому или подпорка legacy?»; подпорка — названный долг с карточкой на снос | [РЕШЕНО, notes:579-589] |
| P2 | Один владелец данных | SQLite единственный писатель; CLI — тонкие клиенты store; панель штатной доски DSH отключается (висит, не работаем) | [РЕШЕНО, ответы 22/1, 8/5] |
| P3 | Данные вместо ветвлений | флоу, типы, проверки, пресеты, рычаги — конфиг и таблицы, не if в коде | [МОЁ] |
| P4 | Валидация на входе | схемы конфига при загрузке, sec > 0, границы ротации по целым записям, валидация каждого ключа settings (§6.7); ошибка сразу с текстом | [МОЁ, notes:217] |
| P5 | Спавн решает сервис | код по данным БД (очередь, лимиты, занятость, TTL, бюджет ошибок, режим доски, стоп); модель только просит и получает ответ с числом | [РЕШЕНО, notes:591] |
| P6 | Модель — содержательное, DSH — механика | хуки, фоновые сервисы, структурные события; в промпт только релевантное по карточке | [РЕШЕНО, notes:64-71] |
| P7 | Карточка — единственный вход | задача, артефакты и передача — в карточке; файлы задач уходят | [РЕШЕНО, notes:174] |
| P8 | Не утверждать без прогона | «зелено/прошло» только с числами; иначе «не проверял» | [ПРАКТИКА] |
| P9 | Фикстуры копируют транзитивные импорты | падение в чужом тесте — долг инфраструктуры | [ПРАКТИКА] |
| P10 | Хвост важнее среднего | p85/p95, MTTR, а не только медиана | [МОЁ] |
| P11 | Одно правило — один владелец | общий lib для guard/tick/dispatch; в плагине — один сервис на правило | [ПРАКТИКА] |
| P12 | Разделение ролей | автор не ревьюит; ревьюер — код, тестировщик — поведение (см. §4) | [РЕШЕНО, ответ 11] |
| P13 | Числа вместо оценки на глаз | замер этапов таймингами инфраструктуры (§10.4), LOO, bootstrap | [РЕШЕНО, notes:692] |
| P14 | Обратимость | снимок БД перед миграцией, backup/restore (§6.6), откат правила при провале (пресет/флаг), no force без причины | [ПРАКТИКА] |
| P15 | Маленькие срезы | один срез = одно поведение + тест; эпик — только дочерними C2-C3 | [ПРАКТИКА] |
| P16 | Нет heartbeat от агента | статус агента — из инфраструктуры (runtime-сессии, lease, время последней записи), агент не обязан писать по таймеру; разово — можно, периодически — нельзя | [РЕШЕНО, notes:295-300] |
| P17 | Одно решение — один источник | все решения владельца сведены в реестр §21; notes — журнал-источник, эпик — консолидация; противоречие решается реестром, а не памятью | [МОЁ] |
| P18 | Идемпотентность мутаций | каждая мутация плагина — с command receipt (§6.4): повтор того же вызова не плодит вторую карточку/событие/переход | [МОЁ, донор: wf_command_receipts в dsh-kanban] |

---

# 3. Глоссарий

| Термин | Значение |
|---|---|
| Карточка | Единица работы: id `k####`, заголовок, тип, приоритет, сложность C1–C5, статус, колонка, комментарии, вложения, дедлайн |
| Эпик | Карточка с дочерними; C5, в работу не берётся целиком |
| Дочерняя | Карточка с parent и нумерованным orderNo (1..N); prev — предыдущая по ордеру |
| Срез | Один законченный кусок работы кодера в своём worktree |
| Поток | Запущенный агент (сабагент DSH), работающий над карточкой |
| Пул | Набор моделей с количествами: `count` (слоты модели) и `maxWorkers` (потолок одновременных кодеров модели) |
| Слот | Единица мощности модели; семантика — §13.1 (открытый вопрос Q1) |
| Замер | Запись времени работы агента по карточке с этапами и источниками таймингов |
| Итерация | Закрытый цикл с метрикой; в новом мире — производная журнала, не отдельный ручной шаг |
| Pre-release | Колонка-отстойник релиза: всё смержено, финальные проверки перед пушем |
| Release | Релиз как сущность: ветки, скоуп, блокировки, проверки, ПР |
| Режим доски | `kanban` (непрерывный поток) или `release` (партия) — свойство доски целиком |
| «Приём из Triage» | Рычаг: разрешён ли перенос Triage→Todo (вручную/по запросу, §11.2) |
| Скоуп закреплён | Все карточки релиза в Pre-release; для Канбана — приём закрыт и очередь пуста (§12.3) |
| Attention | Тип этапа: `owner` (решение оркестратора true/false) или `auto` (движок по проверкам); пресеты по умолчанию без owner, ручной режим — тумблер (§8.3) |
| Решение | true/false от оркестратора на owner-этапе: принять или вернуть |
| Версия правил | Хэш эффективного набора правил/настроек на момент события; пишется в каждое событие (атрибуция A/B) |
| Эффективные правила | Настройки с учётом per-card руки эксперимента (§15.5) |
| Рука (arm) | Группа A/B эксперимента на карточке: arm = hash(cardId + expId) % 2 |
| Микрособытие | Единица наблюдения петли (прогон теста, отказ integrate, возврат ревью) — их в десятки раз больше карточек |
| Экспериментальная петля | Улучшение процесса: боль → рычаг → A/B → bootstrap-решение adopt/revert/extend |
| Suspended | Карточка приостановлена: этап не берёт её в работу; причина `manual` (снимается кликом) или `release-block` (только снятием блокировки) или `stop` |
| Стоп-кнопка | Рычаг доски: этапы не берут новые карточки; текущие доделывают этап и встают Suspended (§11.5) |
| Command receipt | Запись о выполненной мутации с ключом идемпотентности (§6.4, P18) |
| Checks | Каталог именованных проверок этапов и релиза с исполнителями (§8.4, §12.4) |

---

# 4. Роли участников

## 4.1 Владелец (DesertDogFish)
Ставит цели и правила, принимает продуктовые решения, нажимает финальные кнопки (пуш/мерж ПР в ручном режиме), меняет настройки и состав пула — только он меняет настройки при включённом свитче (§6.7). Не отвлекается на рутину: Triage-разбор и оценку делает оркестратор [РЕШЕНО, ответ 13/1].

## 4.2 Оркестратор (lead — агент в пресете «Оркестратор»)
- Разбирает Triage: оценка C, декомпозиция эпиков на дочерние с нумерованным ордером, контракт эпика (цель — параллельность дочерних, prev/next только где реально последовательно) [РЕШЕНО, ответы 24, 15/1].
- На owner-этапах отдаёт `true/false`; на auto не вмешивается, может включить ручной режим тумблером на доске.
- Переносит Triage→Todo **только вручную или по текстовому запросу владельца**, и только в режиме Канбан; в режиме Релиз скоуп не пополняется сам [РЕШЕНО, ответы 15/5, 16/5].
- Просит спавн («нужен поток на k…»), но решение принимает сервис (§13.3, P5). Не видит свой контекст — поэтому и не решает сам.
- Готовит релиз: собирает скоуп, гонит проверки, отчитывается; технический пуш/ПР — кнопка владельца или автомат по настройке [РЕШЕНО, ответ 9/5].
- Отчитывается в чат: что происходит, что решил, числа. Статус потоков берёт из панели/инструментов, не из памяти.

## 4.3 Кодер (worker)
Пишет код в своём worktree, коммитит в свою ветку, сдаёт `ready_for_accept` с числами и артефактами. Сам себя не ревьюит. На full-флоу тесты НЕ пишет (пишет тестировщик) [РЕШЕНО, ответ 13/6]; на lite/standard тесты пишет сам в рамках среза.

## 4.4 Ревьюер (worker)
Смотрит код: дифф, архитектуру, риск, читаемость. Тесты не пишет и тесты не гоняет как свою функцию (evidence даёт кодер/гейты). Вердикт — `review_verdict` событием (§10.3): approve или reject с замечаниями числом. «Ревьюер — половина тестера» в смысле зоны ответственности [РЕШЕНО, ответ 11].

## 4.5 Тестировщик (worker, только full)
Проверяет спеку против реализации: матрица/попарное, достаточность автотестов, список проверок, при необходимости A/B, RED-GREEN-проверка, нагрузка. Пишет недостающие тесты. Решает ок/не ок; при «не ок» возвращает **кодеру** (не ревьюеру) [РЕШЕНО, ответ 13/6]. Дорогой этап (оценка 10–30k токенов на C3) — поэтому только в full и на C3+ по умолчанию [РЕШЕНО, notes:433-436].

## 4.6 Сервисы плагина (хост, не модель)
Исполняют механику без LLM: тик и reconcile, guard-проверки как сервис, спавн-решения, интеграция срезов, релизные проверки и CI-наблюдение, TTL/пересоздание, prunes, уведомления, метрики и петля. Контракты — §5, §9, §12–13, Приложения A/B/D/L.

---

# 5. Архитектура

## 5.1 Логические слои

```
┌──────────────────────────────────────────────────────────────────┐
│ preset «Оркестратор» (dsh-agent-preset): persona + плагин +      │
│   делегирование (сабагенты), PTC-исполнитель; панель режима      │
├──────────────────────────────────────────────────────────────────┤
│ client-плагин: панель (доска, карточка, метрики, журнал,        │
│   настройки, уведомления, роли/Соул) — React/TS, только tools    │
├──────────────────────────────────────────────────────────────────┤
│ host-плагин:                                                   │
│   инструменты (tools.*)  │  PTC runProgram (песочница над store)  │
│   сервисы: tick · guard · spawn · integrate · release · ci ·     │
│     metrics/experiments · notify · backup/prune · live-status    │
│   flow-runner (событие + store) ← flow-engine (чистые функции)   │
│   store (repository API поверх SQLite, §7)                       │
└──────────────────────────────────────────────────────────────────┘
        SQLite (.dsh/orchestrator.db, WAL) + .dsh/attachments/
```

Зависимости: flow-engine не знает store/DSH; flow-runner знает engine+store; сервисы знают store/runner/адаптеры (git, CI, сабагенты DSH через узкий интерфейс §13.4); tools — тонкая обёртка, бизнес-логики в инструментах нет; клиент общается только через инструменты/роуты плагина (§L.3), прямого SQL в UI нет.

## 5.2 Физическая форма в DSH (по фактическому профилю)

Подробно — Приложение L. Кратко:
- Один npm-пакет плагина (имя рабочее `@local/dsh-orchestrator`, версия semver): `index.js` (хост: `name`, `inject=['tools', …]`, `apply(ctx)` регистрирует инструменты и сервисы), клиентский бандл `client.js` (экспорт `./client`, `dsh.client.platform='web'`), `cordis.patch.yml` (строка плагина в профиль), локали, иконка. По образцу `@local/dsh-lan-access` и `@alpacachen/dsh-kanban` в профиле владельца.
- Установка/обновление — через `plugin_manager` (`install_bundle` по пути/пакету), совместимость объявляется `engines.dsh` и `dsh.compatibility` в package.json (паттерн kanban).
- Пресет: отдельная запись `@deepseek-ai/dsh-agent-preset` с id `orchestrator` (уже существует в cordis.patch.yml профиля, строки 430–593) — v4 добавляет в его `plugins` наш плагин и обновляет persona-текст под инструменты плагина. Делегирование (spawn/fork сабагенты, workflow-ptc), jobs и schedule уже включены в пресете — плагин ими пользуется, а не дублирует.
- Режим «без плагина» в сессии: ничего не ломается, CLI-скрипты проекта продолжают работать как тонкие клиенты store (§7) — переходный период §18/F.

## 5.3 Потоки данных

**Цикл карточки:** Triage (разбор оркестратором) → Todo (перенос вручную/по запросу —§11.2) → сервис по данным выбирает карточку+слот и спавнит поток (Приложение A) → агент пишет события потока и stage-тайминги → `ready_for_accept` → flow-runner: auto-этап двигается по checks сам, owner-этап ждёт decision → Review (ревьюер) → Testing (тестировщик, только full) → при возврате — кодеру с комментарием → Pre-release → при закреплённом скоупе релизные проверки → пуш → dev-CI → ПР → main-CI → мерж → Done → Archive по лимиту.

**Обратная связь:** каждое событие — с карточкой, агентом, моделью, версией правил и рукой эксперимента → метрики и петля считаются из журнала, не из пересказа (§14–15).

## 5.4 Жизненный цикл агента
Создан (spawn сервисом) → работает → сдал этап → idle. Переиспользование: та же карточка и этап — продолжаем того же; новая карточка, смена роли (ревью — всегда другой агент), грязный контекст, TTL по времени (60 мин) или по токенам контекста (если runtime отдаст usage) — пересоздаём новым именем в том же worktree (release lease → acquire новому → sync) [РЕШЕНО, notes:183-187, 619]. Смерть/недоступность — событие `agent_fail`, задание пересоздаётся, состояние на диске не теряется, замер не закрывается молча [РЕШЕНО, notes:280]. Живой статус — §13.6 (инфраструктура, не heartbeat).

## 5.5 Жизненный цикл карточки
Triage → Todo → In Progress → Review → Testing → Pre-release → Done → Archive; колонки — семантические id (§6.1). Боковые состояния (поле status): running, suspended(manual|release-block|stop), blocked(prev|stop), waiting, done, failed. Переходы колонок — только таблицей флоу + manual_move владельца (§9.3); кто пишет status — таблица §9.4.

## 5.6 Точки расширения
Новый тип карточки, новый флоу (extends пресета), новый инструмент (tools + сервис), новый проект (.dsh/ + настройки БД проекта; шаблоны процессов — пресеты lite/standard/full как конфиг) [РЕШЕНО, ответ 10 Q9].

---

# 6. Модель данных v3

Основа — UI-DATA-MODEL §2 (сущности, enum, связи), SQL-эскиз уточнён до DDL. Существующая БД v2 (k4636/k4678) мигрирует на v3 одной транзакцией (§6.3).

## 6.1 Таблицы

```sql
CREATE TABLE columns (
  id TEXT PRIMARY KEY,            -- семантический: triage|todo|in_progress|review|testing|pre_release|done|archive
  title TEXT NOT NULL, position INTEGER NOT NULL, wip_limit INTEGER,
  UNIQUE(position)
);

CREATE TABLE cards (
  id TEXT PRIMARY KEY,            -- 'k4687'
  column_id TEXT NOT NULL REFERENCES columns(id),
  title TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'feat',
  priority TEXT NOT NULL DEFAULT 'P2',          -- P0..P3
  status TEXT NOT NULL DEFAULT 'waiting',       -- running|suspended|blocked|waiting|done|failed
  status_reason TEXT,                            -- manual|release_block|prev|stop
  blocked_reason TEXT,                           -- свободный текст причины blocked
  complexity INTEGER,                            -- 1..5 (C)
  estimate_min INTEGER,
  due_at TEXT,                                   -- дедлайн (ISO date/datetime)
  release_id TEXT REFERENCES releases(id),
  parent_id TEXT REFERENCES cards(id),
  prev_id TEXT REFERENCES cards(id),
  order_no INTEGER,                              -- 1..N внутри эпика; UNIQUE(parent_id, order_no) где parent задан
  needs_images INTEGER NOT NULL DEFAULT 0,       -- UI-карточка: модель с картинками, если есть в пуле
  tags_json TEXT NOT NULL DEFAULT '[]',
  note TEXT NOT NULL DEFAULT '',                 -- описание (markdown)
  current_agent TEXT, current_model TEXT,        -- текущий назначенный поток (пишет spawn-сервис)
  pr_url TEXT, commit_ref TEXT,                  -- ссылки последнего ПР/коммита среза
  legacy_source TEXT,                            -- источник импорта (старая доска/файл задачи), §M
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, done_at TEXT,
  CHECK (parent_id IS NULL OR parent_id <> id)
);
CREATE INDEX idx_cards_column ON cards(column_id);
CREATE INDEX idx_cards_parent ON cards(parent_id, order_no);
CREATE INDEX idx_cards_release ON cards(release_id);
CREATE INDEX idx_cards_status ON cards(status);

CREATE TABLE card_comments (
  id TEXT PRIMARY KEY, card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  author TEXT NOT NULL, source TEXT NOT NULL CHECK (source IN ('human','agent')),
  text TEXT NOT NULL, requires_ack INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE card_comment_acks (
  comment_id TEXT NOT NULL REFERENCES card_comments(id) ON DELETE CASCADE,
  agent TEXT NOT NULL, acked_at TEXT NOT NULL, PRIMARY KEY (comment_id, agent)
);

CREATE TABLE attachments (
  id TEXT PRIMARY KEY, card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL,
  rel_path TEXT NOT NULL,           -- .dsh/attachments/<card>/<id>-<name>; наружу путь не отдаётся (§6.5)
  added_by TEXT NOT NULL, added_at TEXT NOT NULL
);

CREATE TABLE releases (
  id TEXT PRIMARY KEY, name TEXT NOT NULL,
  source_branch TEXT NOT NULL, release_branch TEXT NOT NULL, target_branch TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'preparing',     -- preparing|running|blocked|pushing|done|cancelled
  blocked INTEGER NOT NULL DEFAULT 0, block_reason TEXT,
  scope_locked_at TEXT,
  pr_url TEXT, created_at TEXT NOT NULL, pushed_at TEXT,
  CHECK (release_branch <> target_branch)
);
CREATE TABLE release_check_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, release_id TEXT NOT NULL REFERENCES releases(id),
  name TEXT NOT NULL, ok INTEGER NOT NULL, numbers_json TEXT NOT NULL DEFAULT '{}',
  duration_sec INTEGER, ts TEXT NOT NULL
);

CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL, kind TEXT NOT NULL,          -- реестр kind: §10.1 / UI-DATA-MODEL §2.3
  card_id TEXT, agent TEXT, model TEXT,
  actor TEXT,                                    -- user|lead|agent|system (тик/сервис)
  exp_id TEXT, arm INTEGER,                      -- рука эксперимента, если событие в эксперименте
  rules_version TEXT NOT NULL,                   -- хэш эффективных правил на момент события
  payload_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX idx_events_card ON events(card_id, ts);
CREATE INDEX idx_events_kind ON events(kind, ts);

CREATE TABLE agents (
  name TEXT PRIMARY KEY, base_name TEXT NOT NULL, model TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'idle',           -- running|idle|retired (пишет live-status тик, §13.6)
  slot TEXT,                                     -- 'savant#1'
  last_seen_at TEXT, last_action_at TEXT, last_action_label TEXT,
  created_at TEXT NOT NULL, retired_at TEXT
);

CREATE TABLE measurements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id TEXT,                                  -- null допустим (lite-итерация без карточки)
  agent TEXT NOT NULL, model TEXT NOT NULL,
  start_ts TEXT NOT NULL, finish_ts TEXT,
  estimate_min INTEGER, complexity INTEGER,      -- INTEGER (исправлено с TEXT в v2)
  stages_json TEXT NOT NULL DEFAULT '{}',        -- минуты по этапам
  stages_source TEXT NOT NULL DEFAULT 'agent',   -- agent|hooks|mixed (§10.4)
  tokens_in INTEGER, tokens_out INTEGER, tool_calls INTEGER, retries INTEGER, rounds INTEGER
);
CREATE INDEX idx_measurements_card ON measurements(card_id, start_ts);

CREATE TABLE settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at TEXT NOT NULL);

CREATE TABLE soul_versions (                     -- снапшоты Соула: откат обязателен (§17.3)
  role TEXT NOT NULL, version INTEGER NOT NULL,
  soul_text TEXT NOT NULL, changed_by TEXT NOT NULL, changed_at TEXT NOT NULL,
  PRIMARY KEY (role, version)
);

CREATE TABLE experiments (
  id TEXT PRIMARY KEY, lever_id TEXT NOT NULL, title TEXT NOT NULL,
  metric TEXT NOT NULL, direction TEXT NOT NULL, threshold_pct REAL NOT NULL,
  n_stop_cards INTEGER NOT NULL, n_stop_events INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'running',        -- running|adopted|reverted|extended|set_aside
  priors_json TEXT NOT NULL DEFAULT '{}',        -- априоры бандита по рычагу
  decision_rule_json TEXT NOT NULL DEFAULT '{}', -- пре-регистрация: метрика/порог/кто чинит
  result_json TEXT, started_at TEXT NOT NULL, stopped_at TEXT
);

CREATE TABLE command_receipts (                  -- идемпотентность мутаций (P18)
  receipt_key TEXT PRIMARY KEY,                  -- hash(инструмент+аргументы+actor+ключ вызова)
  tool TEXT NOT NULL, result_json TEXT NOT NULL, created_at TEXT NOT NULL
);
```

## 6.2 Колонки: семантические id [МОЁ]
Канонические id — `triage, todo, in_progress, review, testing, pre_release, done, archive` (UI-DATA-MODEL §1). Легаси доски мапятся при импорте: `c3467→triage, c1→todo, c2→in_progress, c3→review, c4→done`; `c5/c6` в живой доске нет — создаются сидом. Владелец может переопределить выбор (вопрос Q2) — стоимость выбора после миграции высока, поэтому фиксируем сейчас. Настройки `board.columns[]` в settings **нет**: единственный владелец колонок — таблица `columns` (см. снятое противоречие v3). Пресеты флоу ссылаются на семантические id; валидация флоу проверяет существование колонки.

## 6.3 Миграции
- `PRAGMA user_version`; v3 — одна транзакция (ALTER TABLE ADD COLUMN для отсутствующих — существующий механизм db.mjs, применённый теперь ко всем таблицам, не только measurements).
- **Downgrade запрещён молча**: если версия БД > поддерживаемой кодом — стартовать с явной ошибкой «БД новее кода: обнови плагин или откати backup», а не работать вслепую (исправление поведения v2).
- Перед миграцией — автоматический backup (§6.6) в `.dsh/backups/`.
- Старые строки: новые поля null/дефолт; `complexity` TEXT→INTEGER с конвертацией нечисловых в null + событие `tick_error`/лог миграции с числом строк.

## 6.4 Идемпотентность
Мутирующие инструменты принимают `idemKey` (или вычисляют из аргументов): запись в `command_receipts` в той же транзакции, что и мутация; повтор с тем же ключом возвращает сохранённый результат без второго события. Паттерн — донор `wf_command_receipts` из dsh-kanban (Приложение L.6).

## 6.5 Вложения [МОЁ, вопрос Q3]
Файлы (не BLOB): `.dsh/attachments/<cardId>/<attachmentId>-<sanitizedName>`, метаданные — таблица attachments, наружу отдаётся только id и URL инструмента плагина (без пути на диске — принцип «никаких путей снаружи интерфейса», notes:722). Лимиты: ≤10 файлов на карточку, ≤5 МБ каждый, mime png/jpeg/webp/gif [РЕШЕНО по UI, notes:525]. Учёт в объёме хранилища — размер считается вместе с БД для порогов §6.6 (файлы отдельно, но бюджет общий).

## 6.6 Хранение, prune, backup
- **Жёсткий лимит суммарного хранилища 1 ГБ** [РЕШЕНО, ответ 6/3] (БД + attachments): warn ≥700 МБ, prune триггерится ≥900 МБ, цель prune — урезать до ≤700 МБ; размер БД — `PRAGMA page_count × page_size` (notes:719).
- Retention по времени: events 180 дней, measurements 365 дней; prune по объёму — самые старые события сначала (агрегаты метрик за окно 30 дней не трогаем). Prune — сервис тика (§B) + ручной инструмент с confirm; архив — JSONL в `.dsh/archive/<YYYY-MM>/` [РЕШЕНО дефолты, ответ 5/3].
- **Backup до каждой миграции** и по расписанию (предложение: ежедневный, хранить 7, вопрос Q12): копия файла БД + attachments-индекс в `.dsh/backups/<ts>/`; restore — штатная команда с подтверждением и проверкой после (открыть БД, прогнать reconcile тика). Восстановление после потери `.dsh/.secret` см. §6.8.

## 6.7 Настройки: реестр, свитч, валидация
Ключи — как в v3 §6.6 (группы М/Д/К/Ф/Р/А/У/Э/Х/Т/С из UI-DATA-MODEL §2.7) с правками: лимиты хранилища §6.6; `orchestration.singleOrchestrator=true` фиксирован [РЕШЕНО, ответ 22/2] (значение false — предупреждение «не поддерживается в v1», не молчаливое поведение); `sandboxWrite: full|confirm|readonly` [РЕШЕНО переключатель, ответ 22/6; readonly — моё расширение, Q9].
- **Валидация при set**: реестр схем по ключу (тип, диапазон, enum, непустые строки, форма pool.models, форма checks) — невалидное отклоняется с текстом, как требует UI-DATA-MODEL §5.3. `settings.set` в store без валидатора больше не существует: валидация — в сервисном слое настроек, store остаётся тупым.
- **Свитч `agentCannotChangeSettings` (default true)** [РЕШЕНО]: агент (actor=agent) settings не меняет, только предлагает (`setting_propose` → событие + предложение владельцу в чат/панель); оркестратор (actor=lead) меняет только при выключенном свитче; владелец — всегда. Идентичность актора — §16.1 (exec-контекст инструмента DSH / сессия панели).
- Пул в settings БД проекта — владелец по умолчанию; `scripts/process-config.json` в переходный период читается как источник при первом импорте настроек, дальше не пишется плагином (§M).

## 6.8 Секреты и токен-авторизация
- Секреты (git-токен): ключи `secret.*`, значение шифруется AES-GCM; ключ — из переменной окружения профиля (`DSH_SECRET_KEY`/`ORCH_SECRET_KEY`), иначе генерируется `.dsh/.secret` (32 байта, git-ignore) при первом запуске; без ключа — открытый текст + предупреждение в панель/лог [РЕШЕНО, ответ 6/2]. Формат значения: `enc:v1:<salt>:<iv>:<cipher>`; ротация ключа — процедура в инструменте (перешифровать все secret.* новым ключом, старый сохранить зашифрованным-key-backup до подтверждения) [МОЁ]. Потеря ключа = токены не восстановить, вводится заново в панели — это и есть процедура восстановления, она же documented в UI.
- **Token-авторизация data-интерфейса** [РЕШЕНО, ответ 6/4, чеклист notes:720]: интерфейс данных (будущие HTTP/MCP поверх store) принимает токен сразу в контракте: заголовок `X-Orchestrator-Token`; по умолчанию слушаем только loopback без токена; при bind не-loopback или включённой настройке `access.dataAuth=true` — токен обязателен, хранится хэшем в settings (`access.tokenHash`), тест «без токена с чужого адреса нельзя» — обязательный (Приложение H). Панель в v1 ходит через DSH-сессию (cookie), а не этим токеном (§L.8).

---

# 7. Store API

Контракты поверх SQLite; наружу — только этот API (никакого SQL). Расширения против v3 — по сущностям §6.

## 7.1 cards (расширено)
`list({columnId?, releaseId?, parentId?, status?, type?, text?, agent?, model?, limit?, overdueOnly?})`, `get`, `create`, `update` (разрешённые поля — §16), `move(id, columnId, {reason, actor})`, `setStatus(id, status, {reason})`, `complete`, комментарии + `ackComment` + `pendingAck(cardId, agent)`, `children(parentId)`, вложения (`addAttachment`, `listAttachments`, `removeAttachment`), `search(text)` — поиск также по комментариям (UI §7 фильтры/поиск). Ошибки: CardNotFound, InvalidPatch, CycleInParent, OrderConflict, NotInEpic.

## 7.2 releases / events / agents / measurements / settings / experiments / soul
- releases: `create, get, list, update(status/blocked), addCards` (префикс эпика — проверка в сервисе, §12), `checkRuns(releaseId)`, `appendCheckRun`.
- events: `append({kind, cardId?, agent?, model?, actor, expId?, arm?, rulesVersion, payload})` — rulesVersion обязателен (store или сервис подставляет текущий хэш эффективных правил, §15.5); `columnMove` — как раньше, одной транзакцией; `list` расширен фильтрами actor/arm/expId.
- agents: `upsert, retire, all, byBaseName`, `recordLive({name, status, lastActionAt, lastActionLabel})` — пишет тик live-status (§13.6), `ageMinutes(name)` от первого start-замера.
- measurements: как раньше + stages_source; валидация счётчиков целое ≥0 или null.
- settings: `get/set(with validation)/all` через реестр схем §6.7; `getSecret/setSecret` с шифрованием §6.8.
- experiments: `create, get, list, setStatus, recordResult`; include snapshot per card arm counts считаются из events (arm поле), не хранятся дублирующе.
- soul: `getSoul(role)`, `getInsertions(role)`, `addInsertion/removeInsertion`, `setSoul(role, text, by)` — пишет `soul_versions` снапшот, `listVersions(role)`, `restoreVersion(role, version)`.

## 7.3 Транзакции
`withTransaction(fn)` атомарно; вложенность — через SAVEPOINT-обёртку [МОЁ, закрывает граблю k4687]: репозитории внутри транзакции не открывают свои, `columnMove` получает вариант внутри общей транзакции (`columnMoveInTx`). Сложные операции (flow-переход, accept-slice, release push подготовка) — одна транзакция + command receipt (§6.4).

---

# 8. Движок флоу

## 8.1 Контракт этапа (без изменений v3)
`{id, column (семантический id), attention: owner|auto, checks: [checkIds], onFail: back|block, transitions: {event: stageId, default}, final?}`. Расширения v4: `column` валидируется по таблице columns; `checks` — только id из каталога §8.4.

## 8.2 Пресеты (исправлено по решениям владельца и семантическим колонкам)

**lite:** todo(auto) → coding → pre_release → done. **standard:** + review. **full:** + review → testing → pre_release.
- На **full** возврат тестировщика идёт в **coding** (`testing.onFail/return → coding`) [РЕШЕНО, ответ 13/6] — исправление v3 (было →review).
- Возврат ревьюера — в coding. Возврат с owner-этапа coding — остаться в coding с комментарием (повторная сдача).
- Кодирование колонок этапов: todo→`todo`, coding→`in_progress`, review→`review`, testing→`testing`, pre_release→`pre_release`, done→`done`.

## 8.3 Attention и ручной режим [РЕШЕНО, ответ 25/3]
Пресеты по умолчанию **без owner** (все этапы auto). Тумблер «Ручной режим» (`flow.manualMode`) — чистая трансформация пресета: в effective-flow этапы coding/review/testing/pre_release получают `attention:'owner'`, todo/done остаются auto. Трансформация — часть `flowForCard(card, settings)` (чистая функция, тест обязателен); таблица пресетов в коде хранит базовый (auto) вариант. Оркестратор также может разово вмешаться на auto-этапе (decision вручную) — это не меняет пресет.

## 8.4 Каталог checks [МОЁ — новый контракт v4]
Проверка = именованный исполнитель с результатом-событием. Движок проверок не знает; их гоняет сервис.

| check id | Что значит | Исполнитель | Результат |
|---|---|---|---|
| `report-numbers` | ready_for_accept с numbers.failed=0 и непустыми artifacts (правила §10.2) | правила приёмки (код) | событие потока уже есть; runner сверяется с ним |
| `review-approve` | есть свежий `review_verdict=approve` по текущему коммиту среза | ревьюер-агент | `review_verdict` event |
| `tests-pass` | вердикт тестировщика (`test_verdict`) или зелёный тестовый гейт среза | тестировщик / команда кодера | `test_verdict` / `gate_run` |
| `ci-green-dev` | CI ветки источника зелёный на pushed sha | CI-адаптер (§12.5) | `ci_green`/`ci_red` |
| `ci-green-pr` | CI на ПР зелёный | CI-адаптер | то же |
| `guard-clean` | guard приложения/процесса чист | команда проекта (release.checks база) | `gate_run` |

Правило движка: на auto-этапе переход разрешён только если все checks этапа имеют свежий зелёный результат (свежесть — по тому же sha/коммиту или окну настройки, дефолт: результат не старше текущего этапа). На owner-этапе checks показываются оркестратору в брифе решения; decision=false всегда разрешён. Провал checks на auto — `onFail`: `back` (этап назад по таблице, не по history) или `block` (status=blocked, причина — имя упавшей проверки). Исторический `history`-механизм v2-движка для back не используем: возврат всегда по таблице переходов — предсказуемо при ручных переносах.

## 8.5 Валидация (расширено)
Как v3 §8.4 (пустой id, неизвестный этап в transition, этап без default/transitions у нефинального, цикл без выхода с путём, дубликат id) + v4: колонка этапа существует в `columns`; check id есть в каталоге §8.4; для extends — цикл наследования; финальный этап без transitions; недостижимый этап (нет входящих и не start) — warning-ошибка загрузки пресета.

---

# 9. Flow-runner

## 9.1 Контракт
`applyEvent({store, cardId, event, decision?, actor, manualMode})` → `{ok, state, transition?} | {ok:false, reason, state}`. `manualMode` и effective settings приходят из сервиса настроек для этой карточки (с учётом руки, §15.5), а не глобально «на глаз».

## 9.2 Алгоритм
1. Загрузить карточку; нет — CardNotFound.
2. Effective-flow по типу карточки (`flowForCard` с manualMode и рукой эксперимента).
3. Восстановить состояние реплеем `flow_transition` от `flow.start`; `manual_move` в журнале = сброс состояния на этап, чья колонка равна целевой (см. §9.3); нет журнала — этап по текущей колонке карточки (миграция mid-flow, §M), а не всегда start.
4. Сверить checks этапа по §8.4 (для auto — обязателен зелёный, для owner — только информация).
5. `nextState`: неизвестное событие → без изменений; owner без decision → отказ «нужно решение»; decision true → transitions.accept/default; false → transitions.return/back; block → status blocked.
6. Одна транзакция: `cards.move` + `cards.setStatus` (по таблице §9.4) + `events.columnMove` + `events.append(flow_transition)` + command receipt.
7. Идемпотентность: receipt по ключу (§6.4) + сверка с последним `flow_transition` (карточка, from, event, decision) **при отсутствии intervening manual_move** (исправление хрупкости v3: accept→return→accept легален и не должен глушиться).

## 9.3 Ручные переносы (reconcile) [МОЁ]
Владелец DnD может всё; оркестратор DnD — только по флоу (App E). Любой ручной перенос пишет `manual_move` + `flow_transition` с `event:'manual_move'`, payload `{from,to,reason,actor}`: реплей применяет его как смену состояния. Done-гейт: перенос в `done` вне релизного пути — с confirm, и если условия §12.6 не выполнены — запись `manual_override` (владелец может, но журнал честен) [МОЁ, вопрос Q10].

## 9.4 Кто пишет status (таблица владельцев)
| Статус | Пишет | Когда |
|---|---|---|
| running | spawn-сервис | поток назначен и стартовал |
| waiting | runner/тик | этап ждёт ревью/CI/решения; агент сдал |
| suspended(manual) | владелец (клик метки) / стоп-кнопка (причина stop) | снятие — клик владельца или снятие стопа |
| suspended(release-block) | релиз-сервис | карточка в скоупе заблокированного релиза на входе в Pre-release; снятие — только разблокировкой |
| blocked(prev/stop) | spawn/runner | prev не в Pre-release / стоп на этапе взятия |
| failed | live-status тик | агент мёртв и задание пересоздано не удалось / исчерпаны ретраи |

Колонка и status обновляются в одной транзакции runner/spawn — двух писателей на пару (column,status) нет.

---

# 10. События и сообщения потоков

## 10.1 Реестр kind
Канонический перечень — UI-DATA-MODEL §2.3 (36 видов). В эпике фиксируем правило: новый kind добавляется только записью в реестре + payload-контрактом в этом разделе; `events.kind` свободного текста без реестра запрещён ревизией. Ключевые payload-контракты:

| kind | Обязательные payload | Пишет |
|---|---|---|
| started | card, agent, `readAck: [commentId…]` (все обязательные непрочитанные, §10.5) | агент (tool или сообщение) |
| stage | card, stage, sec>0 — ИЛИ тайминги из хуков (§10.4) | агент/хуки |
| ready_for_accept | numbers{passed,failed}, artifacts[], commitRef | кодер |
| review_verdict | verdict approve\|reject, замечания (число), commitRef | ревьюер |
| test_verdict | verdict ok\|fail, матрица/список проверок (ссылка), numbers | тестировщик |
| blocked | reason | агент |
| done | card | агент |
| flow_transition, column_leave/enter, manual_move | from/to/event/decision/actor | runner/UI |
| gate_run / gate_failed | name, ok, numbers, durationSec | checks/runner релиза |
| integrate_refusal / integrate_ok | причина отказа (enum: dirty|files|ci|conflict), время до успеха | integrate-сервис |
| ci_red / ci_green / pr_ci_red | branch/pr, sha, job или причина, MTTR при green | CI-адаптер/тик |
| guard_hit | rule, минуты починки (дозаполняет тик при закрытии) | guard-сервис |
| provider_error / provider_recovered | класс (rate_limit\|auth\|server\|unknown), модель, длительность | retry-слой спавна |
| agent_fail / agent_ttl / agent_respawn | причина, возраст, worktree | spawn/live-status |
| board_rollback | что откатилось, источник | reconcile тика |
| test_run | passed/failed/время | гейты |

## 10.2 Формат сообщения потока (как v3, +readAck)
Схема `scripts/lib/events/schema.mjs` дополняется: `readAck` обязателен в первом событии агента по карточке с обязательными комментариями; `commitRef` в ready_for_accept/review_verdict.

## 10.3 Правила приёмки
- accept: ready_for_accept, failed=0, artifacts не пуст, (для review stage) review_verdict=approve по тому же commitRef.
- return: нет numbers / failed>0 / artifacts пуст / verdict reject.
- escalate: blocked без reason, неизвестный kind, нет readAck при pendingAck.

## 10.4 Источник stage-времени [МОЁ, по проблеме №19 notes:692]
Двойной источник, приоритет у инфраструктурного:
1. **Хуки/session-события DSH** (turn/step/tool-call тайминги — донор: `projectStageTrace` в workflow dsh-kanban, Приложение L.5): плагин или агентная обёртка выводит этапы из таймингов вызовов инструментов; `stages_source='hooks'`.
2. **Self-report агента** (`sec` в stage-событии, валидация 0<sec≤86400): остаётся fallback и для lite.
Пишется `stages_source` в замер; калибровка (§14) умеет фильтровать по источнику. Если спайк §L покажет недоступность session-таймингов для сабагентов — остаётся self-report, и это честно фиксируется в §20 как остаточный риск, а не надежда.

## 10.5 Обязательные комментарии (requires_ack) [РЕШЕНО, notes:532]
Комментарий с флагом; агент получает pendingAck в брифе; первое событие агента (`started.readAck`) подтверждает чтение; без ack spawn следующего этапа не пускает (проверка в spawn-сервисе, не во внешнем guard). Бейдж «N непрочитанных» в UI; кто не прочитал — видно в панели (acks из card_comment_acks).

## 10.6 Хранение
Все события потоков — строки events в SQLite, не текст в чате [РЕШЕНО, ответ 3/2]. Чат — только человекочитаемая строка-резюме для оркестратора (инструмент возвращает готовый для отчёта текст, Приложение K).

---

# 11. Доска

## 11.1 Колонки
Восемь семантических (§6.2), порядок в таблице `columns`. Фиксированы в v1, но код читает из БД.

## 11.2 Triage и «Приём из Triage» [РЕШЕНО, ответы 15/5, 16/5, 17/1]
- Triage — общий бэклог на все релизы [РЕШЕНО, ответ 22/4].
- Перенос Triage→Todo: **только вручную владельцем или оркестратором по текстовому запросу**, в режиме Канбан. Сервис сам карточки не переносит. Рычаг «Приём открыт/закрыт» разрешает/запрещает именно этот перенос (оркестратором по запросу); при закрытом приёме запрос отклоняется с объяснением.
- Оркестратор разбирает в Triage: оценка C, декомпозиция, ордер детей, комментарий-разбор (это его работа по умолчанию, владелец не отвлекается).

## 11.3 Режимы доски
- `kanban`: непрерывный поток; в Todo карточки попадают по §11.2; скоуп для релиза фиксируется закрытием приёма + пустой очередью.
- `release`: работа партией по релизу; второй релиз полностью рабочий для кодинга, но релизится (Pre-release→пуш/ПР) только когда активный завершён — блокировку ставит автомат [РЕШЕНО, ответы 14/2, 13/2].
- Режим — свойство доски (settings `board.mode`), переключает владелец или оркестратор по просьбе; переключение пишется в журнал (`settings_change`) [РЕШЕНО, ответы 17/3, 17/4].

## 11.4 Статусы и метка
Как v3 §11.4 + таблица писателей §9.4. Метка кликабельна: running↔suspended(manual) — кликом, кроме release-block [РЕШЕНО, ответ 23/1].

## 11.5 Стоп-кнопка [РЕШЕНО, ответы 22/2, 25/4 — действует последнее]
- Этапы не берут новые карточки; running-агент доделывает текущий этап и передаёт дальше, после чего карточка встаёт `suspended(stop)` и не продвигается следующим этапом.
- Отличать от «стоп релиза» (блокировка мержа в Pre-release, §12.3) — разные рычаги, разные имена на доске.

## 11.6 prev/next и ордер [РЕШЕНО, ответы 25/2, 15/1]
- Дочерняя стартует только когда prev в **Pre-release** (финальное решение; варианты «конец кодинга»/«Done» отменены — §21).
- В релиз берётся связный префикс эпика (1, 1–2, весь) — с хвоста нельзя; проверка в `release.addCards`.
- Override: владелец может перетащить вручную (событие `manual_override`, §9.3); оркестратор — только по запросу. Напоминание тика, если карточка ждёт prev дольше `prevWaitRemindMin` (дефолт 120, [МОЁ]) — закрывает шероховатость notes:507 без таймаута-автомата.

## 11.7 Done и Archive
- Done = пуш в dev + зелёный dev-CI + смерженный ПР в main + зелёный main-CI на ПР [РЕШЕНО, ответ 25/6]. Ручной перенос в Done — confirm + `manual_override` при невыполненных условиях (§9.3, Q10).
- Лимит Done (дефолт 15) — сверх в Archive автоматически тиком [РЕШЕНО, ответ 8/2]; Done/Archive общие, с пометкой релиза и фильтром по релизу в UI [РЕШЕНО, ответ 22/4].

## 11.8 DnD
Везде (полная и боковая панели); валидация App E v2.

---

# 12. Релизы

## 12.1 Модель
Сущности §6.1 (releases + release_check_runs). Поле `release_id` на карточке есть в модели, в UI списка не показывается — релизный вид доски фильтрует [РЕШЕНО, ответ 21/2].

## 12.2 Ветки и топология [МОЁ v2, вопрос Q11]
Настройки со свободным вводом: `sourceBranch` (интеграционная, сюда мержит integrate-сервис; в этом проекте dev), `releaseBranchPattern`, `targetBranch` (здесь main). Поток:
1. Релиз создаётся (status preparing), карточки набираются из Triage/Todo (префикс эпика).
2. Кодеры мержжат срезы в sourceBranch через integrate-сервис (§13.5) — независимо от релиза.
3. При фиксации скоупа (§12.3) релизная ветка **нарезается от sourceBranch** (`release-{date}` или заданное имя; нет ветки — создать только с подтверждением) и дальше живёт отдельно: проверки и пуш идут по ней. Карточки, закодившиеся после нарезки, в этот релиз не попадают (следующий релиз или cherry-pick решением оркестратора с событием).
Это снимает противоречие v3 «ветка создана в начале, а код идёт в dev».

## 12.3 Скоуп, блокировки, два релиза
- `scopeLocked` **per-release** [исправление v3]: все карточки релиза в Pre-release И ни одной карточки этого релиза в todo/in_progress/review/testing. В Канбане без явного релиза: приём закрыт + Todo и In Progress пусты глобально.
- Один активный релиз на пуш/ПР; второй блокируется автомат (`release-block` на входе в Pre-release — статус, не колонка), кодинг продолжается [РЕШЕНО, ответы 13/2, 14/2].
- «Стоп релиза»: запрещает новые мержи в Pre-release (стабилизация), не кодинг.

## 12.4 Релизные проверки
`release.checks: [{name, command, required, timeoutMin, when}]` [РЕШЕНО, ответ 9/4]. База всегда: тесты проекта + guard. Исполнитель — **хост плагина** (child_process с таймаутом, cwd проекта, env из .env-проекта, вывод усекается, числа — exit code + duration + распарсенные passed/failed если команда отдала). НЕ через PTC-песочницу. Каждая проверка — `gate_run` с числами; упала обязательная — фиксер-карточка в тот же релиз (можно несколько параллельно), повтор проверок после фикса [РЕШЕНО, ответ 11]. Редактирование списка — владелец; оркестратор предлагает (свитч §6.7) [МОЁ, вопрос Q4].

## 12.5 CI-адаптер (интерфейс)
```
GitProvider: getBranchCi(branch) -> {status: green|red|pending|unknown, sha, jobs[], runUrl}
             getPrCi(prUrl)    -> то же
             createPr({from,to,title,body}) -> {url}
             mergePr(prUrl) -> {merged}
```
Реализации: `github` (API, токен из settings secret.*, §6.8), `manual` (статус/URL вводит владелец или оркестратор, плагин только таймаутит ожидание). Деградация без токена/без git: `unknown` + честная строка «CI не проверен» в панель и события не пишется зелёным (грабля P-3). Два этапа с таймаутом `release.ciTimeoutMin` (дефолт 10 на каждый) [РЕШЕНО, ответы 21/3, 19/1].

## 12.6 Пуш и ПР
1. Проверки §12.4 зелёные → push source→(нарезанная release ветка уже от source; пушим releaseBranch) в ручном режиме — кнопка владельца, в авто — оркестратор автоматом по `release.autoPush` [РЕШЕНО, ответы 17/2, 20/3].
2. dev-CI зелёный (таймаут; красный → `ci_red`, чинит оркестратор/кодер) → создать **один ПР на партию релиза** (нужен ПР на карточку — она одна в релизе) [РЕШЕНО, ответ 17/2].
3. main-CI на ПР зелёный → мерж: вручную владелец, авто — оркестратор [РЕШЕНО, ответы 20/3, 16/2]. Красный из-за конфликта с main — решает оркестратор [РЕШЕНО, ответ 20/4].
4. Done всем карточкам релиза [РЕШЕНО, ответ 8/5 по смыслу + 25/6].
Конфликты при мерже: последний работавший с кодом; при мерже релиза — оркестратор [РЕШЕНО, ответы 19/3, 14/5].

## 12.7 Отмена
Оркестратор разбирает причину; крайний случай — откат: карточки в Triage, release_id сброшен; ветку и worktree удаляет ТОЛЬКО владелец [РЕШЕНО, ответы 15/4, 14/4]. Ветки кодеров отменённого релиза остаются в source — это уже не релизная забота, чистит integrate/владелец.

---

# 13. Пул, агенты, спавн

## 13.1 Пул
`pool.models[] {model, count, maxWorkers, supportsImages}`, `pool.branch`.
- Предел кодеров = **сумма maxWorkers**; MAX_POOL отменён [РЕШЕНО, ответы 25/1, 13]; сумма 0/пусто → дефолт 1 слот; большая сумма → предупреждение `agents.maxWorkersWarn=12`, не запрет.
- Занятость считается по моделям (имена — метки) [ПРАКТИКА k3670].
- **Семантика count**: источники противоречат (P-16 «кодер ИЛИ ревьюер» vs «пара кодер+ревьюер»). В v4 закладываем настройку `pool.slotSemantics: 'pair'|'exclusive'` с дефолтом `pair` (штука = кодер+ревьюер, maxWorkers ограничивает кодеров) и выносим в Q1 — код спавна обязан читаться из этой настройки, а не из константы, чтобы переключение было одной строкой. UI-карточки — модели с `supportsImages`, если есть в пуле, иначе любая [РЕШЕНО, ответы 5/5, 4/2].

## 13.2 TTL и пересоздание
`agents.maxSessionMinutes=60`, `agents.maxContextTokens=0` (выкл, пока runtime не отдаёт usage) [РЕШЕНО, notes:183-187]; пересоздание новым именем в том же worktree: release lease → acquire → sync; возраст — от первого start-замера; при пересоздании замер не закрываем молча — пишем `agent_respawn` и пинок «продолжи с места» новому потоку.

## 13.3 Спавн решает сервис (полный алгоритм — Приложение A v2)
Вход — только данные БД + настройки: очередь Todo по релизу/доске, статусы, prev, pendingAck, свободные слоты по моделям с учётом slotSemantics, TTL-возрасты, **бюджет ошибок** (если за последние N карточек доля красных событий выше порога — спавнятся только ci-red/процессные, остальные ждут; числа — Q7), стоп-кнопка, режим доски. На выходе: `{card, model, role, agentName, worktree}` или `{idle, reason}` — причина простоя пишется событием (`spawn_idle` с причиной) [ПРАКТИКА: простой без причины — проблема guard].
Роли: coding — кодер; accept после coding — ревьюер (другой агент, при needs_images — с картинками); testing (full) — тестировщик. Обобщение v3 `chooseNext` — `chooseForStage(card, stageRole, pool, store, now)`.
Интерфейс к DSH: сервис спавна вызывает сабагентный API хоста (Приложение L.4: провайдер spawn инструмента `subagent`, modelSelection/modelDiscovery включены в пресете) — если прямой программный вызов из сервиса недоступен, fallback: сервис пишет задание (`spawn_request` событие + бриф), оркестратор поднимает поток по этому решению одной командой (решение — данные, рука оркестратора — только вызов). Граница проверяется спайком §L.

## 13.4 Ретраи и сбои провайдера [РЕШЕНО, notes:274-282]
classify: 429→rate_limit, 401/403→auth, 5xx/408/timeout→server. Повторы 10/30/60с, до 3. **Смена модели только при `automation.failoverModels=true`** (дефолт false: исчерпал повторы — поток встаёт с сообщением владельцу). События `provider_error/recovered`; замер не закрывается; guard не краснеет. Пинок шаблонной фразой без генерации модели (P16).

## 13.5 Интеграция срезов (новый сервис v4)
Отдельный сервис плагина (логика портается из проектного `integrate.mjs`, ядро не зависит от проекта): берёт готовый срез кодера (ветка+worktree), проверяет список файлов по git diff автоматически (грабля №20), мержит в sourceBranch, пишет `integrate_ok`/`integrate_refusal` с причиной enum (dirty|files|ci|conflict) и временем до успеха — это топливо боли №1 в §15. Конфликт разрешает последний работавший с кодом; непонятно — оркестратор [РЕШЕНО, ответ 14/5]. Без этого сервиса события integrate_* некому писать, а петля §15 слепа — поэтому сервис явный, а не «оркестратор сам».

## 13.6 Живой статус агента [РЕШЕНО, notes:284-300]
Тик опрашивает инфраструктуру (не агента!): runtime-статус сессий сабагентов, если API доступен (спайк L.4); иначе — lease heartbeat worktree + время последней записи в журнал событий/замер. Пишет в agents: status, last_seen_at, last_action_at/label. Завис (нет действий > `agents.stalePingMin`, дефолт 10 [МОЁ]) → пинг заготовленным шаблоном; формат ответа агента проверяется регуляркой без модели. В панель — чип «идёт/висит/ждёт/упал + последний инструмент + время».

---

# 14. Метрики

## 14.1 Что собираем
Таблица этапов из v3 §14.1 сохраняется (запуск/кодирование/сдача/итерация/ревью/CI/доска/пул/гипотезы/экономика) + источники из notes:605-617 (`board_rollback`, `test_run`, `guard_hit` с минутами починки, `review_return`, `integrate_refusal`). Все метрики считаются из events+measurements; stage-минуты — с учётом `stages_source` (§10.4). Токены — только если runtime отдаёт usage, иначе null честно виден [РЕШЕНО, notes:489].

## 14.2 Лучшие практики
Как v3 §14.2 (flow efficiency, lead/cycle p50/p85/p95, WIP-aging, handoff, rework, escaped defects, DORA CFR/MTTR, throughput, queue per stage, review depth, test signal, churn, context growth). Применение: эстимация (k по C×модель×тип×роль; замеры с разгоном исключаются; уровень доверия печатается) — калибровка существует (k4595), в плагине — переиспользуем её логику как сервис, а не переписываем; регулирование WIP — по queue/flow efficiency; выбор рычагов — только §15.1.

## 14.3 Бэкфилл
Метрики за старые периоды — из бэкфилла JSON-журналов (§M.2), иначе петля и калибровка стартуют с пустого окна, а не с 150+ карточек истории [РЕШЕНО, notes:265]. Двойной учёт на переходный период запрещён: источник правды на момент среза указывается в результате запроса (pre/post cutover).

---

# 15. Экспериментальная петля

## 15.1 Метрики, влияющие на выбор рычага
Влияют атрибутируемые, быстрые, с числовой ценой: `integrate_refusal_rate`, `rework_rate` (review_return/ready_for_accept), `guard_hits[rule]`, `ci_red+MTTR`, `agent_churn`, `start_lag`, `queue_time`, `provider_errors`, `board_rollback_rate`, `test_run failure rate`. Результатные (throughput, lead time) и медленные (test signal) на выбор рычага не влияют — только в панель/планирование. **Боль = value × weight × (1 + uncertainty)**, веса — `experiments.painWeights` в settings БД [РЕШЕНО свитч в БД, ответ 4/3].

## 15.2 Конвейер
событие (с rulesVersion и arm) → агрегаты SQL за окно 30 дней (`queries.mjs`, сервис метрик) → значение + n + CI (кластерный bootstrap по карточкам) → боль → ранжирование рычагов Thompson sampling (априоры в `experiments.priors_json`).

## 15.3 Рычаги (12, из PROCESS-NOTES:621-637 — внесены в спеку)
| # | Рычаг (ключ настройки) | Варианты | Метрика | Решающее правило |
|---|---|---|---|---|
| 1 | `stages.required` | обязательно / нет | доля итераций с первого раза | ≥10 п.п. |
| 2 | `agents.maxSessionMinutes` | 60 / 45 | total_min, падения | медиана −10% при 95% CI |
| 3 | `review.wipLimit` | 3 / 1 | queue Review, MTTR | −20% queue |
| 4 | `slice.maxFiles` | 5 / 3 | implement_min, rounds | меньше rounds |
| 5 | `retry.backoff` | 10/30/60 / 30/60/120 | восстановление провайдера | меньше провалов |
| 6 | `brief.injectLimit` | номера H / с текстом | повторные нарушения | −50% повторов |
| 7 | `integrate.preCheck` | авто-список файлов / ручной | integrate_refusal | 0 отказов по файлам |
| 8 | `worktree.syncBeforeCommit` | да / нет | ложные красные guard | −80% |
| 9 | `release.pushBy` | owner / auto | готовность→пуш | −50% времени |
| 10 | `pool.maxWorkers` | 1 / 3 на модель | throughput, токены/карточка | больше без роста токенов |
| 11 | `agent.reuse` | переиспользовать / новый | total_min, качество | дешевле без падения |
| 12 | `done.limit` | 15 / 10 | откаты, потери | 0 откатов |

Каждый эксперимент: пре-регистрация в `experiments.decision_rule_json` (метрика, направление, порог, n_stop ≥15 карточек или ≥50 событий на руку, кто чинит при провале); рука — `hash(cardId+expId)%2`; события несут `exp_id`, `arm`, `rules_version`.

## 15.4 Выходы и алгоритм
Выходы ровно четыре: **adopt** (95% CI эффекта не пересекает 0 в нужную сторону → флаг принят + один путь §15.6), **revert** (CI пересекает 0/эффект наоборот → флаг откачен, дисперсия в априор), **extend** (n < n_stop — собираем дальше), **set-aside** (нет данных/рычага). Шаги: триггер (каждые 5 итераций или кнопка) → метрики окна → боль → кандидат (Thompson по P(эффект>0)×E|эффект|/стоимость; одновременно ≤2 экспериментов) → пре-регистрация → прогон (рука per-card, §15.5) → кластерный bootstrap по карточкам при n_stop → решение → запись + доклад в панель/ретро. Пример с числами — v3 §15.5 в PROCESS-NOTES (integrate_refusal −24%, CI [−41%,−6%] → adopt).

## 15.5 Эффективные правила per-card [МОЁ — ключевой механизм v4]
Настройка глобальна, рука эксперимента — per-card. Поэтому сервисы НЕ читают settings напрямую в местах, зависящих от рычага: `effectiveSettings(cardId, key)` = если есть running experiment по ключу и hash(cardId+expId)%2 == armB → значение руки B, иначе глобальное. `rules_version` события = хэш именно эффективных значений на момент события. Точки применения: spawn (choosing model/slot/TTL/reuse), brief (injectLimit), integrate (preCheck), runner (stages.required), release (pushBy), board (done.limit архивация). Без этого слоя A/B невозможен — в v3 он отсутствовал.

## 15.6 Путь подтверждённого улучшения (три пути)
**Карточка** (нужен код/настройка) / **инжект** (одна строка ≤200 симв.: «правило: что делать (число, карточка-источник)», пишет оркестратор из отчёта, не агент; лимит 10 строк, вытеснение с записью) / **практика** (`docs/practices.md`). Подтверждённая теория без пути — красный guard (существующее правило проекта, сохраняем).

## 15.7 Где видно
БД experiments + секция панели «Эксперименты» (§17.2): идущие (с CI), принятые (с эффектом), откаченные, бэклог по ожидаемой ценности информации, бюджет ошибок. Экспорт в JSONL — только по запросу (не второй источник правды).

---

# 16. Инструменты оркестратора

## 16.1 Канонический контракт и актор
Канон — Приложение K (подчёркивания: `card_find`, `flow_event`, …): эти имена совпадают со стилем DSH-инструментов (`kanban_get`, `subagent`), точки из v3 §16.1 отменены. Форма инструмента DSH (Приложение L.2): `{name, description, parameters( JSON Schema), output{schema, render}, execute(args, exec)}`; `exec` даёт актора: наличие `exec.agent.session` = агент, отсутствие = пользователь/оркестратор-сессия; workspace определяется из exec-контекста (паттерн kanban `workspaceOfExec`). Сервис акторов: `actorKind(exec) -> user|lead|agent` + имя агента для source/ack. Мутации пишут событие с actor и rulesVersion; опасные требуют `confirm:true`; все мутации — через command receipts (§6.4).

## 16.2 Группы (полный список — Приложение K)
Доска/карточки (`card_*`, `epic_*`), флоу и релизы (`flow_event`, `release_*`), пул (`pool_*`, `spawn_request`, `agent_status`), спавн/потоки (`stage_report`, `agent_ping`), настройки (`setting_*`, `setting_propose`), метрики/петля (`metric_*`, `experiment_*`), Соул (`soul_*`), проверки/CI (`check_run`, `ci_status`), обслуживание (`tick_report`, `log_tail`, `backup_*`, `prune_run`, `board_import`, `notification_ack`). Агентские инструменты (`stage_report`, `review_verdict`…) разрешены только актору-агенту своей роли по своей карточке; агент не двигает карточки и не меняет настройки (§16.4).

## 16.3 Правила (как v3 §16.4 + App K)
Ответ — для отчёта (поля + числа + ссылка); ошибки с подсказкой («k9999 не найдена. Похожие: …»); идемпотентность повторов; никаких `exec/sql/edit_file` инструментов; опасное без confirm не делается.

---

# 17. UI

Полная спека вида — UI-SPEC.md (S1–S10) в notes; модель данных UI — UI-DATA-MODEL. Экраны: полная панель (Доска·Метрики·Журнал·Настройки), боковая (компактная, полный функционал, Triage/Done-Archive выезжают, guard не отсвечивает), drawer карточки «наезд», тосты + центр уведомлений. Цвета/анимации — UI-SPEC §2–§6 как есть.

## 17.1 UI-SPEC/UI-DATA-MODEL v1.1: дыры закрыты правкой спек (17.12)
По сверке v3→v4 в UI-SPEC 1.1 и UI-DATA-MODEL 1.1 внесено: релизный свитчер и статус-строка скоупа (S2), тумблер «Ручной режим» + стоп-кнопка (S2 тулбар, S7 иконки), действия Pre-release в шапке колонки (S2), разделы «Флоу и типы» и «Эксперименты» в S6 + блок экспериментов в S4, retention-поля и лимит 1 ГБ + backup/restore в «Данных» (S6), свитчи автоматизации (`agentCannotChangeSettings`, `sandboxWrite`, тик, бюджет ошибок) в S6, drawer-поля (дедлайн, причина blocked, коммит/ПР, живой чип агента) в S3, история версий Соула со снапшотами и restore в S6.8; модель данных дополнена полями blockedReason/dueAt/needsImages/prUrl/commitRef, actor/expId/arm события, lastSeen/lastAction агента, stagesSource, scopeLockedAt, права backup/prune и release.checks. Осталось мокапам в `provisions/orchestrator-panel/` отставание от 1.1 — обновляются в срезе D, не правкой спек.

## 17.2 Соул ролей [РЕШЕНО, notes:827-834 → §17.1 UI-SPEC S6.8]
Роли coder/reviewer/tester/orchestrator; Соул владельца (`soul_versions` снапшоты, §6.1) + вставки оркестратора отдельным слоем; сборка брифа `Соул → вставки → инжект → задание → карточка`; агент Соул не меняет (предлагает вставкой только оркестратор, текст владельца — только владелец). Частично заменяет инжект: продублированное в Соуле правило инжектом не дублируется (проверка при сборке — [МОЁ] по хэшу нормализованного текста строки).

## 17.3 Вложения, уведомления, realtime
Вложения: UI сразу (drag&drop, превью, лимиты §6.5), бэк — таблица+файлы §6.5 в этом же срезе D (не «потом» — поле в модели уже в §6). Уведомления: по умолчанию только требующие действия; строка в чат + тост + звук по матрице настроек (App G). Realtime: клиент получает события через роуты/подписки плагина (Приложение L.3) — конкретный транспорт (polling vs push) фиксирует спайк; оптимистичный UI с откатом при ошибке (App J).

---

# 18. Декомпозиция и приёмка срезов

Порядок v4: **S0 спайк → C0 schema v3 → A инструменты → B сервисы (тик/спавн/integrate) → B2 релиз/CI-адаптер → D1–D4 панель → E preset+упаковка → F миграция**. Петля (B3) — после B, когда события текут. Зависимости: S0 → C0 → A → B/B2 → D; E можно параллельно D (пресет уже есть, дополняем); F — когда доска одна.

| Срез | Что | Приёмка |
|---|---|---|
| **S0 DSH-спайк** (C2) | Проверки по Приложению L.9: регистрация tools+актор, таймер/хуки, спавн из сервиса или fallback, session-тайминги сабагентов, клиент-роуты, plugin_manager install/uninstall чернового пакета | Отчёт-таблица «возможность → факт API/фолбэк»; скелет пакета ставится и снимается без следов; таймер пишет tick в пробную БД; решения по §20 TBD закрыты или честно переведены в фолбэки |
| **C0 schema v3** (C3) | §6 целиком: семантические колонки, receipts, downgrade-запрет, валидация settings, шифрование, token-контракт | Миграция v2→v3 на фикстуре без потерь; downgrade падает с ошибкой; backup перед миграцией создан; store-тесты зелёные |
| **A инструменты** (C3) | Приложение K поверх store+сервисов (без UI): актор, confirm, receipts, propose-свитч | Контрактные тесты на каждый инструмент (temp-БД); агент не может settings.set и двигать карточки; повтор мутации идемпотентен |
| **B сервисы** (C3) | Тик v2 (App B), guard-сервисом, spawn v2 (App A), integrate-сервис, live-status, tmp-лифайкл | Тик без LLM; chooseNext на фикстурах по всем веткам (стоп/бюджет/prev/slotSemantics); integrate пишет refusal-причины; TTL-пересоздание автоматически |
| **B2 релиз/CI** (C3) | Releases §12: топология веток, GitProvider (github+manual), проверки хостом, ПР-цикл | На фикстурном репо/фейковом провайдере: scope lock → checks → push → PR → CI green/red → Done; manual-режим без токена работает |
| **B3 петля** (C3) | queries.mjs, боль, Thompson, bootstrap, effective settings (§15.5) | Сквозной тест: событие→рука→bootstrap→adopt/revert на синтетике; провал A/B откатывает флаг |
| **D1 панель-каркас+доска** (C3) | S1/S2/S7: тулбар со всеми рычагами, релизный свитчер, 8 колонок, DnD с валидацией, стопка эпика | Все экраны по чек-листу UI-SPEC S1/S2/S7; DnD владельца/оркестратора по App E; тёмная+светлая |
| **D2 карточка** (C3) | S3 drawer: описание, комментарии+ack, история, вложения, поля §17.1/7 | Комментарий requires_ack проходит круг ack; вложения дропятся/удаляются в пределах лимитов |
| **D3 настройки+Соул** (C3) | S6 все разделы incl Эксперименты/редактор типов, S6.8 Соул с историей версий | Валидация ключей запрещает невалидное; свитч агента виден и работает; откат Соула по версии |
| **D4 метрики/журнал/уведомления** (C3) | S4 (incl секция экспериментов), S5 журнал, S8 тосты/центр/звук | Метрики считаются из событий; уведомления только по матрице; realtime или poll — как решил S0 |
| **E preset+упаковка** (C2) | Пресет дополнен плагином, persona v2, bundle в профиль, README плагина, версия/совместимость | В новой сессии с пресетом инструменты доступны, актор определяется, mode подписан |
| **F миграция** (C3) | Приложение M: импорт доски+вложений, бэкфилл журналов, настройки из process-config, waivers retirement (§N.3), панель старой доски отключена, JSON только import/export | Нет второго писателя; история импортирована с числами сверки (карточек/комментов/замеров N→N); guard чист; rollback-план = backup §6.6 |

## 18.1 Что убрано из v3-декомпозиции
Монолит D разрезан на D1–D4; в B добавлены spawn/integrate/live-status (раньше были растворены); петля выделена в B3; спайк S0 вынесен отдельно и предшествует C0 (его исходы влияют на §5.2/§13.3/§16.1). Срезы A/B из состояния Triage (k4709/k4711) переоткрываются после C0 — их scope в задачах надо переписать под §7/§16/App K/B.

---

# 19. Критерии готовности процессов к миграции

Чеклист владельца (notes:133-139, 700-724) со статусом на 17.12:

| # | Критерий | Статус |
|---|---|---|
| 1 | Доска — один писатель, расхождений нет | Частично: предупреждение+guard; структурно — только срез F |
| 2 | Итерация без обходов: stage автоматически, ownerApprovals не нужен | В работе (k4612, #12 авто-stage) |
| 3 | Снимок/evidence без чистого HEAD; пуш-гейт не блокирует доску | В работе (k4614 #13, k4612 #14) |
| 4 | Пул и имена честны (TTL k4603, нормализация #15) | TTL влито; нормализация — k4614 |
| 5 | Ускорители живут 5 итераций без ручных обходов | Измеряется после #12–#17; счётчик — задача на скрипт-подсчёт строк «обход/owner-ok/stages-na/force-reason/no-verify» в журналах [МОЁ: отдельная C1-карточка] |
| 6 | Guard-правила стабильны между итерациями | Наблюдается |
| ✓ | БД: node:sqlite есть, схема согласована (v3 §6), слой-интерфейс описан | Да (k4636 + этот раздел) |
| ✓ | Формат событий потоков согласован и записан в схему | Да (k4638 + §10.2) |
| ✓ | Типы карточек и флоу определены | Да (§8, ответы 4/1–2) |
| ✓ | Свитч настроек: где хранится | БД проекта (§6.7) [РЕШЕНО ответ 4/3] |
| ✓ | Папка .dsh git-ignore по умолчанию | Да (ответ 2/3) |
| ○ | Миграция старой доски: план | План — Приложение M; исполнение — срез F |
| ○ | Песочница PTC: дизайн | Дизайн есть (k4675); запись/write-семантика — §6.4/L.7 после спайка |
| ○ | Шифрование: схема и ротация | Схема §6.8; ротация — процедура там же, тест — App H |
| ○ | Лимит БД 1 ГБ: PRAGMA-размер, пороги, prune, архив | §6.6 спроектирован; реализация — C0/B |
| ○ | Token-авторизация: контракт + тест «без токена нельзя» | §6.8 спроектирован; реализация — B/E |
| ○ | Grill эпика проведён, декомпозиция уточнена | Да (k4642 + v4) |

Эпик не стартует исполнением F, пока строки 1–6 не закрыты числами; срезы S0–D можно делать раньше (они и есть путь закрытия).

---

# 20. Риски и оставшиеся заглушки

| Риск | Смягчение в v4 |
|---|---|
| DSH API отличается от предположений Приложения L | S0-спайк с фолбэками по каждой возможности (таблица L.2); ядро (store/engine/runner) не зависит от DSH |
| Два писателя на переходе | Панель старой доски не используется после F; до F store — сайдкар, живой писатель один (старый) |
| Потеря истории при миграции | §M сверка N→N + backup §6.6 + rollback |
| Расползание ядра проектной логикой | `release.checks`/команды — в настройках проекта; тест «в ядре нет проектных путей» в App H |
| Слишком сложный флоу-конфиг | Валидатор §8.5 + пресет extends; минимум lite/standard |
| Тестировщик дублирует ревьюера | Разделённые зоны §4.4–4.5; тестировщик только full |
| Пере-инженерия до стабилизации | §19 гейт; срезы малы (P15) |
| Переполнение контекста оркестратора | TTL/пересоздание, спавн сервисом, события вместо текста |
| Stage-тайминги недоступны из session-событий сабагентов | Fallback self-report §10.4; честность через stages_source |
| Секрет-ключ потерян | Токен перевыпускается в панели; БД коду доступна, секреты — нет (не наоборот) |

Остаточные TBD после v4 (только факты, не проекты): точные имена методов Cordis для таймера/хуков/спавна из сервиса (S0); транспорт realtime в клиент (S0); usage контекста сабагента (runtime); стоимость Testing в токенах по типам (замер на пилоте full-карточки).

---

# 21. Реестр решений (консолидация PROCESS-NOTES)

Действующие решения (источник → где в спеке): плагин глобальный/состояние на проект (1/2→§1.3); SQLite+WAL, интерфейс-абстракция под HTTP/MCP (2/1–2→§5,§7); папка состояния git-ignore (2/3→§6); свитч в БД, агент только предлагает (4/3, 2/5→§6.7); секреты шифровать, fallback открытый текст+предупреждение (6/2→§6.8); **БД ≤1 ГБ, prune по объёму** (6/3→§6.6); token-авторизация сразу (6/4→§6.8); PTC честный код в песочнице, переключатель write full/confirm (6/1, 22/6→§6.4,L.7); сообщения потоков в БД, явные правила приёмки (3/2→§10); типы дефолт feat/bug с Testing, расширяемо (4/1→§8); attention owner/auto, карточка едет сама (4/2, 11→§8–9); UI-карточки моделям с картинками, иначе любым (4/2, 5/5→§13.1); MAX_POOL отменён, предел = сумма maxWorkers (13, 25/1→§13.1); **один оркестратор на все релизы** (22/2→§6.7); пул между релизами пополам в идеале (22/3→App A); **prev/next ждёт Pre-release** (25/2→§11.6); пресеты без owner по умолчанию (25/3→§8.3); стоп = Suspended, этап не берёт (25/4→§11.5); Testing после Review (25/5→§8.2); Done = dev push+dev-CI+PR merged+PR-CI (25/6→§11.7); ветки свободным вводом, создание с подтверждением (25/7→§12.2); «горшочек» переименован в «Приём из Triage», блокирует только приём, ставит владелец/оркестратор по просьбе (17/1→§11.2); режимы Канбан/Релиз — всей доски (17/2→§11.3); второй релиз кодит, не релизится (14/2→§12.3); ПР на партию, 1 карточка=1 релиз для поштучного ПР (17/2→§12.6); CI-таймауты 10 мин на этап (21/3→§12.5); продукт на паузе до плагина — временное операционное правило, не часть плагина (notes:321).

**Отменённые варианты (не действуют):** prev ждёт конец кодинга (24) и Done (старые шероховатости) — отменены 25/2; лимит БД 2 ГБ в v3/UI-SPEC — отменён 1 ГБ; пресеты с owner по умолчанию (v3 таблицы) — отменены 25/3; Testing возвращает в review (v3) — отменено 13/6 (возврат кодеру); автоматический Triage→Todo сервисом (v3 §5.2) — отменён 15/5+16/5; MAX_POOL cap — отменён 13/25; failover-модель по умолчанию — выключен (ответы 13/7, UI-4/5).

---

# 22. Открытые вопросы владельцу

Каждый: моё предложение в спеке уже заложено (код от этого не встанет), ответ меняет одну настройку/правило. Обсуждаем по порядку после приёмки v4.

- **Q1. Семантика слота пула.** Предложение: `slotSemantics` с дефолтом `pair` (кодер+ревьюер на штуку, `maxWorkers` ограничивает кодеров). Альтернатива P-16: `exclusive` (кодер ИЛИ ревьюер). Какая верна?
- **Q2. Column-id.** Предложение: семантические (`triage|todo|…`), легаси маппится при импорте. Ок?
- **Q3. Вложения.** Предложение: файлы в `.dsh/attachments/`, не BLOB. Ок?
- **Q4. Кто редактирует release.checks.** Предложение: владелец; оркестратор — только propose. Ок?
- **Q5. «Приём из Triage» открыт — что происходит?** Предложение: ничего автоматически; рычаг лишь разрешает перенос вручную/по запросу. Подтвердить?
- **Q6. prev/next override.** Предложение: только владелец руками; оркестратор — по запросу владельца. Ок?
- **Q7. Бюджет ошибок спавна.** Предложение: порог в настройках; дефолт — при ≥30% красных событий за последние 20 карточек спавним только ci-red/процессные. Числа?
- **Q8. Stage-тайминги.** Предложение: инвестировать в хуки/session-события (S0 проверит), self-report — фолбэк. Ок?
- **Q9. sandboxWrite по умолчанию.** Предложение: `full` для обычных данных, `confirm` — для записи настроек. Ок?
- **Q10. Ручной Done мимо условий релиза.** Предложение: разрешён с confirm + `manual_override` в журнале. Ок?
- **Q11. Топология веток.** Предложение: release-ветка нарезается при фиксации скоупа (§12.2). Ок?
- **Q12. Backup.** Предложение: ежедневно, хранить 7 копий в `.dsh/backups/`. Ок?
- **Q13. Деление пула между релизами.** Предложение: по приоритету этапов (ci-red/process first), без жёсткой половины; «пополам» только при равных пайплайнах. Ок?

---

# Приложение A. Спавн v2: алгоритм выбора по данным

```
function chooseForStage(card, role, {store, pool, settings, now}) {
  // 0) глобальные ворота
  if (settings.board.stop)            return idle('стоп-кнопка нажата')
  if (errorBudgetExceeded(store))     return onlyCiRedOrProcess()   // Q7
  // 1) карточку можно брать?
  card = fresh(store, card.id)
  if (card.status in [suspended, blocked, done, failed]) return idle(card.status)
  if (prevId && columnOf(prev) != 'pre_release' && !manualOverride(card.id))
                                        return idle('prev ждёт Pre-release')
  if (pendingAck(card.id, agentFor(role))) return idle('нет ack обязательных комментариев')
  // 2) слоты по моделям с учётом slotSemantics и maxWorkers
  free = pool.models.map(m => ({model, images: m.supportsImages,
     freeCoders: m.maxWorkers - busyCoders(m.model),
     freeSlots:  slotSemantics==='pair' ? m.count - busy(m.model)
                                        : m.maxWorkers - busyCoders(m.model)}))
     .filter(m => role==='coder' ? m.freeCoders>0 : m.freeSlots>0)
  // 3) модель под роль и картинки
  slot = free.find(m => !card.needs_images || m.images) ?? free[0]
  if (!slot) return idle('нет свободного слота под роль/картинки')
  // 4) агент: переиспользовать того же (та же карточка+роль, не старше TTL) или новый
  agent = reusableAgent(card, role, slot.model, settings) ?? newAgentName(role, slot.model)
  return {card, model: slot.model, role, agent, worktree: leaseFor(agent, store)}
}
```
Правила: приоритет очереди — ci-red, process, product; внутри — P0..P3, orderNo эпика, старшая раньше. Между релизами слоты делятся по приоритету этапов (Q13). Возраст/TTL — §13.2. Причина idle пишется событием `spawn_idle`. Выбор следующей карточки из Todo — тот же ранкер по списку eligible (не заблокированные, без открытого потока).

# Приложение B. Тик v2 (сервис без LLM, 60 с настраивается)
1. reconcile: In Progress без открытого замера → событие + вернуть в Todo; открытый замер без карточки → закрыть с причиной; расхождение column↔flow-состояния → `board_rollback` + сверка с журналом.
2. Live-status агентов (§13.6): опрос инфраструктуры → agents.status/last_action; завис → шаблонный пинг; мёртв → `agent_fail` + пересоздание задания.
3. TTL/контекст: старше порогов → `agent_ttl` (пересоздаёт spawn, не тик).
4. CI: ветка источника и активный ПР; красный → `ci_red` (+пометка карточек скоупа), зелёный после красного → `ci_green` + MTTR. Таймауты этапов → `pr_ci_timeout`.
5. Хвост пуша: source впереди origin дольше порога → `push_overdue`.
6. Релизы: скоуп закреплён → статусы checks; упала обязательная → `gate_failed`; второй активный релиз — reminder по `release.blockRemindMin`; карточки ждут prev дольше `prevWaitRemindMin` → reminder.
7. Напоминания: suspended(manual) дольше `suspended.remindMin`; release-block дольше `release.blockRemindMin`.
8. Ресурсы (App N): tmp старше TTL/больше бюджета → почистить с журналом; worktree без живой карточки → событие (не снос без владельца); Done сверх лимита → Archive.
9. Хранилище (§6.6): размер >900 МБ → prune до ≤700 МБ + архив; backup по расписанию.
10. Уведомления: события, требующие действия → тост/чат/звук по матрице (App G), дедупликация 10 мин.
Каждая проверка изолирована (ошибка → `tick_error`, тик продолжается); повторы идемпотентны по окну (receipt/ключ окна в payload). Тик никогда не зовёт модель и не спавнит сам — спавн делает spawn-сервис по событию тика/запросу.

# Приложение C. Sequence: путь карточки
Владелец создаёт в Triage → оркестратор разбирает (оценка, дети, ордер, контракт) → перенос в Todo вручную/по запросу → тик/запрос → `chooseForStage` → spawn (бриф: Соул роли → вставки → инжект → задание → карточка+pendingAck; замер открыт) → агент: started(readAck) → stage-события → коммит в свою ветку → ready_for_accept → integrate-сервис (ok/refusal) → runner (auto по checks / owner decision) → Review: ревьюер `review_verdict` → Testing (full): тестировщик `test_verdict`, возврат — кодеру → Pre-release → scope lock → release checks → push → dev-CI → PR → main-CI → merge → Done → Archive (тик по лимиту). Каждый шаг — событие; владелец в любой момент: карточка, стоп, блокировки, настройки.

# Приложение D. Релиз v2 (алгоритм)
create(настройки веток) → addCards (только Triage/Todo этого скоупа; эпик — префикс; занятая другим релизом недоступна) → кодинг мержится integrate в sourceBranch → все карточки релиза в Pre-release ⇒ scopeLocked (per-release) → нарезать releaseBranch от source (confirm если нет) → checks хостом (`gate_run`) → упала обязательная ⇒ фиксер-карточки в релиз, повтор → push releaseBranch (owner/авто) → dev-CI (10 мин) → PR release→target (авто оркестратор/кнопка) → main-CI (10 мин) → merge (owner/авто; конфликт — оркестратор) → Done всем. Отмена — §12.7. Детали и адаптер — §12.5.

# Приложение E. Доска: переходы и DnD v2
Кто двигает: сервис (runner) — только переходы флоу; оркестратор — owner-этапы и переходы по флоу; владелец — любые колонки DnD (с `manual_move`; в Done — confirm+override §9.3); агент карточки не двигает. `canDrop(card,target,actor)`: user→ok(manual_move); lead→ok если переход по флоу или owner-шаг, иначе тост-причина; agent→запрещено. Внутри колонки — position; внутри эпика — orderNo (перетаскивание пересчитывает prev). События доски — как в реестре §10.1.

# Приложение G. Уведомления
По умолчанию включены только требующие действия (нужно решение, красный CI, релиз готов к пушу, provider_error исчерпал повторы, agent_fail) — чат-строка «⚠ …» (не будит оркестратора без нужды) + тост 360px до 2 действий, 6 с + звук по настройке (click/uwu/none, громкость). Остальные — настройками (матрица событие×канал). Дедупликация (карточка+событие, 10 мин — обновить, не плодить). Центр уведомлений — колокол с бейджем.

# Приложение H. Тест-стратегия
unit: store-репозитории, движок, runner, песочница (побег constructor/import, лимиты, write-семантика §L.7), тик, chooseForStage, effective settings. Контракт: каждый инструмент App K — аргументы/ответы/события/актор/идемпотентность. Интеграция: событие→runner→store; integrate refusal; релизный цикл на фейковом GitProvider. Миграция: v2→v3 и старая доска→SQLite на фикстурах с N→N сверкой; downgrade падает. Безопасность: песочница; token-auth («без токена с чужого адреса нельзя»); агент не меняет настройки; секрет не попадает в экспорт/логи. Эксплуатация: backup→restore drill на копии; prune с порогами 700/900; tmp-TTL. Процесс: guard --strict, dispatch/lease/worktree (существующие сюиты). UI: мокапы по UI-SPEC + визуальная проверка владельцем. Правило: тест на каждое поведение спеки, где есть код.

# Приложение I. План внедрения
Фаза 0 (стабилизация §19): #12–#17, 5 итераций без обходов (счётчик — отдельная C1). Фаза 1: S0 спайк → C0 schema v3 → A инструменты. Фаза 2: B сервисы (тик, spawn, integrate, live-status) + B2 релиз/CI-адаптер. Фаза 2.5: B3 петля (когда события текут). Фаза 3: D1→D4 панель. Фаза 4: E preset+упаковка (параллельно D допустимо). Фаза 5: F миграция (App M) + waivers retirement. Внутри фаз срезы параллелятся по worktree; зависимости S0→C0→A→B→D→F.

# Приложение J. Действия UI и их обработка
Общая схема: клик/драг → оптимистично → инструмент → ok: событие+подтверждение; err: откат + тост с причиной. Действия v3 (22 шт.: DnD, статус-клик, тумблеры режим/приём/ручной/авто-пуш/стоп, релиз: создать/добавить/проверить/залить/заблокировать, карточка CRUD+комментарии+ack+вложения, эпик дети/порядок, настройки, Соул+вставки, фильтр/поиск) дополнены v4: **23. Переключить релиз** (свитчер S2) → `board_release_switch` (локально UI, событие не пишется — вид, не данные); **24. Кнопка «Проверить релиз»** в шапке Pre-release → `release_checks`; **25. Стоп-кнопка** → `board_stop` (status stop всем активным). Опасные (залить, заблокировать, Done, prune, restore) — confirm с числами («в релизе 5 карточек, пуш отправит N коммитов»).

# Приложение K. Канонический список инструментов (underscore)
| Инструмент | Аргументы → ответ | Кто |
|---|---|---|
| card_find | query?,column?,status?,type?,agent?,model?,release?,tag?,parent?,limit? → Card[] кратко | все |
| card_show | id → карточка+комментарии+дети+события | все (агент — только своя) |
| card_create / card_change / card_comment / card_ack / card_move / card_status / card_attach | по §16/App F → карточка/событие | владелец/оркестратор; ack — агент своей |
| epic_children / epic_stack / epic_reorder | parent, дети/порядок → Card[] | оркестратор/владелец |
| flow_event | card,event,decision? → {ok,state} | оркестратор (owner), система (auto по checks) |
| stage_report | card,stage,sec?/timestamps?,summary → accepted | агент потока |
| review_verdict / test_verdict | card,verdict,numbers,notes → событие | ревьюер/тестировщик |
| spawn_request | card?,role? → {decision по данным} | оркестратор (просит) |
| agent_status | agent?/card? → живой статус §13.6 | все |
| agent_ping | agent → {sent шаблон} | сервис/оркестратор |
| release_create / release_scope / release_show / release_checks / release_push(confirm) / release_block / release_cancel(confirm) | → Release/проверки/ПР | владелец/оркестратор по настройкам |
| pool_show / pool_change | → пул (change: свитч) | владелец |
| setting_show / setting_change / setting_propose | ключ→значение; change по свитчу | владелец/оркестратор; агент только propose |
| metric_show | from?,to?,metrics? → числа | все |
| experiment_list / experiment_start / experiment_stop | → Experiment | оркестратор/владелец |
| soul_show / soul_insert / soul_set(владелец) / soul_restore | → RoleSoul/версии | владелец/оркестратор |
| check_run | stage/card или release → результаты | система/оркестратор |
| ci_status | branch/pr? → статус адаптера | все |
| tick_report / log_tail | → отчёт/события | оркестратор/владелец |
| backup_create / backup_restore(confirm) / prune_run(confirm) | → результат с числами | владелец |
| board_import | источник → отчёт сверки N→N | владелец |
| notification_ack | id → ok | владелец/оркестратор |

# Приложение L. Интеграция с DSH API — как усилить плагин

Фактическая база (проверено в профиле `~/.dsh/profiles/desktop`, cordis.patch.yml + package.json, 17.12): пресет `orchestrator` уже собран на `@deepseek-ai/dsh-agent-preset` с плагинами persona, instructions, jobs/schedule, skill, goal, plan-mode и compaction (isolate-группы), делегированием (spawn+fork сабагенты, workflow-ptc, tool-workflow), PTC-исполнителем с лимитами (maxParallelSubCalls 10, 1024/мин), plugin-manager tools (при profileContext). Образцы плагинов: `@local/dsh-lan-access` (хост+клиент, inject webServer, settings.section, install_bundle), `@alpacachen/dsh-kanban` (inject tools, workflow-модуль на SQLite). Имена методов Cordis для таймера/хуков/спауна из сервиса — предмет спайка S0 (§L.9); ниже — целевое использование каждой возможности и фолбэк.

## L.1 Анатомия пакета
`package.json`: name, version, `type:module`, engines.dsh, exports `{'.': './index.js', './client': './client.js', './cordis.patch.yml'}`, `dsh.bundle.patch`, `dsh.client {platform:'web', inject:[…ui-пакеты как у kanban]}`, `dsh.compatibility`. `index.js`: `export const name`, `export const inject=['tools','webServer'?]` — webServer нужен только если поднимаем свои роуты (§L.3), конфиг плагина валидируется по образцу lan-access (неизвестный ключ → ошибка со списком допустимых). Клиент: регистрация слотов (sidebar/full панель, drawer overlay, settings.section подразделы, тосты) через client-инжекты kanban-образца (dsh-client-ui-* пакеты в peer/injects).

## L.2 Инструменты и актор (факт из kanban)
Регистрация: `ctx.tools.register({name, description, parameters: JSONSchema, output:{schema, render}, execute(args, exec)})`. `exec` несёт агента/сессию и workspace (`workspaceOfExec` паттерн): актор для §6.7/§16.1 выводится оттуда; workspace определяет проект→БД (`.dsh/orchestrator.db` в корне workspace, правило главного checkout из db.mjs для worktree). Усиление: инструменты становятся нативным языком чата (оркестратор не зовёт shell) + PTC-батчинг через `run_code` (уже в пресете: только run_code напрямую, остальные через `tools.<имя>` внутри программы, Promise.all для read-only) — плагин обязан отдавать сводки для батчей без воды.

## L.3 Клиентские роуты и realtime
Донор kanban: `ctx.inject(['connection'], c => c.connection.fetch.register({...}))` — HTTP-роуты плагина для клиента. Наш клиент ходит только сюда (и в tools), токен/сессия — DSH-сессия (cookie), для LAN — существующий lan-access плагин (§L.8). Realtime: если connection даёт подписку — push событий; иначе клиент поллит `log_tail?since=` раз в несколько секунд + тосты из тика. Фиксирует S0; UI спроектирован под оба (оптимистик+откат).

## L.4 Сабагенты: спавн, статусы, пинги
Пресет: `dsh-tool-subagent` provider=spawn (`subagent`), fork, `subagent-model-selection-settings.allowedModels` (в профиле: savant+flash), `modelSelection/modelDiscovery=true`, `subagent-control` (interrupt в пресете выкл — S0 проверит, нужен ли нам). Плагиновое использование:
- Спавн-сервис вызывает spawn API хоста программно, если S0 найдёт; иначе fallback §13.3 (`spawn_request` + бриф; оркестратор поднимает одной командой). Решение — всегда сервис.
- Статусы: list/infra-опрос runtime сессий (§13.6) вместо heartbeat агента; deadline/пинг шаблоном (`send_message`-эквивалент из сервиса или оркестратором по событию тика).
- Модели пула обязаны быть подмножеством allowedModels профиля: настройка пула валидируется против него (тик-warn при расхождении) — иначе спавн упадёт в DSH, а не в нашем коде. supportsImages модели берём из конфигурации провайдеров профиля (`input: [text,image]` у flash, у savant не указан → ручная настройка пула приоритетнее).

## L.5 Хуки и session-события: stage-тайминги и авто-stage
Донор: workflow dsh-kanban проецирует из журнала сессии события `turn/start, step/start, tool/call, tool/result, assistant/message` в stage-trace с таймингами инструментов. S0 проверяет: можно ли плагину подписаться на те же события для сабагент-сессий или читать журнал постфактум. Если да — stages_source='hooks' (§10.4) и авто-stage без токенов; если нет — self-report. Хуки на свои инструменты (before/after) — guard-проверки и открытие замеров из exec-контекста, без участия модели (notes:65).

## L.6 Донорские паттерны dsh-kanban ( перенять идеями, не кодом)
Старая доска остаётся как источник импорта, но её workflow-модель (SQLite: wf_workflows/versions/tasks/stage_visits/attempts/artifacts/reviews/execution_slots/command_receipts/task_events) — проверенный словарь: stage_visits → queue-метрики (§14), attempts → measurements, execution_slots → пул (§13), command_receipts → §6.4, artifacts → вложения/отчёты в карточку. Своя доска — по решению владельца (notes:21 «код можно частично перенять»): не зависим от kanban в рантайме, но не изобретаем то, что уже работает.

## L.7 PTC и песочница
Пресет уже даёт run_code + workflow-ptc (параллельные сабагенты в программах). Наш `runProgram` (песочница §6/v3, k4675) — второй слой: программы агента над store для батч-чтений; запись — только через `db.write` с транзакцией и откатом, режим по `sandboxWrite` (full|confirm|readonly, §6.7/Q9). Исполнитель PTC DSH не используем для store-доступа (там живут инструменты, там и актор).

## L.8 plugin_manager, версии, удалённый доступ
Установка: `plugin_manager install_bundle <путь>` (lan-access образец), удаление — снятием строки из cordis.patch.yml/бандла. Обновление — версией пакета + `dsh.compatibility` (kanban образец: engines.dsh, карта совместимых релизов); миграции БД — §6.3 до включения новой версии. Удалённый доступ: готовые `ds-harness-remote` + `@local/dsh-lan-access` в профиле (loopback GUI + LAN-листенер с launch-token→cookie) — панель оркестратора доступна с телефона без нашего кода; свой токен (§6.8) нужен только будущему прямому data-API.

## L.9 Спайк S0: чеклист проверки
1. tools.register + exec.актор/workspace (факт: да, kanban) — подтвердить на нашем скелете.
2. Таймер сервиса: Cordis-таймер/ctx API или setInterval+dispose при выгрузке плагина — найти чистый путь, тест: reload не плодит дублей тика.
3. Спавн из сервиса плагина (хост): программный API или только инструмент для агента? Тест: спавн из apply-контекста.
4. Session-события сабагентов: подписка/чтение журнала для stage-таймингов.
5. Client-роуты connection.fetch + realtime-подписка: push или poll.
6. plugin_manager: install/uninstall скелета bundle, откат.
7. Хуки на вызов инструментов: before/after перехват своих tools.
8. Usage контекста сабагента: отдаёт ли runtime tokens (для TTL §13.2).
Результат спайка — таблица в файл задачи S0; находки правят §5/§13.3/§16.1 точечно, ядро не зависит.

# Приложение M. Миграция и бэкфилл
## M.1 Доска
Источник: `.dsh-kanban.json` (колонки c1… как в §6.2 маппинге). Переносим **все активные карточки** (ответ 8/4; продуктовые остаются актуальны и в приоритете) + Done/Archive последним срезом по лимиту. Маппинг полей: label→tags[0], dueDate→due_at, images[]→attachments (файлы копируются в `.dsh/attachments/<card>/`, id=mapping sha как у kanban), completedAt→done_at, comments (source human/agent как есть; content→text не обрезая 2000-лимитом старой доски), priority как есть (включая null→P2). Файлы `tasks/*.md` после cutover не источник правды; в карточку пишется `legacy_source='tasks/<имя>.md'`, файлы архивируются в `tasks/archive/` при F (не удаляются молча). Сверка: счётчики карточек/комментов/вложений источник→БД в отчёте импорта, расхождение = красный стоп.
## M.2 Журналы и настройки
`metrics-raw.jsonl`→measurements+events(started/stage/finish/provider), `reviews.jsonl`→events review_verdict, `metrics-log/retro-log`→events iteration_closed (агрегат, без stage), hypotheses/theories→экспорт-архив (не действующие сущности, §1.3). Настройки пула/ветки из `scripts/process-config.json`→settings БД (один раз, с событием). Двойной учёт: cutover-дата в settings; запросы метрик за период до cutover читают бэкфилл, после — живые события; интерфейс метрик не смешивает (флаг источника в результате).
## M.3 Rollback
До cutover: старый писатель жив, БД — сайдкар. После: rollback = restore backup + вернуть панель старой доски (backup §6.6 обязателен перед F).

# Приложение N. Ресурсы: tmp, worktree, waivers, без git
## N.1 tmp-лифайкл (тику, App B.8)
TTL tmp-проекта: старше 24 ч или сверх бюджета (настройка, дефолт 200 МБ) — почистить с журналом удалённого; отчёты срезов переезжают в карточку при сдаче и tmp-копия удаляется тем же handoff [РЕШЕНО, notes:255-259]. Guard-предупреждение «tmp старше суток» сохраняется до cutover.
## N.2 Worktree/lease
Снимаются при Done интегрированного среза; живой lease после Done — красный guard (существующее правило); агент пишет только в свой worktree+tmp, главное дерево — только оркестратор.
## N.3 Waivers retirement
На новом флоу исключений нет [РЕШЕНО, notes:179]: при cutover F все строки `tasks/waivers.jsonl` закрываются с причиной «cutover: новый флоу без waivers», нарушения либо исправлены, либо заведены карточками; guard плагина waivers не читает.
## N.4 Режим без git
Нет репозитория/status не git → плагин работает (доска/тик/метрики), пуш-гейты и релизные ветки отключены с предупреждением в панели, `GitProvider=manual` недоступен — честный статус в UI (ответ 10 Q8).