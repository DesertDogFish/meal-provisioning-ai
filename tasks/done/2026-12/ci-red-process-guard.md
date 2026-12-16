# Задача: ci-red - Process Guard падает на scripts/mock-digest.test.mjs:115

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-16
Источник: CI прогон 49802732783, job Process Guard (board, journals, hypotheses): `scripts/mock-digest.test.mjs:115:53` - expected true, received false.

## Проблема
В CI тест падает, локально проходит (5/5 на этой машине, 16.12). Значит разница окружения (Linux runner, порядок/кодировка файлов, отсутствие чего-то вроде прав/симлинков или зависимость от cwd).

## Причина (диагноз 16.12.2026, coder-40)
Job Process Guard (.github/workflows/ci.yml:121-152) не устанавливает браузеры Playwright, а
scripts/mock-digest.test.mjs запускает mock-digest с --shots (chromium.launch -
scripts/mock-digest/report.mjs:121). На Linux-раннере системный Chromium есть, но кэша ms-playwright
нет, а Playwright системный браузер не использует. Оба запуска CLI падают до записи артефактов,
поэтому fs.existsSync(Skeleton.tsx) на :115 = false (и краснеют :45, :82, :103).
Воспроизведение локально: с пустым PLAYWRIGHT_BROWSERS_PATH - 4 failed | 1 passed (в т.ч. :115:53);
с браузерами - 5 passed (8.0 s). e2e-джобы ставят браузеры шагом
`npx playwright install --with-deps chromium` - у Process Guard этого шага не было.
Файлы среза расширены на .github/workflows/ci.yml (шаг установки); mock-digest.mjs и
mock-digest.test.mjs не меняются - тест не ослабляется, дефекта продукта нет.

## Что сделать
1. Воспроизвести: запустить `npx vitest run --config vitest.scripts.config.ts scripts/mock-digest.test.mjs` локально; сравнить окружение CI (ubuntu-latest, Node из workflow) с локальным; найти, что делает test на строке 115 чувствительным к окружению (путь, кодировка, сортировка, mtime, регистр, симлинк).
2. Починить либо тест (детерминизм), либо продукт (mock-digest.mjs), если это реальный дефект на Linux.
3. Не ослаблять: тест должен проверять то же поведение.
4. Если причина в платформе (например, CRLF vs LF) - нормализовать на входе, а не скипать тест.

## Файлы среза
файлы: scripts/mock-digest.mjs scripts/mock-digest.test.mjs tasks/ci-red-process-guard.md .github/workflows/ci.yml

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/mock-digest.test.mjs - зелёный
- node scripts/guard.mjs --strict; npx eslint по изменённым
- Прогон в изолированном каталоге с LF и CRLF входом (детерминизм)

## Результаты
- Сделано: в job Process Guard (.github/workflows/ci.yml) добавлен шаг установки браузеров Playwright (chromium), как в e2e-джобах; mock-digest.mjs и его тест не менялись.
- Проверено: без браузеров 4 failed | 1 passed (в т.ч. :115:53), с браузерами 5 passed (8.0 s); YAML валиден; дифф +4/-0; blob hashes mock-digest не изменились - approve review-57 @125b96e6.
- Не проверено: реальный прогон Process Guard на раннере после пуша (в этой сессии нет GH_TOKEN, статус CI машинно не снят).
