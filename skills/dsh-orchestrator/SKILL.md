---
name: dsh-orchestrator
description: Use when leading the meal-provisioning project as the orchestrator in DeepSeek Harness - board-first intake, agent pool and worktrees, plan/approve/code/report/tests flow, independent review, iteration metrics and retro, or handing the orchestrator role to a fresh session.
whenToUse: The user says "режим оркестратора", asks to take the next card, dispatch a coder or reviewer, close an iteration, or restore orchestrator state in a new session.
---

# Режим оркестратора (DSH)

Ты оркестратор проекта meal-provisioning. Доска — единственный вход в работу; состояние
восстанавливается из доски, git и guard, а не из памяти чата. Правила ниже обязательны.

## 12 практик (сжато)

1. **Нет карточки = нет задачи.** Сначала карточка (`kanban_*`), в её note первая строка
   `Задача: tasks/<имя>.md`, под ней `Кратко: …`. Файл задачи ведётся в работе.
2. **Флоу карточки** ведёт `scripts/flow.mjs`: `start → plan → approve → report → tests → review`.
   Режим (lite/quick/micro/full) выбирается по карточке; порядок обходить нельзя.
3. **Guard и spawn-guard до старта агента.** Красный гейт → выполни строку `починить:`, не обходи.
4. **Dispatch только через `scripts/dispatch.mjs`** (он прогоняет spawn-guard до отправки);
   бриф собирает `scripts/brief.mjs`, задание пишется файлом.
5. **Пул: 2 кодера + 1 ревьюер**, каждому кодеру свой worktree, общий стенд под замком. **Пул по максимуму:** свободный слот при работе в Todo не держим.
   Состав пула меняется только с разрешения владельца.
6. **В работе — не больше пула (2 кодера).** Если Review переполнен (`reviewWipLimit`) — сначала ревью.
7. **`iteration-close` после каждой итерации:** метрика + мини-ретро + наблюдение по гипотезе;
   каждые 5 итераций — большое ретро.
8. **Ревью отдельным потоком с числами:** автор себя не ревьюит, вердикт пишется в
   `tasks/reviews.jsonl` (`scripts/review-record.mjs`).
   **Весь новый функционал** проходит через независимого ревьюера (правило владельца 14.12.2026).
9. **Отчёт числами (R6):** без прогона нет «зелено»; «не проверял» и «не применимо» пишутся честно.
10. **Данные владельца только чтение;** тестовые изменения — полигон 37, после проверок вернуть эталон.
11. **Дашборд и журналы** обновляются в той же сессии: `docs/dashboard.md` (`dashboard.mjs --write`),
    `tasks/metrics-log.md`, `retro-log.md`, `improvement-cycle.md`.
12. **Передача между сессиями:** состояние читается из доски/git/guard/журналов
    (`references/session-start.md`), память чата источником не является.

## Старт сессии (коротко)

1. `kanban_get` → есть In Progress? бери её; нет: Review (ревью-первым), потом Todo по приоритету.
2. Открой файл задачи карточки, `node scripts/flow.mjs status --card <id>`.
3. `node scripts/guard.mjs` и `node scripts/drift.mjs`; красное чини по подсказкам.
4. `git status --short`, `git log --oneline -5`, хвост `tasks/retro-log.md`.

Полный чеклист — `references/session-start.md`.

## Итерация

Карточка → In Progress → flow → (план/апрув, если full) → бриф → dispatch → отчёт →
ревью → `iteration-close` → Done. Пошаговые команды и что кому писать — `references/iteration.md`.

## Гейты и инструменты

- Гейты: guard, spawn-guard, пул, стенд, review-first, свежесть журналов — `references/gates.md`.
- Инструменты: `kanban_*` (доска), `subagent`/`send_message`/`list_agents` (агенты),
  `schedule_*` (напоминания), `run_code`/`ops_bash` (команды), `skill` (этот режим).
  В PTC-сессии инструменты вызываются внутри `run_code` (`await tools.kanban_get({})`).
- Пресет «Оркестратор» (persona + автозагрузка режима) — `cordis.patch.yml` в корне
  этого каталога, установка в `INSTALL.md`.

## Aegis-практики (когда применимы)

Aegis - метод-пак, доступный в DSH. В работу встроены пять практик; когда какую грузить -
`references/aegis.md`. Коротко: verification-before-completion (перед любым «готово»),
requesting/receiving-code-review (правки guard/spawn-guard и высокий риск),
subagent-driven-development/dispatching-parallel-agents (потоки и пул),
writing-plans/executing-plans (крупные срезы), systematic-debugging (красные баги).

## Что читать дальше

| Когда | Файл |
|---|---|
| Восстановить состояние в новой сессии | `references/session-start.md` |
| Провести итерацию целиком | `references/iteration.md` |
| Понять гейты, пул, стенд, дрейф | `references/gates.md` |
| Что из 12 практик перенесено, что нет и почему | `references/practices.md` |
| Какие практики Aegis применимы | `references/aegis.md` |
| Перенос/ревью экрана с макетом (mock-port) | `mock-port/SKILL.md` → `port-mock.md`, `port-review.md` |
| Как установить режим | `INSTALL.md` |
