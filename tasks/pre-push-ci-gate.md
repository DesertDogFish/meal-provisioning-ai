# Задача: pre-push отказ при красном CI (и пропуск только для CI-фикса)

Status: READY (генерируется, не править руками)
Created: 2026-12-16
Решение владельца (16.12.2026): «мы должны бросать всех кодеров только на фикс CI, то есть заливка накопленного может идти только вместе с фиксами или хотя бы одним фиксом CI». Уточнение: это не про main - работаем в целевой ветке пула (pool.branch из scripts/process-config.json, сейчас dev).

## Проблема
git-хук pre-push гоняет только локальный ci-local (lint, фронт-тесты, guard --ci) и не знает статус удалённого CI: пуш в целевую ветку при красном CI проходит.

## Что сделать
- В pre-push (scripts/ci-local.mjs или отдельный scripts/pre-push.mjs) добавить проверку CI-статуса целевой ветки (pool.branch из scripts/process-config.json, не хардкод main):
  - red=true и sha свежий (равен origin/<branch>) -> ОТКАЗ с текстом, какие job'ы красные и что чинить;
  - токена нет / статуса нет -> предупреждение, не отказ (мягкий режим как сейчас).
- Anti-deadlock: пуш, который везёт хотя бы один CI-фикс, разрешён. Маркер фикса: в диапазоне origin/<branch>..HEAD есть коммит, ссылающийся на ci-red карточку (tasks/ci-red-*.md или "ci-red" в scope/теле), либо изменённый файл из упавших job'ов. Простой вариант - маркер "ci-red" в сообщении коммита.
- Тест: красный CI без фикса -> отказ; с ci-red коммитом -> пропуск; зелёный/нет данных -> пропуск; ветка берётся из конфига.
- Правило в AGENTS.md и skills/orchestrator.md: кодеры в первую очередь на CI-фиксы; накопленное заливается вместе с фиксом CI.

## Файлы среза
файлы: scripts/ci-local.mjs scripts/ci-status.mjs scripts/pre-push.mjs scripts/lib/ci-status.mjs scripts/pre-push.test.mjs AGENTS.md skills/orchestrator.md tasks/pre-push-ci-gate.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/pre-push.test.mjs
- Ручная проба с поддельным tmp/ci-status.json (red=true): пуш без маркера -> exit 1; с коммитом ci-red -> exit 0.
- node scripts/guard.mjs --strict; npx eslint по изменённым.

## Заметки
- 16.12.2026, решение оркестратора: срез расширен на scripts/ci-status.mjs - он хардкодил branch=main (:36) при pool.branch=dev, из-за чего статус снимался по чужой ветке и гейт оставался мягким. Теперь ветка берётся из pool-конфига, кейс добавлен в scripts/pre-push.test.mjs.
