# Задача: ревьюер обязан прогнать полный набор тестов до approve

Status: READY (генерируется, не править руками)
Created: 2026-12-16
Источник: сессия оркестратора 16.12 - часть ревьюеров ограничивалась точечными прогонами (review-49: «полные npm run test, typecheck, lint не гонял»; review-48: только RecipeCategoryMigrationTest), красное всплывало позже.

## Проблема
Ревьюер может выдать approve, не прогнав полный набор затронутой стороны. Снимок ревью read-only, без .git и node_modules, без .env - полный прогон там либо невозможен, либо ломает treeHash (backend/target, coverage). В брифе нет жёсткого критерия «approve только с числами полного набора».

## Что сделать
1. Правило в skills/port-review.md и в бриф ревьюера (brief.mjs): approve допускается только с числами полного набора затронутой стороны (npm run test для src/**; полный mvn test для backend/**), записанными в отчёт и в карточку.
2. Прогон - в writable worktree кодера (или в снимке с проброшенными .env + node_modules), не в запечатанном read-only; в отчёте указывать, где гонял.
3. Машинный гейт: review-record.mjs принимает approve только с полем tests (числа прогона), guard краснеет на approve без него. Это правка guard-гейтов - обязательна независимая ревью.
4. Тесты: review-record отказывает без tests; guard ловит approve без tests; фикстуры.
5. Проверки: npx vitest run --config vitest.scripts.config.ts по затронутым; node scripts/guard.mjs --strict; eslint.

## Файлы среза
файлы: scripts/review-record.mjs scripts/brief.mjs scripts/guard.mjs scripts/rules/*.mjs skills/port-review.md tasks/review-full-tests.md
