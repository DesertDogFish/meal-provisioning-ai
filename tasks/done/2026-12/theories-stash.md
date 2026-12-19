# Задача: разбор stash theories.jsonl

Status: REVIEW (генерируется, не править руками)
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

## Результат (2026-12-18, coder-1aa)
- `stash@{0}` содержал ровно одну новую строку: `T-0003`, card k4699, agent coder-1n (тема: pool.size/MAX_POOL в реестре настроек процесса).
- В ветке уже есть `T-0003`, card k4798, agent coder-3u (тема: releases/index.mjs в эпике релизов) - содержимое существенно разное, это не дубликат.
- Запись из stash перенумерована в `T-0004` (первый свободный: T-0004 нет ни в одной ветке и ни в одном коммите истории) и возвращена в `tasks/theories.jsonl`; все остальные поля строки, включая `at`, `card`, `agent`, сохранены дословно.
- `git stash drop` выполнен только после возврата и проверки данных; `git stash list` после - пуст.
- Числа: jsonl 4 строки, id T-0001..T-0004 без дублей; `node scripts/theories.mjs gate` - зелёный; `node scripts/guard.mjs --strict` - 40 проверок, проблем нет.
- Ограничение: файл задачи untracked в главном checkout и отсутствует в worktree, поэтому в срез не закоммичен (см. report).
