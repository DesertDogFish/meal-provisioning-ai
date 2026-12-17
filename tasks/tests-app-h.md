# Задача: тесты App H

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4851
Источник: tasks/orchestrator-plugin-epic.md Приложение H.

## Что сделать
Проверить покрытие по списку App H и добить недостающее (не дублировать существующее):
- store: миграции v3→v4, downgrade, backup/окно копий, receipts, token-auth («без токена с чужого адреса нельзя»), шифрование (секрет не в экспорт/логи);
- sandbox: побег через constructor/import, reject, лимиты времени/памяти/результата, write-семантика;
- flow-engine/runner: полный пресет, attention/manualMode, checks со свежестью, receipt, manual_move и восстановление по колонке;
- services: chooseForStage все ветки, integrate refusal-причины, live-status;
- releases: права по акторам, второй активный релиз, confirm;
- git-provider: red>pending>green, unknown при ошибке, таймаут;
- experiments: кластерный bootstrap, adopt/revert/extend, effective settings.
Отчёт: таблица «пункт App H → тест есть / добавлен / не применимо».

## Файлы среза
файлы: scripts/lib/**/*.test.mjs tasks/tests-app-h.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts (Git-bash в PATH)
- node scripts/guard.mjs --strict
