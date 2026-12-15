# Задача: гонка отметки bought в tripStaging (флейк M-05)

Status: IN_PROGRESS
Created: 2026-12-15
Источник: k3599, отчёт coder-3w (воспроизведено 1/20 при 8 воркерах на HEAD ea6ccc02).

## Проблема
После клика «куплено» отметка теряется из UI/кэша: в `runBoughtRefresh` (`src/utils/tripStaging.ts`) снимок GET снят до PUT, а к моменту записи `isBoughtDirty` уже false (PUT снял dirty) → чистая ветка пишет устаревший серверный набор поверх клика. Класс тот же, что k2851, но seq-гейт k2851 это окно не закрывает.

## Что сделать
- Воспроизвести: `npx playwright test e2e/mobile.spec.ts --project=mobile-390 --grep "M-05" --workers=8 --repeat-each=20`.
- Дамп IndexedDB на падении (память/счётчик/мок/очередь) - до правки теста.
- Починить гонку в tripStaging (не писать серверный снимок, если локальная отметка новее; seq/dirty-гейт на ветку записи), тест unit + e2e.
- После фикса - 100 прогонов M-05 зелёные, e2e/flakes.json актуален.

## Приёмка
- M-05 100/100 при 8 воркерах без маскировки ожиданиями;
- дамп IndexedDB в отчёте до/после;
- тесты зелёные.

## Файлы среза
файлы: src/utils src/hooks e2e/ tasks/bought-mark-race.md
