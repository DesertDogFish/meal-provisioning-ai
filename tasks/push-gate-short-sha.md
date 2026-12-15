# Задача: push-gate не ловит незапушенный approve-коммит (короткий sha)

Status: IN_PROGRESS
Created: 2026-12-16
Источник: ревью k4004 (review-14), вердикт block

## Проблема
scripts/lib/push-gate.mjs:32-33 сравнивает полный 40-символьный sha из git log с r.commit из tasks/reviews.jsonl точным совпадением.
review-record.mjs:85 сохраняет commit как передан, а записи в журнале короткие (10 символов: bbf7a0e1c7, 345ef4ed1c).
Следствие: ветка с незапушенным approve-коммитом гейтом НЕ ловится.

## Воспроизведение
pushGateProblems({aheadCommits:[{sha:"1ac5798c3715f2326690aa44c50396f9f2a6839d", at:now-5m}], approveCommits:["1ac5798c37"], maxMinutes:30}) -> 0 проблем; с полным sha -> 1 «пуш».

## Что сделать
- Сравнивать по префиксу (короткий sha — префикс полного) ИЛИ резолвить в полный через git rev-parse.
- Тест: короткий sha approve-коммита даёт проблему «пуш»; чужой sha не даёт.
- Проверки: node scripts/guard.mjs --strict, тест push-gate.

## Заметки
[BOARD] Ревьюер: fix в push-gate.mjs (гейт) -> нужен независимый ревьюер с approve в tasks/reviews.jsonl до закрытия.
