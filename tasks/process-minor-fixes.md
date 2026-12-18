# Задача: мелочи процесса (P-5, P-24, P-10)

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4553
C1-путь владельца: без плана и отдельного ревью.

## 1 (P-5). flow-кэш отстал от артефактов
- Сейчас: approve падает «КЭШ ОТСТАЛ: кэш=plan_approved, артефакты=done»; cache в tmp/flow живёт отдельно от артефактов.
- Нужно: команда flow сама синхронизирует кэш из артефактов (или `flow status --sync`), не заставляя вручную.
- Критерий: после `flow plan` `flow approve` проходит без ручного вмешательства; status показывает истинную фазу.

## 2 (P-24). lease перед lite блокирует старт
- Сейчас: заранее взятый lease под lite даёт «worktree занят» при dispatch.
- Нужно: единое поведение - dispatch сам захватывает lease (в т.ч. для lite); заранее взятый с той же карточкой не блокирует.
- Критерий: dispatch --lite проходит при lease того же card.

## 3 (P-10). subagent без sessionID в spawn-ack
- Сейчас: spawn-ack не может сверить sessionID.
- Нужно: сверять sessionID из runtime-ответа, а не из текста.
- Критерий: ack с реальным sessionID; ошибка, если его нет.

## Файлы среза
файлы: scripts/flow.mjs scripts/flow.test.mjs scripts/dispatch.mjs scripts/dispatch.test.mjs scripts/lib/dispatch.mjs scripts/lib/dispatch.test.mjs scripts/lib/worktree-lease.mjs scripts/lib/worktree-lease.test.mjs scripts/spawn-ack.mjs scripts/process-guard-p1.test.mjs tasks/process-minor-fixes.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/flow.test.mjs scripts/dispatch.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
- Ручная проба: flow plan → approve без ручного sync; dispatch --lite при lease той же карточки

## Заметки
- k4553 (17.12.2026, ветка coder-3): P-5 - flow синхронизирует кэш из артефактов вперёд (только фазы In Progress plan_approved/implemented; start/plan не трогает, потому что durable plan_approved неотличим от «план ещё пишется»), плюс явный `status --sync`. P-24 - `leaseArgs` в lib/dispatch (карточка передаётся и для lite), `acquireLease` продлевает lease тому же владельцу и сохраняет карточку. P-10 - spawn-ack сверяет sessionID с runtime-хранилищем DSH (`$DSH_HOME/sessions`), текстом больше не верит.
- Тесты: flow.test.mjs (P-5 ×2), dispatch.test.mjs (P-24 lite при lease + leaseArgs), lib/worktree-lease.test.mjs (новый), process-guard-p1.test.mjs (P-10).
