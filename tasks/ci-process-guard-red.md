# Задача: Process Guard красный - 4 script-теста

Status: TODO
Created: 2026-12-15
Карточка: k3998

## Проблема
CI job «Process Guard (board, journals, hypotheses)» на 95f5b89d: 8 failed / 998 passed в 4 файлах.
Локально (Windows, 15.12.2026) воспроизводятся 4 падения:

1. `scripts/guard.test.mjs` > «метка, которой нет в labels → косяк»: ожидает текст /${'несуществующие метки'}/,
   а guard печатает «файл доски не читается: k1: метка ghost не объявлена» - тест и сообщение guard разошлись.
2. `scripts/iteration-close.test.mjs` > k2230 (×2 теста): exit 1 вместо 0, ожидание /guard --strict чист/.
3. `scripts/spawn-guard.test.mjs` > k2277: агент review-1 блокируется Review-правилом (exit 1 вместо 0).

Кодер k3949 воспроизвёл 4 падения на чистой базе HEAD 8bd61b08 - долг main, не регрессия среза.

## Что сделать
1. Починить guard.test/iteration-close.test/spawn-guard.test или соответствующий код - по правилу: тест и код должны отражать одно решение.
2. Прогон: `npx vitest run --config vitest.scripts.config.ts scripts/ci-local.test.mjs scripts/guard.test.mjs scripts/iteration-close.test.mjs scripts/spawn-guard.test.mjs` - зелёный.
3. `node scripts/guard.mjs --strict` чист.

## Проверки
- 4 файла тестов зелёные локально.
- Process Guard job зелёный в CI после пуша.
