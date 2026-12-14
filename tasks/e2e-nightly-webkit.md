# Задача: nightly E2E mock mode красный - нет webkit в job'е

Status: IN_REVIEW
Created: 2026-12-14
Источник: E2E (Playwright) nightly, коммит df908f8d, run 49378097995, job «Playwright e2e (mock mode, BL-33)» - failure.

## Проблема
Все тесты проекта [mobile-390] (webkit) падают за 3-4 мс с
`Error: browserType.launch: Executable doesn't exist at /home/runner/.cache/ms-playwright/webkit-2388/pw_run.sh`.
Остальные проекты прошли. То есть в job'е mock mode ставится только chromium, а mobile-390 собран на devices['iPhone 12'] → webkit (тот же кейс, что k2954 в основном e2e job'е).

## Что сделать
- Найти workflow nightly E2E и job mock mode (.github/workflows/e2e-nightly.yml или аналог).
- Добавить webkit в установку браузеров: `npx playwright install --with-deps chromium webkit` (с комментарием k-номера).
- Проверить локально, что `npx playwright test --project=mobile-390` стартует (или `npx playwright install webkit`).
- Не менять сами тесты: падение окружения, не кода.

## Логи
- D:/Study/Code/meal-provisioning-ai/tmp/e2e-mock.log - полный лог упавшего job'а (155648 Б).
- D:/Study/Code/meal-provisioning-ai/tmp/e2e-nightly.log - лог успешного job'а real mode (928365 Б) для сравнения.

## Приёмка
- В job'е mock mode устанавливается webkit; mobile-390 не падает на launch.
- Локальный `npx playwright install webkit` + запуск одного mobile-390 теста - стартует.

## Файлы среза
файлы: .github/workflows e2e tasks/e2e-nightly-webkit.md
