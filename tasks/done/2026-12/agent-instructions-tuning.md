# Задача: точность инструкций для агентов (AGENTS/skills/docs)

Status: DONE
Closed: 2026-12-12
Created: 2026-12-08
Closed:
Источник: `tasks/audit-round-2.md` (глубокий разбор инструкций 08.12.2026).

## Цель
Сделать инструкции короче, однозначнее и проверяемее для сабагентов (DSH/DeepSeek): агент должен
находить точную команду и критерий, а не догадываться.

## Находки
- **Оболочка.** AGENTS: «Грабли окружения (Windows + git-bash)», но фактическая оболочка агента здесь — PowerShell. `set -a; . ../.env; set +a` в ней не работает.
- **Docker.** `skills/testing.md` жёстко: «без Docker-демона, только для Linux», «полный mvn test — OOM». На этой машине Docker есть, полный набор 629 тестов прошёл. Нужна ветка «проверь `docker info`».
- **Пути.** В testing.md jacoco-путь `/root/.m2/...` (Linux) и порт LocalPgFallback 5433; на Windows другие.
- **Устаревший lint.** testing.md: «warnings допустимы» — теперь ratchet `--max-warnings`.
- **Канбан.** AGENTS не говорит, что живой UI владельца перетирает файловые записи CLI (`docs/agent-kanban-workflow.md`), и что при отсутствии UI-инструментов работа идёт по файлам с `[BOARD]`.
- **Коммиты.** Золотое правило 1 («не коммить без просьбы») против close-task шага 6 («перенос в том же коммите, что работа»). Не сказано, кто коммитит.
- **Белый список MD.** `skills/docs-sync.md` не содержит `docs/**.md`, хотя `docs/agent-kanban-workflow.md` и `docs/e2e.md` существуют и правятся.
- **Мобилка.** AGENTS не упоминает соседний репозиторий `../meal-provisioning-mobile` и ограничения (origin `https://localhost`, `pull-web.ps1` патчит CSP).
- **«Ровно один файл».** Таблица «Что делаешь → что читать (ровно один файл)» слишком буквальна для составной задачи.
- **Бриф сабагента.** Нет шаблона: что передать (задача, скилл, файлы, acceptance-команды, don't touch) и как принять отчёт.
- **Старшинство инструкций.** Не сказано, что делать при противоречии AGENTS ↔ skill ↔ task.
- **Дубль.** `skills/kanban-workflow.md` и `docs/agent-kanban-workflow.md` пересекаются.
- **Именование.** Активные задачи «без даты в имени», но семейство `audit-2026-12-*` с датами.
- **DSH и скиллы.** Проектные скиллы лежат плоским `skills/*.md`; DSH ищет `.dsh/skills`/`.agents/skills` в формате `SKILL.md` (или flat `.md` как native-расширение). То есть DSH-агент видит их только если читает по пути из AGENTS или если настроен discovery-путь/бандлы.
- **Доски.** Владелец уточнил (08.12.2026): текущая доска — UI в DSH (`.dsh-kanban.json`, id `k...`, c1–c4); Hermes (`hermes kanban`, id `t_...`) — СТАРАЯ, её касается только `kanban-triage.md`. Живой UI перетирает файловые записи скриптов → у агента без UI-инструментов режим `[BOARD]` по `tasks/*.md`. **Исправлено 08.12.2026** в AGENTS, `skills/kanban-workflow.md`, `docs/agent-kanban-workflow.md`.
- **Устаревшие ссылки в skills:** `GlobalExceptionHandler` в `domain-rules.md` (класса нет, есть 4 handler'а), `tasks/ux-behavior.md` (файла нет), `EconomicConsistencyTest` (набор из нескольких классов).
- **Карта папок AGENTS неполна:** нет `docs/`, `scripts/`, `public/`, `.github/`.

## Подзадачи
- [x] 1. Переписать «Грабли окружения»: PowerShell-команды первыми, bash-вариант ниже.
- [x] 2. `testing.md`: детект Docker/PostgreSQL, Windows-пути, актуальный lint/ratchet, `typecheck:no-any`, `check:csp`/`check:coverage-include`.
- [x] 3. AGENTS-канбан: владелец UI, `[BOARD]`-режим, кто выполняет коммит. **Сделано 08.12.2026:** доска = DSH UI, `[BOARD]`-режим, правило коммитов добавлено в AGENTS.
- [x] 4. `docs-sync.md`: добавить `docs/**.md` в белый список (или обосновать перенос).
- [x] 5. Добавить мобильный репозиторий и правило «не ломать APK».
- [x] 6. Добавить шаблон брифа/отчёта сабагента (kanban-workflow или отдельный skill).
- [x] 7. Зафиксировать старшинство: AGENTS → skills → task-файл; противоречие решается в пользу AGENTS и фиксируется в задаче.
- [x] 8. Свести дубль kanban-доков к одному источнику. **Сделано:** `docs/agent-kanban-workflow.md` ссылается на `skills/kanban-workflow.md` как канон.
- [x] 9. Решить, как DSH-агенты видят проектные skills: чтение по пути из AGENTS или discovery через `.dsh/skills`/`.agents/skills` (`SKILL.md`-бандлы). **Решение 08.12.2026:** оставляем чтение по пути из AGENTS — discovery-каталоги потребуют дублей или symlink'ов и создадут рассинхрон. Если понадобится автоподхват, генерировать `SKILL.md`-обёртки из тех же файлов отдельной задачей.

## Заметки
- Цель не «больше текста», а меньше двусмысленности: точная команда + критерий.
- Новый `skills/research-tools.md` уже добавлен (08.12.2026) для поиска инструментов.

## Результаты (заполнить при закрытии)

### k1652, coder-b2, 12.12.2026 (фаза 9)

**Вердикт: ЧАСТИЧНО было → СДЕЛАНО.** Фазы 1-8 были закрыты раньше; фаза 9 («ссылки на ArchUnit/boundaries из coding-rules») была открыта, пока не закрылась k1655. Теперь оба исполняемых правила существуют в коде:
- бэкенд: `backend/src/test/java/com/provision/ArchitectureBoundariesTest.java` (ADR 18 в `ARCHITECTURE.md`);
- фронт: `boundaries/dependencies` в `eslint.config.js` + baseline `eslint-suppressions.json` (k1655).

**Изменено**
- `skills/coding-rules.md` (строка «Границы слоёв» и пункт «Границы» блока SOLID): вместо ссылки только на бэкенд/ArchUnit — обе машинные границы, кто их исполняет (`ArchitectureBoundariesTest`, `npm run lint`) и правило ratchet: подавлять новое нельзя, старый долг фронта только уменьшается (`--prune-suppressions`).

**Проверки**
| Проверка | Результат |
|---|---|
| `npm test` | **260 файлов / 2123 теста passed**, exit 0 |
| `npm run typecheck:all` | **exit 0** |
| `npx eslint` по изменённым | не применимо: изменён только `.md` |
| MD whitelist (CI-шаг) | **предсуществующее красное**: 2 файла вне белого списка (`scripts/inject-template.md`, `scripts/review/README.md`); мой файл в списке |
| MD internal links (CI-шаг) | **предсуществующее красное**: 25 битых ссылок в старых `tasks/**`; в `skills/coding-rules.md` новых ссылок нет |
| стенд / полигон | `:8080` pid 7756 отвечает / `--reset` → эталон ДА |

**Не проверял**: прогон MD-гейтов в GitHub Actions (локально те же команды); ссылочная проверка красная не по моей правке.

## План перестройки (08.12.2026)
Принцип: один факт — одно место; правила, которые агент обязан соблюдать, должны быть либо короткими, либо исполняемыми.

### Целевая структура
- `AGENTS.md` (короткий): вступление, золотые правила, карта папок, таблица маршрутизации, приоритет инструкций, владелец доски и режим `[BOARD]`, грабли окружения (PowerShell + cmd/Maven + UTF-8).
- `skills/` (по сценариям): `kanban-workflow`, `kanban-triage`, `create-task`, `close-task`, `fix-bug`, `testing`, `coding-rules`, `domain-rules`, `migrations`, `docs-sync`, `research-tools`, `subagent-brief` (новый).
- `docs/`: справочники, не правила: `e2e.md`, `architecture-rules.md` (из architecture-boundaries).
- `tasks/`: работа; статус и [BOARD]-пометки.

### Фазы (по одной, не смешивать)
1. **Контроль доски.** Сделать Hermes каноном: `hermes kanban ...`, `.dsh-kanban.json` только как зеркало. В AGENTS/kanban-workflow заменить `kanban_add_comment` на реальные команды или общий термин «инструменты доски». `docs/agent-kanban-workflow.md` свести к ссылке.
2. **Окружение.** AGENTS и testing: PowerShell-команды первыми, bash-вариант ниже; детект Docker; Windows-путешествия (jacoco, psql). Убрать жёсткие «Linux-only/OOM» без проверки `docker info`.
3. **Устаревшие ссылки.** `GlobalExceptionHandler`, `ux-behavior.md`, `EconomicConsistencyTest`, порт 5433, «warnings допустимы».
4. **Белый список MD и карта папок.** Добавить `docs/**.md` (или решить перенос), `docs/`, `scripts/`, `public/`, `.github/` в карту.
5. **Мобилка.** Явно: `../meal-provisioning-mobile`, origin `https://localhost`, `pull-web.ps1`, не ломать APK.
6. **Саб-агенты.** Новый `skills/subagent-brief.md`: шаблон брифа (задача, скилл, файлы, acceptance-команды, don't touch, формат отчёта) и правила приёмки.
7. **Старшинство.** AGENTS > skills > task-файл; противоречие фиксируется в задаче.
8. **DSH-скиллы.** Решить discovery: чтение по пути или `.dsh/skills`/`.agents/skills` (`SKILL.md`).
9. **Исполняемые правила.** После ввода ArchUnit/boundaries сослаться на них из `coding-rules`.

### Порядок ввода
Фазы 1–4 делаются без кода и сразу улучшают предсказуемость агентов; 5–7 меняют поведение потоков; 8–9 после появления машинных правил.

### Статус фаз
- Фаза 1 (доска) — сделана 08.12.2026.
- Фаза 2 (окружение) — сделана 08.12.2026: AGENTS (PowerShell + Docker-детект) и testing.md (детект Docker, Windows-пути, ratchet, новые гейты).
- Следующая — фаза 3 (устаревшие ссылки).
- Фаза 3 (устаревшие ссылки) — сделана 08.12.2026: domain-rules.md (GlobalExceptionHandler, ux-behavior.md, EconomicConsistencyTest); скрипт-проверка ссылок на tasks/*.md больше не находит битых.
- Фаза 4 (белый список MD и карта папок) — сделана 08.12.2026: docs/**.md в docs-sync; docs/, scripts/, public/, .github/ в карте AGENTS.
- Фазы 5-7 сделаны 08.12.2026: мобильный репозиторий и его контракт в AGENTS; старшинство AGENTS → skills → task; новый skills/subagent-brief.md + строка в таблице.
- Фаза 8 решена: path-based чтение скиллов, без discovery-дублей.
- Фаза 9 (ссылки на ArchUnit/boundaries) — **сделана 12.12.2026**: `skills/coding-rules.md` ссылается
  на оба исполняемых гейта (ArchUnit-тест бэкенда и `boundaries/dependencies` фронта из k1655),
  с правилом ratchet для `eslint-suppressions.json`.
- [BOARD] Статус: все фазы 1-9 выполнены, файл готов к ревью владельца.
- MD-гейты CI проверены локально (08.12.2026): whitelist 0 нарушений, битых ссылок 0. Whitelist расширен на docs/ и provisions/design-lab; починены 3 ссылки в tasks/mobile-menu-ui-port.md и tasks/offline-trip-edits.md.
- README/ARCHITECTURE актуализированы 08.12.2026: React 18 → 19, ссылки на перенесённые задачи (docker-nginx-hardening, ux-behavior), ADR про мажоры.
- **KANBAN.json устарел:** tracked-снапшот от 05.12 (21 карточка, без schemaVersion/колонок) рядом с актуальным .dsh-kanban.json (137 карточек, schema 6). Решить: удалить или явно задокументировать как архив.
- Env-сверка 08.12.2026: все 26  из application*.yml упомянуты в compose/.env.example/README. Добавлены JWT_ISSUER/AUDIENCE, ACTUATOR_EXPOSE/HEALTH_DETAILS, ROSSTAT_BASE_URL/USER_AGENT.
- Полный проход по README/ARCHITECTURE (08.12.2026) через авто-сверки: ссылки на файлы (0 отсутствующих, кроме явно мобильного pull-web.ps1), версии стека (Java 21/Boot 4.2.0/Jackson 3/PostgreSQL 15/React 19/Tailwind 4), порты (совпадают с compose/config), env (26/26), npm-скрипты (10/10), MD whitelist и внутренние ссылки (0/0).
- Чистка доков 08.12.2026: docs/agent-kanban-workflow.md сжат до справочника со ссылкой на канон; skills/kanban-triage.md помечен LEGACY (Hermes); удалён устаревший tracked-снапшот KANBAN.json (05.12, 21 карточка, ссылок в коде нет).
- 08.12.2026 по решению владельца удалён skills/kanban-triage.md (Hermes-доска не используется); ссылки убраны из AGENTS, kanban-workflow и docs. Скрипты npm run kanban:triage и scripts/kanban_blocked_triage.py оставлены как legacy-код Hermes.
