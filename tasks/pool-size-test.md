# Задача: фикс ожидания pool.size

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5737
Повод: k5672 полный scripts-прогон дал 2 failed в process-settings.test.mjs: тест ждёт pool.size = 3, а после добавления subq-savant-1.4 (count 2, владелец 18.12) пул = 4 (2 savant + 2 flash).

## Что сделать
1. Воспроизвести: npx vitest run --config vitest.scripts.config.ts scripts/process-settings.test.mjs - 2 failed.
2. Не хардкодить 4: тест должен считать ожидание из scripts/process-config.json (sum maxWorkers или count) - тогда смена пула владельцем не ломает тест.
3. Если тест проверяет текст «3 слота» - заменить на вычисляемое значение.
4. Повторный прогон: 0 failed; полный scripts-прогон без новых падений.

## Файлы среза
файлы: scripts/process-settings.test.mjs tasks/pool-size-test.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/process-settings.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
