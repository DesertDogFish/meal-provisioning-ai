# Задача: CI - кэш браузеров Playwright в e2e-джобах

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-16
Решение владельца (16.12.2026): «кэш - давай, делай быстро».

## Проблема
e2e-джобы CI каждый прогон делают `npx playwright install --with-deps chromium webkit` (шарды) и `chromium` (общий стенд) без кэша: браузеры и apt-зависимости скачиваются заново.

## Что сделать (.github/workflows/ci.yml)
1. Перед install добавить кэш браузеров:
   ```yaml
   - uses: actions/cache@v4
     id: pw-cache
     with:
       path: ~/.cache/ms-playwright
       key: pw-${{ runner.os }}-${{ hashFiles('package-lock.json') }}
   ```
2. Разделить install по попаданию в кэш:
   - промах: `npx playwright install --with-deps chromium webkit` (шарды) / `chromium` (стенд);
   - попадание: браузеры не качать; при необходимости `npx playwright install-deps chromium webkit` (apt без загрузки).
3. Применить во всех e2e-джобах (шарды matrix, e2e-stand, nightly, если он в этом файле).
4. Не менять шардирование, workers, проекты и пороги.

## Файлы среза
файлы: .github/workflows/ci.yml .github/workflows/e2e-nightly.yml tasks/ci-playwright-cache.md

## Проверки
- `node -e "require('js-yaml')" 2>/dev/null` или `npx yaml-lint`/парс yaml: файл валиден (или `python -c "import yaml,sys;yaml.safe_load(open('.github/workflows/ci.yml',encoding='utf-8'))"`).
- `npx actionlint .github/workflows/ci.yml` (если доступен).
- Дифф минимальный: только шаги кэша и ветвление install; ничего не удалено.
- После пуша: в прогоне CI видно `Cache restored` и e2e-джобы зелёные, время установки меньше (числа из лога).

## Результаты
- Сделано: кэш браузеров Playwright в 5 местах install (ci.yml: шарды и общий стенд; e2e-nightly: 3), ключ с суффиксом набора движков + restore-keys, install только при промахе, install-deps при попадании.
- Проверено: YAML обоих файлов парсится (python yaml.safe_load); покрыты все 5 мест install; шардирование, workers, проекты и таймауты не тронуты; дифф 2 файла +75/-0 - approve review-58 @b4a2c871.
- Не проверено: реальный прогон CI (Cache restored, сокращение времени) - нет GH_TOKEN; actionlint недоступен.
