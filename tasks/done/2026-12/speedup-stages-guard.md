# Задача: ускорители D1 (#12, #14)

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4612
Владелец 17.12: делать как C1, с обходами если надо, максимальный приоритет по lite-флоу.

## #12. stage-записи
- Проблема: agent-timer stage вызывается вручную; без них iteration-close отказывает, а обходы (owner-ok) выключены мастер-выключателем.
- Нужно: этапы пишутся автоматически - как минимум finish принимает разбивку из отчёта кодера (study/implement/tests/gates/report) и пишет их как stage-записи в тот же замер перед закрытием; лучше - хук на старт/финиш инструментов.
- Критерий: после finish у замера есть stage-записи; iteration-close закрывается без --owner-ok и без --stages-na.

## #14. пуш-гейт против коммита
- Проблема: нельзя закоммитить доску, пока не пушил; пуш сдвигает HEAD → снимок и evidence заново (дедлок, 3 круга за сессию).
- Нужно: pre-commit хук всегда передаёт --pre-commit (пуш-правило в нём не считается), а не только при ручном флаге.
- Критерий: коммит доски при незапушенном dev проходит; пуш-гейт остаётся на pre-push.

## #16 и #17 (предложено кодером 17.12 - разумно)
- **#16. dispatch сам переводит карточку в In Progress** до отправки задания: сейчас карточка должна быть в c2, иначе guard краснеет, а перевод - ручной шаг; у dispatch уже есть данные (карточка, агент).
- **#17. iteration-close коммитит журналы сразу**: после записи метрики и ретро делать коммит журналов (или integrate это делает автоматически), иначе worktree читает устаревшую копию и получает ложный красный guard.

## Файлы среза
файлы: scripts/agent-timer.mjs scripts/lib/stages.mjs scripts/lib/hooks.mjs scripts/install-hooks.mjs scripts/guard.mjs scripts/dispatch.mjs scripts/iteration-close.mjs scripts/stages.test.mjs scripts/agent-timer.test.mjs tasks/speedup-stages-guard.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/stages.test.mjs (Git-bash в PATH)
- node scripts/agent-timer.mjs finish --help (или проба на тестовой карточке: stage-записи появились)
- node scripts/guard.mjs --strict
