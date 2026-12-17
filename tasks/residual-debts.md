# Задача: остаточные долги #22 и #23

Status: READY (генерируется, не править руками)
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
файлы: scripts/agent-timer.mjs scripts/lib/stages.mjs scripts/rotate-journal.mjs scripts/process-budget.json tasks/residual-debts.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/agent-timer.test.mjs scripts/stages.test.mjs scripts/rotate-journal.test.mjs (Git-bash в PATH)
- node scripts/rotate-journal.mjs --file tasks/improvement-cycle.md --keep 60 (dry-run)
- node scripts/guard.mjs --strict
