# Фидбек агентов: что улучшить в процессе

Сводный лог советов из отчётов сабагентов, агрегированный: повторяющиеся всегда сверху,
со счётчиком совпадений. Обязателен к использованию при постановке задач (брифы)
и в цикле улучшений. Записи добавляет оркестратор, разбирая отчёты; у каждой записи
есть исход: карточка, применение или закрытие с причиной. Последний столбец - итерация,
в которой совет появился: по нему гейт считает возраст.

```bash
node scripts/feedback.mjs add --text "…" --agent <имя> --card <id>
node scripts/feedback.mjs list
node scripts/feedback.mjs triage <n> --card k####        # маршрутизировать в карточку
node scripts/feedback.mjs triage <n> --close "причина"   # дубль/не актуально/принято иначе
node scripts/feedback.mjs triage <n> --apply --card k#### # применён, со ссылкой
node scripts/feedback.mjs dedupe --apply                 # схлопнуть дубли
node scripts/feedback.mjs gate                           # гейт: есть ли зависшие
```

| n | совет | совпадений | источники | статус | итерация |
|---|---|---:|---|---|---|
| 1 | Стенд и backend.mjs: состояние стенда не проверялось, лог пустой, up умирал вместе с job-сессией; нужен doctor | 5 | сводка #17, #21, #24, #25, #35 | применён (сводка) |  |
| 2 | Изоляция worktree: общее дерево ломало typecheck из-за соседних агентов | 2 | сводка #11, #16 | применён (сводка) |  |
| 3 | OPS-инструменты и полигон: ops_edit_file на backend/** и polygon --reset не чистил блюда | 2 | сводка #1, #3 | применён (сводка) |  |
| 4 | Бриф: вставлять снимок фактов и чисел гейтов на момент сборки | 1 | сводка #6 | закрыт: сделано: scripts/brief.mjs - снимок фактов в брифе (проверено k3701) | 264 |
| 5 | ops_grep без exclude dist/build/coverage дампит бандл в вывод | 1 | coder-recipe-send (k1691) | закрыт: не актуально: ops_grep - инструмент DSH, не код проекта; glob-исключения в SDK есть | 264 |
| 6 | в брифе сразу писать, что BottomSheet уже даёт фокус, Esc и возврат фокуса | 1 | coder-recipe-send (k1691) | закрыт: принято в практики: skills/subagent-brief.md - BottomSheet/Modal уже даёт фокус, Esc и возврат | 38 |
| 7 | контракт :batch тестировать до UI-среза, иначе UI защищается от дефекта бэкенда | 1 | coder-recipe-send (k1691) | закрыт: сделано: src/api/contractMealsBatch.test.ts + backend TripServiceBatchIntegrationTest | 264 |
| 8 | зафиксировать политику покрытия заранее: порог против «не трогать UI редизайна» | 1 | coder-ci-gates (k1668) | закрыт: сделано: scripts/coverage-gate.mjs + docs/practices.md (perFile >= 80%) | 264 |
| 9 | петля coverage длинная - нужен быстрый замер только нужных файлов | 1 | coder-ci-gates (k1668) | в карточке k4222 | 264 |
| 10 | bundle-гейт считает sw.js и pwa-артефакты - чинить измерение, а не поднимать baseline | 1 | coder-ci-gates (k1668) | закрыт: сделано: scripts/bundle-size.mjs - pwa-артефакты не считаются кодом приложения | 264 |
| 11 | тесты-заглушки дают ложное покрытие - проверять, что тест импортирует модуль | 1 | coder-ci-gates (k1668) | закрыт: сделано: scripts/guard.mjs - правило k2040: тест обязан импортировать модуль | 43 |
| 12 | мок-сид не умеет AUTO_LINKED - добавить в сид пару почти-дубль для живой проверки | 1 | coder-resolution-s1 (k1697) | в карточке k4216 | 264 |
| 13 | одно имя autoLinked с разным смыслом на фронте и бэкенде - переименовать до вкладок | 1 | coder-resolution-s1 (k1697) | закрыт: сделано: src/types/resolution.ts + ResolutionSummary.autoLinked аддитивен на бэкенде | 264 |
| 14 | countResolution и autoLinkedItems не знают AUTO_LINKED - нужна одна таблица статус → вкладка | 1 | coder-resolution-s1 (k1697) | закрыт: сделано: src/utils/resolutionView.ts - countResolution знает AUTO_LINKED | 264 |
| 15 | контрактный тест парсит Java-исходники - сгенерировать JSON-схему DTO и сравнивать с ней | 1 | coder-resolution-s1 (k1697) | в карточке k4216 | 264 |
| 16 | тест на персист интервала автосинка и починка: экран тестировали только на разметку | 1 | coder-settings-tests (k1700) | закрыт: сделано: src/sync/syncSettings.test.ts (персист интервала) + SyncManager.auto.test.ts | 45 |
| 17 | один общий харнесс renderSettings с моками вместо копипаста vi.mock | 1 | coder-settings-tests (k1700) | закрыт: сделано: src/pages/settingsTestHarness.tsx - общий харнесс | 45 |
| 18 | typecheck проверять по своему срезу - сейчас краснеет из-за чужих файлов | 1 | coder-settings-tests (k1700) | закрыт: сделано: scripts/typecheck-scope.mjs | 264 |
| 19 | для каждого экрана фиксировать контракт 4 состояний для всех видов (веб и мобайл) | 1 | coder-settings-tests (k1700) | закрыт: принято в практики: docs/practices.md (k3701) | 264 |
| 20 | фикс JPA-записи проверять SpringBootTest-интеграцией, а не моком репозитория - мок прятал [null,null] | 1 | coder-batch-fix (k1691) | закрыт: принято в практики: docs/practices.md (k3701) | 264 |
| 21 | mockError бросает bang-object вместо Error - detail теряется; мок должен бросать ApiClientError | 1 | coder-batch-fix (k1691) | закрыт: сделано: src/api/mockCatalogHelpers.ts - mockError бросает ApiClientError | 38 |
| 22 | id вида m-Date.now в моке слипаются при батче - проверить все такие id в src/api | 1 | coder-batch-fix (k1691) | закрыт: сделано: src/api/mockState.ts - mockIdSeq вместо m-Date.now | 264 |
| 23 | полигон не чистил блюда с самого начала - инвариант etalonOk проверять тестом в CI | 1 | coder-batch-fix (k1691) | закрыт: сделано: scripts/polygon.mjs resetMeals + scripts/polygon-invariant.test.mjs | 264 |
| 24 | батчить чтения (stat+grep+read в Promise.all) с первого шага - экономит ходы | 1 | coder-batch-fix (k1691) | закрыт: принято в практики: docs/practices.md (k3701) | 38 |
| 25 | дать проверять полигон без живого бэкенда (mock-режим или явный флаг «стенд не поднят») | 1 | coder-settings-fix (k1700) | в карточке k4218 | 45 |
| 26 | починить ops_edit_file на Windows - стабильно ACCESS_DENIED, edit работает | 1 | coder-settings-fix (k1700) | в карточке k3992 | 264 |
| 27 | новые тесты были зелёными при живых дефектах - сразу утверждения про persisted-состояние и disabled/aria-busy | 1 | coder-settings-fix (k1700) | закрыт: принято в практики: docs/practices.md (k3701) | 264 |
| 28 | в бриф включать CSS-файлы, которые неизбежно меняются с a11y-разметкой | 1 | coder-settings-fix (k1700) | в карточке k3028 | 264 |
| 29 | стенд умирает молча: backend.mjs up не печатает первопричину, лог пустой и рвётся при рестарте | 1 | coder-dish-image (k1693) | применён (k3701) | 264 |
| 30 | демо-креды не документированы: admin@provision.app/password123 из e2e не работает на сиде - писать dev-пароль в лог или ADMIN_PASSWORD в .env.example | 1 | coder-dish-image (k1693) | в карточке k4220 | 264 |
| 31 | dev-флаг allow-private-image-hosts для проверки ингеста картинок руками (сейчас локальные адреса отбиваются SSRF-фильтром) | 1 | coder-dish-image (k1693) | в карточке k4220 | 264 |
| 32 | в брифе несовместимые требования (поднять PostgreSQL / полигон) - лучше сразу давать готовую команду с временной БД | 1 | coder-dish-image (k1693) | закрыт: сделано: scripts/brief-env.mjs - окружение готово в брифе | 264 |
| 33 | контракт в одном месте: null/'' была развилка в трёх реализациях (FE, BE, mock) - нужна таблица контракта или contract-тест mock↔real | 1 | coder-k1693-fix (k1693) | в карточке k4216 | 264 |
| 34 | тест должен проверять эффект, а не payload: фронтовый закреплял null, т.к. проверял аргументы api.put | 1 | coder-k1693-fix (k1693) | закрыт: принято в практики: docs/practices.md (k3701) | 264 |
| 35 | в брифе указывать семантику (null = не трогать) как инвариант, а не только номера строк | 1 | coder-k1693-fix (k1693) | закрыт: принято в практики: skills/subagent-brief.md (k3701) | 13 |
| 36 | Бриф: в MAVEN_OPTS опечатка -XX:EnableDynamicAgentLoading (нужен +); Docker/Testcontainers был доступен, хотя бриф говорил обратное - лишний прогон. | 1 | coder-2 (k2312) | применён (k3701) | 264 |
