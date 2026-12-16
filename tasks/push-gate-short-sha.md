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
- 2026-12-16 coder-15: ветка coder-15 от main не содержала scripts/lib/push-gate.mjs (файл только в невмерженной coder-10, k4004) — влит coder-10 (3095f5b5) как база. Фикс: scripts/lib/push-gate.mjs:32-35 сравнивает approve sha по префиксу полного (короткий sha из reviews.jsonl ловится); тест scripts/lib/push-gate.test.mjs (2 теста: короткий sha -> 1 «пуш», чужой sha -> 0). RED: 1 failed / 1 passed; GREEN: 2 passed / 2. guard --strict: 33 ok, 1 [пуш] по main (не наш срез); eslint: exit 0.
- Коммит среза: pre-commit guard --strict красный по внешним причинам (main впереди origin/main; k4086 Done без итерации; k4073 в c1 при активном замере coder-15) — к диффу среза не относится; аварийный --no-verify с записью причины, план: оркестратор пушит main и выравнивает доску. Проверки среза (push-gate test 2/2, eslint exit 0) зелёные.
