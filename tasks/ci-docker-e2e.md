# Задача: CI - Docker Stack Smoke (npm ci) и E2E (WebKit)

Status: IN_PROGRESS
Created: 2026-12-14
Closed:
Источник: CI #419 / Docker Stack Smoke #324 на 9e9d9254. Родитель: tasks/ci-green.md (k2946).

## Цель

Убрать две красные джобы, причины которых уже подтверждены логами CI:

1. **Docker Stack Smoke**: в образе фронтенда `npm ci` падает на prepare-скрипте
   `node scripts/install-hooks.mjs` (в docker нет .git/хуков). Починить так, чтобы установка
   зависимостей не падала вне git-репозитория: мягкий выход install-hooks при отсутствии .git
   (или `--ignore-scripts` в Dockerfile.frontend - выбрать по правилу одного владельца: лучше
   сам install-hooks, он вызывается из prepare где угодно).
2. **E2E (Playwright)**: 14 failed, у всех `browserType.launch: Executable doesn't exist at
   /home/runner/.cache/ms-playwright/webkit-2388/pw_run.sh`; в ci.yml ставится только chromium.
   Либо ставить webkit в ci.yml, либо не запускать webkit-проекты в CI - решить по
   playwright.config и обосновать в отчёте.

## Файлы (границы среза)

- `.github/workflows/ci.yml`,
- `scripts/install-hooks.mjs`, `Dockerfile.frontend`,
- `playwright.config.*` при необходимости.
НЕ трогать: scripts/lib/*, scripts/process-budget.mjs, scripts/drift.mjs, src/hooks/*, src/types/*,
src/components/recipeEditorHelpers.ts - их чинит coder-1 по k2946.

## Проверки

- `docker build -t provision-frontend:ci -f Dockerfile.frontend .` (локально docker есть).
- `npm ci` в образе больше не падает на prepare.
- E2E: локальный прогон затронутых спек или обосновать, почему проверка только в CI.
- `npm run lint` по своим файлам (не по чужим).

## Заметки

[BOARD] Создана оркестратором 14.12.2026 по санкции владельца «используй весь пул».
