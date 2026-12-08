# Задача: аудит 2026-12 — зелёный CI и линт

Status: DONE
Created: 2026-12-07
Closed: 2026-12-08
Источник: аудит проекта 07.12.2026 (ветка `main`, коммит `a2db49f2`), направление «качество/CI».
Связанные задачи: `audit-2026-12-quality-tests.md`, `audit-2026-12-architecture.md`.

## Цель
Вернуть CI в зелёное состояние: убрать 11 lint-ошибок в `scripts/`, убрать невалидный job-level `schedule` из `ci.yml` и зафиксировать политику warning'ов, чтобы новые проблемы не тонули в шуме.

## Факты (проверено 07.12.2026)

### 1. `npm run lint` падает
- Скрипт: `package.json:14` → `eslint . --ext ts,tsx --report-unused-disable-directives`.
- Результат: **11 errors, 6251 warnings, exit 1**.
- CI: `.github/workflows/ci.yml:413` — `- run: npm run lint` без `continue-on-error`, job `frontend` красный.
- Все 11 ошибок — в **отслеживаемых git** файлах `scripts/` (не в `src`):

| Файл | Строка | Правило | Сообщение |
|---|---:|---|---|
| `scripts/data/lib/recipe-families.mjs` | 13 | `no-unused-vars` | `'amount' is defined but never used` |
| `scripts/data/lib/recipe-text-extra.mjs` | 4 | `no-unused-vars` | `'ingredientAcc' is defined but never used` |
| `scripts/data/lib/recipe-text-extra.mjs` | 4 | `no-unused-vars` | `'ingredientLabel' is defined but never used` |
| `scripts/data/lib/recipe-text-extra.mjs` | 26 | `no-unused-vars` | `'sausage' is assigned a value but never used` |
| `scripts/data/lib/recipe-text-extra.mjs` | 76 | `no-unused-vars` | `'batter' is assigned a value but never used` |
| `scripts/data/lib/recipe-text-extra.mjs` | 110 | `no-unused-vars` | `'croutons' is assigned a value but never used` |
| `scripts/data/lib/recipe-text-extra.mjs` | 111 | `no-unused-vars` | `'garlic' is assigned a value but never used` |
| `scripts/data/lib/recipe-text.mjs` | 52 | `no-unused-vars` | `'gramsRounded' is defined but never used` |
| `scripts/data/lib/recipe-text.mjs` | 144 | `no-unused-vars` | `'ACCUSATIVE' is assigned a value but never used` |
| `scripts/test_kanban_cli.mjs` | 27 | `no-unused-vars` | `'makeBoard' is defined but never used` |
| `scripts/test_kanban_cli.mjs` | 81 | `no-useless-assignment` | value assigned to `'json'` is not used |

- Почему `scripts/` вообще линтуется: `eslint.config.js:22-31` в `ignores` перечислены только `dist`, `provisions`, `playwright-report`, `coverage`, `node_modules`, `backend`, `.eslintrc.cjs`. `scripts/**` не исключён, а `js.configs.recommended` применяется и к `.mjs`.
- `eslint.config.js:62-66`: `@typescript-eslint/no-unused-vars` = **warn**, `@typescript-eslint/no-explicit-any` = **warn**. То есть 11 errors — это базовые правила `js.configs.recommended` для `.mjs`, а не TS-правила.

### 2. Невалидный job-level `schedule` в `ci.yml`
- `.github/workflows/ci.yml:594-600`:
  ```yaml
  e2e-nightly:
    name: E2E Nightly (real-mode)
    runs-on: ubuntu-24.04
    if: github.event_name == 'schedule' && github.ref == 'refs/heads/main'
    schedule:
      - cron: '0 6 * * 1'  # Пн 06:00 UTC
  ```
- В GitHub Actions `schedule` — **ключ верхнего уровня `on:`**, а не ключ job. В `ci.yml` в `on:` только `push`/`pull_request` (строки 3-7), расписания нет. Следствия:
  - `if: github.event_name == 'schedule'` никогда не истинно → job **мёртв**;
  - YAML-схема workflow невалидна (проверить `actionlint`; GitHub UI может ругаться).
- Отдельный `.github/workflows/e2e-nightly.yml` уже делает nightly e2e:
  - `on.schedule.cron: '30 3 * * *'` (ежедневно 03:30 UTC);
  - `pull_request` + `workflow_dispatch`;
  - mock-mode job + real-mode job.
- То есть `ci.yml` дублирует nightly-прогон, причём с другим расписанием (`0 6 * * 1`, Пн 06:00 UTC).

### 3. Второй проход (07.12.2026)
- Повторный прогон 07.12.2026 после фиксов и добавления `.worktrees` в ignores: **0 errors, 801 warning** (было 11/6251; 5450 warning'ов давали вложенные worktree). После `npm audit fix` (08.12.2026) — **804** warning, 0 errors.
- Ни в одном из 4 workflow (`ci.yml`, `contract-nightly.yml`, `docker-stack.yml`, `e2e-nightly.yml`) нет блока `permissions:` → `GITHUB_TOKEN` получает дефолтные права репозитория. Для сборки/тестов достаточно `contents: read`.
- `actions/checkout` по умолчанию оставляет токен в `.git/config` (`persist-credentials: true`); шагам без git-push лучше `persist-credentials: false`.
- Сделано 07.12.2026: 11 lint-ошибок исправлены (удалены неиспользуемые импорты/переменные/функции в `scripts/`), `npm run lint` → **0 errors, 6251 warnings**; `node scripts/test_kanban_cli.mjs` → 12/12.
- Сделано 07.12.2026: мёртвый job `e2e-nightly` удалён из `ci.yml`; `schedule` остался только в `on:` у `e2e-nightly.yml`/`contract-nightly.yml`.
- Внесено 07.12.2026: `permissions: contents: read` во все 4 workflow и `persist-credentials: false` у checkout; YAML проверен парсером, прогон GitHub Actions — на следующем push (локально не проверить).

## Подзадачи
- [x] 1. Починить 11 lint-ошибок (таблица выше) — файлы: `scripts/data/lib/recipe-families.mjs`, `recipe-text-extra.mjs`, `recipe-text.mjs`, `scripts/test_kanban_cli.mjs`; приёмка: `npm run lint` → `0 errors`.
- [x] 2. Решить судьбу `scripts/` в линте. Рекомендация: **починить**, а не игнорировать, потому что файлы tracked и генераторы данных могут содержать реальные баги. Альтернатива (если это разовые генераторы): добавить `scripts/**` в `eslint.config.js` `ignores` с комментарием «data generators, not shipped» — но не отключать правила глобально. Приёмка: решение зафиксировано в этой задаче/коммите. **Решение 08.12.2026: чинить.** 11 ошибок исправлены, `scripts/` остаётся в линте.
- [x] 3. Удалить job `e2e-nightly` из `.github/workflows/ci.yml` (строки 594 до конца job). Он дублирует `e2e-nightly.yml` и не запускается. Если отдельный real-mode прогон в `ci.yml` нужен — вынести `schedule` в `on:` верхнего уровня и убрать `if`-условие; но тогда будет два источника nightly-расписания. Рекомендация: **удалить**.
- [x] 4. Проверить workflow: `npx actionlint .github/workflows/*.yml` (если установлен) или `gh workflow view ci.yml`; приёмка: 0 ошибок схемы, `schedule` только в `on:` верхнего уровня. **Проверено 08.12.2026:** `docker run … rhysd/actionlint:latest -shellcheck=` → exit 0, ошибок схемы нет. С shellcheck есть info/warning (SC2086/SC2010/SC2012 в run-скриптах) — отдельный lint-долг workflow, не схема.
- [x] 5. (Опционально, после стабилизации) ввести ratchet для warnings: `eslint . --max-warnings <текущее>`; сейчас 6251 warning — сразу включать нельзя. См. `audit-2026-12-quality-tests.md`. **Включено 08.12.2026:** `--max-warnings 804` в `npm run lint` (после исключения `.worktrees`); `npm run lint` → 804 problems, 0 errors, exit 0.
- [x] 6. После закрытия — обновить `tasks/audit-2026-12-quality-tests.md` (пункт про warnings) и `tasks/audit-2026-12-architecture.md` (если трогали `scripts/`). **Сделано 08.12.2026:** quality обновлён (реальный baseline 801); architecture не трогали.
- [x] 7. Добавить `permissions:` в каждый workflow (минимум `contents: read`, точечно больше там, где нужно) и `persist-credentials: false` для checkout без push. Приёмка: `Select-String -Path .github/workflows/*.yml -Pattern '^permissions:'` находит блок в каждом файле; workflow зелёные. **Сделано 08.12.2026:** блоки во всех 4, у checkout `persist-credentials: false`; YAML и actionlint (схема) чистые. Прогон GitHub Actions будет на следующем push.

## Приёмка задачи
- `npm run lint` → exit 0, 0 errors.
- `npx actionlint .github/workflows/ci.yml` → 0 ошибок (или эквивалент).
- `Select-String -Path .github/workflows/*.yml -Pattern '^\s{2}schedule:'` не находит job-level `schedule`.
- CI run на PR: job `frontend` зелёный (lint + typecheck + build).
- Локально: `npm run typecheck` остаётся чистым (проверено 07.12 — 0 ошибок).

## Заметки
- **Не трогать незакоммиченные изменения других агентов** (проверено `git status` 07.12.2026):
  `provisions/design-lab/trip2.html`, `provisions/design-pack/ux-rules.md`, `src/components/KebabMenu.tsx`, `TripActions.tsx`, `TripDaysList.tsx`, `TripDetailComponents.test.tsx`, `TripDetailPage.headerGlass.test.tsx`, `TripDetailPage.readyStage.test.tsx`, `src/styles/mobile-shell.css`, `tasks/mobile-menu-ui-port.md`, untracked `provisions/design-lab.zip`.
- Тесты/тяжёлые сборки не запускались по просьбе владельца (в репозитории 6 активных worktree в `.worktrees/`).
- `scripts/data/lib/*.mjs` — генераторы сидов; проверьте, не используются ли они в CI-шаге генерации данных, прежде чем менять сигнатуры.
- Файл `=` в корне (tracked, 0 байт) и 8 `backend/hs_err_pid*.log` — в `audit-2026-12-quality-tests.md`.

## Результаты
- Какие файлы изменены: `.github/workflows/{ci,contract-nightly,docker-stack,e2e-nightly}.yml`, `scripts/data/lib/{recipe-families,recipe-text,recipe-text-extra}.mjs`, `scripts/test_kanban_cli.mjs`, `eslint.config.js`, `public/boot.js`, `package.json`.
- `npm run lint` вывод: `✖ 804 problems (0 errors, 804 warnings)` при `--max-warnings 804` → exit 0 (было 11 errors / 6251 warnings; 5450 warning'ов давали `.worktrees/`).
- `actionlint`/`gh workflow view` вывод: `docker run … rhysd/actionlint:latest -shellcheck=` → exit 0, ошибок схемы нет; shellcheck-замечания (SC2086/SC2010/SC2012) вынесены как отдельный lint-долг.
- Ссылка на CI run: нет — не пушили, GitHub Actions не проверялся.
