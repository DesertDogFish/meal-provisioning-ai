# Задача: остаточные долги #22 и #23

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4650
Владелец 17.12: «поставь агентов долги быстро делать». C1-путь.

## #22. agent-timer принимает отрицательные stage-секунды
- Факт: coder-3j получил `stage study` = -10320 с (PowerShell `[datetime]'…Z'` даёт локальное время и двойное смещение), пришлось компенсировать вручную.
- Нужно: в `agent-timer.mjs` (и `scripts/lib/stages.mjs`) валидировать `sec > 0` (и разумный верхний предел, например 24 ч): ошибка с текстом «sec должен быть положительным числом; из PowerShell бери UTC: [DateTimeOffset]::Parse(...).ToUnixTimeSeconds()», а не молчаливая запись.
- Тест: отрицательный sec -> exit != 0 и в журнал не пишется; нулевой sec -> отказ.

## #23. rotate-journal не поддерживает tasks/improvement-cycle.md
- Факт: guard требует ротировать improvement-cycle (81.4 КБ > 80), а rotate-journal отвечает «поддерживается только retro-log, metrics-log, metrics-raw»; пришлось поднять бюджет до 90 КБ с waiver.
- Нужно: добавить improvement-cycle в список поддерживаемых файлов ротации (границы записей - по тем же правилам, что для retro-log), проверить `--keep 60 --apply`, `iterations.mjs --check` и guard-api после.
- После починки: вернуть бюджет improvement-cycle к 80 КБ и снять waiver.

## Файлы среза
файлы: scripts/agent-timer.mjs scripts/lib/stages.mjs scripts/lib/journal-rotation.mjs scripts/rotate-journal.mjs scripts/process-budget.json scripts/agent-timer.test.mjs scripts/stages.test.mjs scripts/rotate-journal.test.mjs tasks/waivers.jsonl tasks/improvement-cycle.md tasks/archive/2026-12/improvement-cycle-rotated-235-295.md docs/practices.md tasks/residual-debts.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/agent-timer.test.mjs scripts/stages.test.mjs scripts/rotate-journal.test.mjs (Git-bash в PATH)
- node scripts/rotate-journal.mjs --file tasks/improvement-cycle.md --keep 60 (dry-run)
- node scripts/guard.mjs --strict

## Заметки кодера (coder-3k, 17.12.2026)
- #22 сделано: `validateStageSec` в `scripts/lib/stages.mjs` - sec строго > 0 и ≤ 24 ч, текст с подсказкой `[DateTimeOffset]::Parse(...).ToUnixTimeSeconds()`; `agent-timer stage` отказывает до записи, `stageRecords` бросает, `parseStageBreakdown` пропускает строку > 24 ч с проблемой.
- #23 сделано: `planImprovementRotation` + `rotationFor('tasks/improvement-cycle.md')`. Шапка и реестр гипотез не трогаются; запись - блок «### Большое ретро после итерации N» вместе с наблюдениями до следующей; окно `keep` в итерациях (одно ретро = 5 итераций, иначе keep=60 не наступал бы раньше бюджета journalKb).
- Dry-run на живом журнале: перенести 12 итераций (235–290), живой файл 79.2 → 55.4 КБ, последняя итерация 350 → 350.
- `--apply` проверен на копии реального журнала: реестр 53 строки до/после, наблюдений 35/35 (0 потеряно), архив 24.2 КБ.
- Бюджет improvement-cycle возвращён 90 → 80 КБ; waiver `process-budget:journalKb:tasks/improvement-cycle.md` снят штатно (`waivers.mjs resolve`).
- Ротацию живого журнала делает оркестратор в main (журнал - общее состояние, worktree устаревает): до неё guard красный на process-budget 81.2 > 80. Проверки: 51 тест в 3 файлах зелёный; guard --strict красный только на чужом k4645 («финиши без закрытой итерации»).
