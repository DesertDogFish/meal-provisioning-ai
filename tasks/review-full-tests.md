# Задача: ревьюер и полный прогон тестов

Status: READY (генерируется, не править руками)
Created: 2026-12-16

## Сделано (16.12.2026, правило владельца)
В [skills/orchestrator.md](../skills/orchestrator.md) §«Цикл среза» добавлен п. 6а: перед `git push` в main прогоняются тесты затронутой стороны - один change или много, не важно: `npm run test` для `src/**`, полный `mvn test` для `backend/**`, при сомнении оба; красный прогон не пушится, числа записываются в карточку. Полный набор гоняет оркестратор после мержа, ревьюер не дублирует его в read-only снимке.
Коммит: d944f8b5.

## Отложено (решение владельца, 16.12.2026: «пока без машинной фигни»)
- ~~Машинный гейт `review-record`/guard на approve без чисел тестов~~ - снято карточкой k4328 (17.12.2026): гейт делается по требованию владельца.
- Проброс .env/node_modules в снимок ревью - если понадобится.

## Заметки
- k4328 (17.12.2026): машинный гейт. План: `tmp/plan-k4328.md` (flow). Раннер `scripts/review-tests.mjs` делает writable worktree и гоняет полный набор затронутой стороны (src → `npm run test`, backend → `mvn test`), evidence-формат и строгая валидация - `scripts/lib/review-tests.mjs`; `review-record` не принимает approve без `--tests`. Расширение среза до 8 файлов одобрено оркестратором.

## Файлы среза
файлы: scripts/lib/review-tests.mjs scripts/review-tests.mjs scripts/review-tests.test.mjs scripts/review-record.mjs scripts/review-record.test.mjs skills/orchestrator.md skills/subagent-brief.md tasks/review-full-tests.md
