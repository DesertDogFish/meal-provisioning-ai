# Задача: разбор stash theories.jsonl

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4863

## Контекст
coder-1w перед sync спрятал чужое незакоммиченное изменение `tasks/theories.jsonl` (T-0003 от coder-1n) в `stash@{0}`. В origin/dev уже есть другой T-0003 (от coder-3u) - прямой pop конфликтует.

## Что сделать
1. `git stash list` / `git stash show -p stash@{0} -- tasks/theories.jsonl` - прочитать обе записи T-0003.
2. Решить: если содержимое существенно разное - перенумеровать новую запись в T-0004 (или следующий свободный) и вернуть в файл; если дубликат - отбросить stash с обоснованием.
3. `git stash drop` только после возврата данных.
4. Проверить `node scripts/guard.mjs --strict` и валидность jsonl.

## Файлы среза
файлы: tasks/theories.jsonl tasks/theories-stash.md

## Проверки
- node scripts/guard.mjs --strict
