# Задача: brief.mjs - явная гипотеза только из открытых

Status: IN_PROGRESS (генерируется, не править руками)
Created: 2026-12-16
Источник: оркестратор 16.12 передавал --hypothesis H84, уже подтверждённую, и кодер получал в брифе «Гипотеза цикла: H84 (указана явно (--hypothesis))» вместо реальной движущейся H85.

## Проблема
scripts/brief.mjs:144-153: явный --hypothesis сильнее автоматики, проверяется только существование номера в реестре tasks/improvement-cycle.md (:146-148). Статус (проверяется / подтверждена / опровергнута / снята) не проверяется, поэтому закрытая H попадает в бриф.

## Что сделать
- При явном --hypothesis сверять статус: допустимы только «проверяется» (и «новая», если так помечено); иначе exit 3 с сообщением «HNN не открыта (статус X) - выбери открытую или не передавай флаг, автоматика возьмёт движущуюся» и подсказкой node scripts/hypotheses.mjs.
- Тест: подтверждённая H -> exit 3 и сообщение; открытая H -> бриф содержит её и «указана явно»; без флага -> берётся движущаяся.
- Поведение без флага не меняется.

## Файлы среза
файлы: scripts/brief.mjs scripts/brief.test.mjs tasks/brief-explicit-hypothesis-status.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/brief.test.mjs (все passed, включая новые).
- node scripts/brief.mjs --card k3450 --agent probe --role coder --hypothesis H84 -> exit 3.
- node scripts/brief.mjs --card k3450 --agent probe --role coder -> H85 в строке «Гипотеза цикла».
- node scripts/guard.mjs --strict; npx eslint scripts/brief.mjs.

## Результат (16.12.2026, coder-37)
- Сделано: scripts/brief.mjs:28 импорт `isOpen, loadRegistry`; :142-159 явный `--hypothesis` ищется через `loadRegistry().registry`; не-открытый статус → exit 3: «HNN не открыта (статус X) - выбери открытую или не передавай флаг, автоматика возьмёт движущуюся» + подсказка `node scripts/hypotheses.mjs`; отсутствие в реестре → прежнее сообщение.
- Допустимы `isOpen(status)` (проверяется / в проверке / ожидает-ci) или статус «новая»; вердикт / снята / заморожена → отказ.
- Тесты scripts/brief.test.mjs: фикстура копирует `scripts/rules` (до этого 10 failed из-за ERR_MODULE_NOT_FOUND timer-journal.mjs), добавлены H2 (открытая), H3 (подтверждена) и 3 теста: закрытая → exit 3 + сообщение + подсказка; открытая → exit 0 и «указана явно»; без флага → H1 движущаяся, не H2.
- Числа: vitest scripts/brief.test.mjs — 13 passed / 0 failed (до: 10 failed); eslint scripts/brief.mjs scripts/brief.test.mjs — 0 errors; guard --strict — exit 0, 0 нарушений; H84 — exit 3; H85 — exit 0, «H85 (указана явно)»; без флага — H85, как до правки.
- Не проверял: полный `npm run test` и UI-экраны (не применимо: срез только скрипты процесса).
