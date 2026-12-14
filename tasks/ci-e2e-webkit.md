# Задача: CI - E2E (Playwright) снова зелёный

Status: REVIEW
Created: 2026-12-14
Closed:
Источник: CI #421 на f06e09cd (после установки WebKit в k2954).

## Факт

Джоба E2E: 14 failed. Ошибка изменилась после установки WebKit:
было `Executable doesn't exist at .../webkit-2388/pw_run.sh`,
стало `browserType.launch: Target page, context or browser has been closed`.

Значит WebKit ставится, но не стартует на раннере. Локально (Windows) проект mobile-390
на WebKit проходит: 14 passed / 2 skipped / 0 failed (замер coder-2 в k2954).

## Что проверить

- Хватает ли системных зависимостей WebKit на ubuntu-latest (`npx playwright install-deps webkit`
  отдельным шагом), версия Playwright/браузера в CI vs локально.
- Не падает ли браузер от нехватки памяти/шардирования; полный лог падения первой спеки.
- Не является ли это тем же классом, что ранее чиненный E2E (k2577, tasks/done/2026-12/ci-e2e-red.md).

## Проверки

- Локально: `npx playwright test e2e/mobile.spec.ts --project=mobile-390` (webkit) - 14 passed/2 skipped.
- В CI подтверждается только пушем и прогоном GitHub Actions: локально 429/окружение раннера не воспроизвести.
- `npm run lint` по своим файлам, YAML-валидность ci.yml.

## Заметки

[BOARD] Заведена оркестратором 14.12.2026. Фикс WebKit в k2954 подтверждён частично: браузер ставится,
но запуск падает.
