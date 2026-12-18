# Задача: импорт обновляет существующие

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5754
Найдено репетицией (k4989/k5669): после dry-run/--apply 90 из 91 уже импортированной карточки расходятся по колонке с доской - мигратор создаёт новые, но не обновляет существующие строки. Перед cutover это значит: после переключения карточки окажутся не в своих колонках.

## Что сделать
1. `migrate-to-store.mjs`: для существующих карточек (по id) обновлять изменяемые поля: columnId (и status/derived), title, label, priority, dueDate - если отличаются; считать diff в отчёте (updated N, unchanged M).
2. Не перетирать историю: комментарии/события/замеры существуют - их не дублировать (receipts/idempotency уже есть).
3. Отчёт: добавить строку «обновлено N карточек (колонка: X, заголовок: Y)».
4. Тест: импорт дважды - второй раз updated 0; доска изменила колонку - updated 1 и колонка совпала.
5. Проверить на копии (репетиция) и записать числа: до/после расхождений по колонке = 0.

## Файлы среза
файлы: scripts/migrate-to-store.mjs scripts/migrate-to-store.test.mjs tasks/migrate-update.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/migrate-to-store.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
