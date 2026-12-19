# Задача: отчёт по агенту

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5073

## Что сделать
1. `scripts/lib/metrics/queries.mjs`: `agentActivity(db, { agentId, since, until })` → { events: [{type, count}], measures: {count, totalMin}, errors: [{type, count}], lastAt } по колонкам actor/arm событий и замеров.
2. `scripts/agent-report.mjs --agent <id> [--days 7] [--json]`: таблица «агент | событий | замеров | минут | ошибок | последняя активность», плюс разбивка по типам.
3. Пустой агент - честное «нет данных».
4. Тесты на temp-БД: события разных агентов не смешиваются; arm учитывается; период режет; пусто.

## Файлы среза
файлы: scripts/lib/metrics/queries.mjs scripts/agent-report.mjs scripts/lib/metrics/agent-report.test.mjs tasks/store-agent-report.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/metrics/agent-report.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
