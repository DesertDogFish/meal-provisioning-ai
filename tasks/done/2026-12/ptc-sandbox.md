# Задача: PTC-слой - песочница программ агента над store

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4675
Владелец 17.12: «честный слой через код» - агент пишет программу, она исполняется в песочнице над данными.

## Что сделать
1. `scripts/lib/store/sandbox.mjs`: `runProgram(code, { store, timeoutMs = 5000, memoryMb = 64 })`.
   - Контекст `node:vm` с белым списком: только `db` (репозитории store) и чистые хелперы (JSON, Math, console-в-буфер).
   - НЕТ: require, process, fs, fetch, import, globalThis харнесса, setTimeout-эскейпов.
   - Лимиты: таймаут, ограничение памяти (если доступно), лимит размера результата.
   - Возврат: { ok, value (JSON), logs, error } - только сериализуемый JSON.
2. `scripts/lib/store/sandbox.test.mjs`:
   - программа читает карточки через `db.cards.list()` и возвращает сводку;
   - `require('fs')` → ошибка;
   - `process.exit(1)` → ошибка (process недоступен);
   - бесконечный цикл → таймаут;
   - возврат огромного объекта → отказ по размеру;
   - нормальная программа с console.log → logs в результате.
3. Не подключать к инструментам оркестратора в этом срезе - только слой и тесты (интеграция - отдельной карточкой после проверки лимитов).

## Файлы среза
файлы: scripts/lib/store/sandbox.mjs scripts/lib/store/sandbox.test.mjs tasks/ptc-sandbox.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/sandbox.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
