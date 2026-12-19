# Задача: тесты App H

Status: REVIEW (генерируется, не править руками)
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
файлы: scripts/lib/**/*.test.mjs scripts/lib/flow-runner.test.mjs scripts/lib/tools/releases.mjs scripts/lib/tools/releases.test.mjs tasks/tests-app-h.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts (Git-bash в PATH)
- node scripts/guard.mjs --strict

## Результаты (k4851, coder-2w, 18.12.2026)

- Прицельный прогон среза (11 файлов, включая migrate-to-store): **469 passed / 0 failed**. Полный скрипт-набор: 1990 тестов - 1835 passed / 153 failed / 2 skipped; все 153 падения - окружение без `bash`/Git-bash в PATH в 8 чужих файлах, в файлах среза падений нет.
- `release.pushBy` приведён к реестру O.6 (`owner|orchestrator|auto`): `scripts/lib/tools/releases.mjs` проверял несуществующее значение `agent`, из-за чего 10 тестов `releases.test.mjs` были красными на HEAD (найдено при замере покрытия, срез расширен решением оркестратора). Сейчас: владелец (`user`) пушит всегда, оркестратор (`lead`) - при `orchestrator|auto`, `owner` - только владелец; `agent` отклоняется и настройкой, и кодом.
- Добавлено 35 тестов: flow-runner +12 (8 отказов checks, финальный этап → done, manualMove-валидация, advance(block), TypeError настроек), services +11 (отказы переиспользования агента: retired/роль/TTL/контекст; контракт пула и chooseForStage; spawnCategory; lastWorker-цепочка; preflight; live-status unavailable/метка инструмента/доставка пингов/контракт), sandbox +5 (потолок логов по строкам и байтам; валидация аргументов runProgram), experiments +3 (кривые входы effective settings, rule строкой, пропуски; валидация pain и bandit), git-provider +3 (нечитаемый JSON, нет fetch, createPr from/to и ответ без html_url, 5xx/прочие HTTP), store +1 (ключ receipts: вложенные массивы, актор/idemKey, контракт).
- После sync с dev покрыты и отмечаются «есть»: миграция v3→v4 (store.test.mjs, k4831), старая доска→SQLite со сверкой N→N (migrate-to-store.test.mjs, k4847).
- Не применимо: `db.write`/write-семантика §L.7 (не реализована), prune 700/900 (не реализован), экспорт секретов (нет кода), UI-мокапы (проверяет владелец).
- Отчёт: `tmp/report-k4851.md` (таблица App H).
