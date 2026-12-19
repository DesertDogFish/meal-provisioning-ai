# Задача: проверка режима этапа сразу

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5219
Повод: k4971 - кодер записал stage tests с режимом tests при брифе code; ошибка вылезла только при iteration-close, и append-only журнал нельзя было исправить (waiver).

## Что сделать
1. `scripts/agent-timer.mjs stage`: перед записью проверить --mode против режимов брифа (tmp/brief-<agent>.md: строка «Режим:» или режимы карточки) - если режим не из брифа, отказ с кодом 2 и подсказкой «из брифа: code».
2. Если бриф не найден - предупреждение, но запись (совместимость).
3. Не давать записывать этапы с mode вне {code,study,tests,report,other} и без --mode, если бриф указывает один режим.
4. Тесты: mode из брифа - ок; чужой mode - отказ и ничего не записано; без брифа - warning+запись; несколько режимов в брифе - любой из них ок.

## Файлы среза
файлы: scripts/agent-timer.mjs scripts/agent-timer.test.mjs tasks/stage-mode-check.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/agent-timer.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
