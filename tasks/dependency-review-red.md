# Задача: Dependency Review красный в Security Scans

Status: IN_PROGRESS
Created: 2026-12-14
Closed:
Карточка: k2826

## Цель
CI job **Security Scans** падает на шаге **Dependency Review** (`.github/workflows/ci.yml`).
Semgrep в том же job уже закрыт. Разобрать, должен ли `dependency-review-action` вообще идти
на `push`, и починить так, чтобы гейт для PR остался.

## Подзадачи
- [x] 1. Разобрать workflow: триггеры, шаг, история `continue-on-error` — файлы: `.github/workflows/ci.yml`.
- [x] 2. Добавить условие `if: github.event_name == 'pull_request'` шагу Dependency Review (шаг не удалён).
- [x] 3. Проверить YAML локально (парсер).
- [x] 4. Прогнать `npm audit --omit=dev --audit-level=high` (пакет не обновлялся — причина ниже).
- [x] 5. Записать числа/факты в файл.

## Заметки

### Разбор (шаг 1)
- Триггеры `.github/workflows/ci.yml:3-6`: `push: branches: [main, 'provision-**']` и `pull_request`.
  Значит job `security` (строка 606) идёт и на push в main, и на PR.
- Шаг Dependency Review был без `if` (строки 622-625): `uses: actions/dependency-review-action@v5`.
- `permissions` верхнего уровня — только `contents: read`; у job `security` своего блока нет.
- История: `continue-on-error: true` когда-то стоял с комментарием «Dependency graph может быть
  отключён в приватных репо» (commit 25338cb1), затем снят в `ux plan fix` (ebbe3a1bd) — без замены.

### Почему на push он падает (шаг 2)
- Официальная установка action (README, «Installation (standard)») — `on: [pull_request]`:
  action сканирует **изменения зависимостей в PR**, диффя два ревизии.
- Исходник `actions/dependency-review-action` `src/git-refs.ts` (main): base/head refs берутся из
  события только для `pull_request`, `pull_request_target`, `merge_group` (строки 19-31);
  иначе — `throw new Error('Both a base ref and head ref must be provided ...')` (строки 34-39).
  На `push` base/head в конфиге шага не заданы → шаг падает.
- Вывод: да, на push шаг идти не должен. Это не уязвимость пакета, а неверное событие.

### Правка (шаг 2)
- `.github/workflows/ci.yml:625`: добавлено `if: github.event_name == 'pull_request'` (плюс 2
  строки комментария; `git diff --stat`: 1 файл, 3 insertions, 0 deletions). Шаг не удалён,
  на PR гейт остаётся.
- Тот же паттерн уже используется в этом workflow: строки 172 (`backend`, PR-полоса) и 183 (`!= pull_request`).

### Проверка YAML (шаг 3)
- Python `yaml.safe_load` (PyYAML 6.0.3): OK; jobs = 8 (`hygiene, commitlint, backend, migration-upgrade,
  frontend, e2e, docker, security`), у `security` 4 шага, у Dependency Review
  `if = github.event_name == 'pull_request'`.
- node `js-yaml` (вложенный в `node_modules/depcheck`): OK, те же значения, `uses: actions/dependency-review-action@v5`.
- `actionlint` в окружении нет (не установлен) — не запускался.

### npm audit (шаг 4)
- `npm audit --omit=dev --audit-level=high` → **exit 0**, гейт зелёный.
- Счётчики (`npm audit --omit=dev --json` → `metadata.vulnerabilities`):
  `{"info":0,"low":0,"moderate":4,"high":0,"critical":0,"total":4}`.
- 4 moderate: цепочки `write-excel-file → archiver-node → minimatch` и `readdir-glob → minimatch`
  (GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4). High/critical нет.
- Пакет **не обновлялся**: high-уязвимости нет, гейт проходит, а фикс требует breaking-change
  (`npm audit fix --force` → `write-excel-file@4.1.1`). Обновление — отдельная задача.

### Что не проверено
- Реальный лог упавшего run в GitHub Actions (нет доступа из worktree) — вывод о падении на push
  сделан по исходнику action, а не по логу.
- Зелёный прогон action на PR после правки (нужен push/PR в GitHub; локально не воспроизводится).

## [BOARD]
- Карточка k2826 и файл задачи в этой ветке worktree отсутствовали: файл создан по
  `skills/create-task.md`, доска (`.dsh-kanban.json`) не трогалась (нет инструментов `kanban_*`).
- Для комментария в карточку: Dependency Review падал на push, т.к. action поддерживает только
  `pull_request/pull_request_target/merge_group`; добавлен `if: github.event_name == 'pull_request'`
  (ci.yml:625); YAML валиден; `npm audit --omit=dev --audit-level=high` exit 0 (4 moderate, 0 high).

## Результаты (заполнить при закрытии)
