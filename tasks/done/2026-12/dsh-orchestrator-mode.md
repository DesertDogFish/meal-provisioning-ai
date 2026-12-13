# Задача: режим оркестратора для DeepSeek Harness

Status: DONE
Created: 2026-12-13
Closed: 2026-12-13
Источник: владелец 13.12.2026: «сделать режим оркестратора, где все лучшие практики от предыдущего чата будут включены» (режим для DSH).

## Цель
Собрать режим (agent preset/mode) DeepSeek Harness, в котором оркестратор ведёт проект так же, как в чате «Оркестратор проекта»: доска как единственный вход, пул агентов, итерации, ревью, метрики и ретро — без ручной склейки из памяти чата.

## Что должно быть в режиме (практики прошлого чата)
1. Канбан — единственный вход: нет карточки = нет задачи; у каждой карточки файл задачи.
2. Флоу по режимам (`flow.mjs`): lite / quick / micro / full; порядок план → апрув → код → отчёт → тесты.
3. Guard и spawn-guard до старта агента: не обходить, чинить по строке «починить».
4. Dispatch только через `scripts/dispatch.mjs`: бриф из `brief.mjs`, задание из файла, отправка после зелёного guard.
5. Пул агентов и worktree: 2 кодера + 1 ревьюер; worktree всем кодерам; общий стенд под замком.
6. Одна карточка In Progress; ревью-первым, если Review переполнен.
7. `iteration-close`: метрика + мини-ретро + наблюдение по гипотезе; каждые 5 итераций большое ретро.
8. Ревью отдельным потоком с числами; автор себя не ревьюит; вердикт в `tasks/reviews.jsonl`.
9. Отчёт числами (R6): без прогона нет «зелено»; «не проверял» писать честно.
10. Данные владельца только чтение; полигон 37 для тестовых изменений.
11. Дашборд и журналы: `docs/dashboard.md`, `tasks/metrics-log.md`, `retro-log.md`, `improvement-cycle.md`.
12. Передача оркестратора между сессиями: состояние восстанавливается из доски/git/guard, а не из памяти чата.

## Подзадачи
- [x] 1. Изучить, как в DSH устроены режимы/пресеты (agent preset, skills, tools) и где их хранить в этом checkout.
- [x] 2. Собрать текст режима из практик выше: что делать, что запрещено, какие инструменты.
- [x] 3. Дать режиму доступ к инструментам: `kanban_*`, `subagent`, `send_message`, `schedule_*`, `run_code`/`ops_bash`.
- [ ] 4. Проверить: новая сессия в режиме оркестратора восстанавливает состояние по доске и не нарушает guard на старте. — живая сессия не проверялась (пресет не установлен, нужен рестарт DSH); процедура — `references/session-start.md`, конфиг проверен статически.
- [x] 5. Документировать: как включить режим, какие у него гейты, как он ведёт итерацию.

## Приёмка
- Режим запускается в DSH без ручной правки конфигурации.
- На чистой сессии: читает доску, находит In Progress/Review/Todo, не стартует агента при красном spawn-guard.
- Прогон одной итерации: карточка → бриф → dispatch → отчёт → ревью → iteration-close.
- Все 12 практик перенесены или явно помечены «не переносится» с причиной.

## Заметки
- Карточка: k2373
- База: AGENTS.md, skills/orchestrator.md, skills/kanban-workflow.md, scripts/*.
- Это про сам DSH, а не про фронт/бэкенд приложения.

### Что изучено (coder-7, 13.12.2026)
- **Режим в DSH = agent preset.** Это обычная Cordis-YAML-запись `@deepseek-ai/dsh-agent-preset` с `config.id/name/description/order/plugins`; реестр `@deepseek-ai/dsh-agent-preset-registry` (`default`, `selectedDefault`) выбирает пресет сессии. Штатные пресеты: `standard`, `ptc`, `minimal`, `cordis` (`@deepseek-ai/dsh-web-app/presets/*.patch.yml`), плюс `ops-ptc` из `dsh-ops`.
- **Пресеты не редактируются на месте:** новый пресет ставится bundle-патчем (`package.json` с `dsh.bundle.patch` + `cordis.patch.yml`) через `plugin_manager` `install_bundle`; профиль владельца — `~/.dsh/profiles/desktop/cordis.patch.yml`.
- **Скилы DSH** (`@deepseek-ai/dsh-skill-filesystem`): каталог `<name>/SKILL.md` с frontmatter `name` (kebab-case) + `description`; корни по приоритету: `<project>/.dsh/skills` (100), `<project>/.agents/skills` (200), `customSkillDirs` (300), `~/.dsh/skills` (400), `~/.agents/skills` (500). Глубина — ровно один уровень.
- **Инструменты** дают плагины: `kanban_*` — `@alpacachen/dsh-kanban` (bundle профиля), `subagent`/`send_message`/`list_agents` — `dsh-tool-subagent`/`dsh-tool-subagent-control` (preset delegation), `schedule_*` — `dsh-tool-schedule`, `run_code`/`ops_bash` — `dsh-tool-executor-ptc` + `dsh-ops` (bundle профиля).
- CI-белый список MD (`.github/workflows/ci.yml`) разрешает `skills/**/*.md` и `docs/**/*.md`, но не `.dsh/skills/**` — поэтому канон кладём в `skills/dsh-orchestrator/`, а рабочую копию для DSH ставим в `.dsh/skills` (не коммитится).

### План (до первой правки)
1. `skills/dsh-orchestrator/SKILL.md` — режим: frontmatter + сжатые 12 практик + цикл итерации + гейты.
2. `references/practices.md` — таблица 12 практик: механизм, команда, статус (перенесено / частично / не переносится с причиной).
3. `references/iteration.md` — сквозной прогон: карточка → flow → бриф → dispatch → отчёт → ревью → iteration-close.
4. `references/gates.md` + `references/session-start.md` — guard/spawn-guard/пул/стенд/дрейф/дашборд и восстановление состояния между сессиями.
5. `preset/` — bundle пресета «orchestrator» (persona + инструменты) и `INSTALL.md` (проектная установка скила, пользовательская, пресет через plugin_manager).
6. Проверки: frontmatter/структура, YAML пресета, покрытие 12/12; живое обнаружение в DSH-сессии не проверяется без рестарта.

## Результаты

### Механизм (подтверждён по установке, 13.12.2026)
- **Режим DSH = agent preset.** Объявление: Cordis-запись `@deepseek-ai/dsh-agent-preset` с
  `config.id/name/description/order/plugins`. Носитель — bundle-патч (`package.json` c
  `dsh.bundle.patch` + `cordis.patch.yml`), установленный в профиль (`~/.dsh/profiles/desktop`).
- Сервис `agentPresets` (`@deepseek-ai/dsh-agent-preset-registry`): `resolve(id)`, `mount(ctx,id)`,
  `select(agent,id)`, `presetForSession(session)`, `composedPreset(ctx)`. Конфиг: `default`
  (дефолт развёртывания) и `selectedDefault` (volatile-выбор из Settings).
- Выбор сессии хранится в её логе: событие `agent-preset/selected` → проекция `agentPreset`
  (`@deepseek-ai/dsh-session-projection/types`). `~/.dsh/settings.yaml.imported` пресеты не задаёт.
- Скилы: `<project>/.dsh/skills` (100) → `<project>/.agents/skills` (200) → `customSkillDirs` (300)
  → `~/.dsh/skills` (400) → `~/.agents/skills` (500), глубина 1, `<name>/SKILL.md` + frontmatter.

### Сделано
- `skills/dsh-orchestrator/cordis.patch.yml` — пресет `orchestrator` («Оркестратор»): persona
  оркестратора + `tool-executor-ptc`; состав от `standard` (делегирование, расписание, цели,
  plan-mode, компакция, скилы, todo, web, present). 33 плагина, id уникальны.
- `skills/dsh-orchestrator/package.json` — bundle-манифест (`@local/dsh-orchestrator-preset`).
- `skills/dsh-orchestrator/SKILL.md` (66 строк) — содержимое режима: 12 практик сжато, старт
  сессии, итерация, гейты, инструменты.
- `skills/dsh-orchestrator/references/`: `practices.md` (12 практик со статусами и причинами),
  `iteration.md` (прогон карточки), `gates.md` (guard/spawn-guard/пул/стенд/дрейф/данные),
  `session-start.md` (передача состояния без памяти чата).
- `skills/dsh-orchestrator/INSTALL.md` + `scripts/check.mjs` — установка и проверка
  (frontmatter, ссылки, 12/12 практик, структура пресета, `--install … --dry-run`).
- `skills/README.md` — строка индекса; `.gitignore` — `.dsh/skills/` (рабочая копия не коммитится).

### Проверки
- `node skills/dsh-orchestrator/scripts/check.mjs` → все ok, exit 0.
- PyYAML: пресет разбирается, 33 плагина, уникальные id; `package.json` валиден. По ходу поймана
  ошибка: `description` с двоеточием без кавычек ломала YAML — исправлена.
- Установка: `--install tmp/skill-install-test --dry-run` напечатал 7 файлов; реальная копия
  создала 7 файлов; повтор без `--force` отказал (exit 2). Тестовый каталог удалён.
- `node scripts/guard.mjs` → exit 0, 21 проверка пройдена; 3 предупреждения не по этой работе
  (гипотезы H40/H41/H43 и колонка k2373 в файле доски c1 против статуса файла IN_PROGRESS:
  панель показывает c2, файл в worktree устарел).

### Не проверено
- Активация пресета в живой DSH-сессии (нет `plugin_manager`, установка в профиль запрещена заданием).
- Живое обнаружение скила DSH-сессией (нужен рестарт сессии/наблюдатель).
- Поведение PTC-поверхности в пресете (какие инструменты остаются прямыми) — не запускал.

### Что улучшить
- В этом пресете нет `plugin_manager`, поэтому установку пресета нельзя даже прогнать в dry-run:
  полезен был бы режим проверки bundle без установки.
- Доска в worktree устаревает относительно живой панели (guard видит c1, панель c2) — worktree
  доски стоит обновлять при создании или guard-у читать через панель.

