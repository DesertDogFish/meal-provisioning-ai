# Задача: штатная ротация tasks/metrics-raw.jsonl (журнал перерос бюджет)

Status: IN_REVIEW
Created: 2026-12-15
Источник: guard «tasks/metrics-raw.jsonl: 120.9КБ > бюджета 120КБ», владелец 15.12.2026 отозвал поднятие бюджета как обход.

## Проблема
`node scripts/rotate-journal.mjs --file tasks/metrics-raw.jsonl` отвечает: «ротация поддерживается только для tasks/retro-log.md и tasks/metrics-log.md». Журнал растёт от каждого старта таймера, потолок 120 КБ в scripts/process-budget.json, ручная резка запрещена.

## Что сделать
- Расширить `scripts/rotate-journal.mjs` на `tasks/metrics-raw.jsonl`: переносить строки старше окна (journalKeepIterations) в tasks/archive/<YYYY-MM>/, оставляя открытые замеры (start без finish) и не сдвигая номера.
- После ротации: `node scripts/iterations.mjs --check`, `node scripts/metrics-report.mjs`, `node scripts/guard-api.mjs --strict`.
- Тест: ротация не теряет открытые старты и не дублирует номера; повторный прогон идемпотентен.
- Убрать/пересмотреть waiver `process-budget:journalKb:tasks/metrics-raw.jsonl`, когда ротация заработает (waivers.mjs resolve).

## Приёмка
- metrics-raw в бюджете без поднятия потолка.
- guard чист по process-budget.
- Тесты ротации зелёные.

## Файлы среза
файлы: scripts tasks/metrics-raw-rotation.md
