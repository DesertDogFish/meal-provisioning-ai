# k1646 — персистентность мока: усилить запись и каталог

**Status: IN_PROGRESS**
**Карточка:** k1646 (ревью k1645, которая уже в проде). **Агент:** coder-persist2.
**Полигон:** поход 37 (`node scripts/polygon.mjs --reset`); походы владельца 1 и 2 — только
чтение; фикстура паритета — поход 50.

## Проблема (из ревью k1645)

Мок — база Android-приложения (WebView), поэтому обрывы процесса реальны (свайп из списка
задач). Четыре дефекта:

1. **Запись не дожидается.** `mockServer.handleRequest` планирует `scheduleMockPersist()` без
   `await`; последние клики живут только в памяти до `pagehide`-флаша. Замер ревью: в гонке из
   10 отметок к моменту reload в IndexedDB лежало 1–2.
2. **Нет версии сида.** Документ хранит каталог целиком, но миграции «демо-сид обновился» нет:
   установка с сохранённым документом не увидит новый демо-каталог (k1688) до
   `__pvMockReset()`, то есть до потери правок.
3. **`mockAuth /auth/me` при неизвестном токене отдаёт `users[0]` (admin).** После
   `__pvMockReset()` саморегистрация в демо становится админом без предупреждения; реальный
   бэкенд отвечает `401`.
4. **Доки врут о двух вещах:** `mockPersistence` импортирован в `mockServer.ts` **статически**
   (а не «только динамически»), и каталог мока — **демо-сид** (18 записей), «452 продукта» —
   это реальный каталог бэкенда.

## Решение

1. **Дожимать запись.** `mockServer.handleRequestAsync()` = синхронный `handleRequest` +
   `await flushMockPersist()` для не-GET; mock-ветки `ApiClient` (`request`, `postFile`) ходят
   через него, поэтому «ответ пришёл» = «в IndexedDB лежит». Коалесирование сохранено
   (`flushMockPersist` ждёт тот же цепочный промис `writing`, лишних записей не добавляет).
   Синхронный `handleRequest` остаётся: 20+ контракт-/unit-тестов мока, `getBlob`,
   `handleAuth`-вызовы и паритетные пробы — читающие/синхронные.
2. **`seedVersion` в документе.** `MOCK_SEED_VERSION` в `mockStateSnapshot.ts`, поле в документе
   и в строке `state/main`. При гидратации `row.seedVersion < MOCK_SEED_VERSION` → каталог
   (products/categories/recipes/prices) пересобирается из сида, а строки, которых в сиде нет
   (созданные вручную продукты/рецепты, trip-scoped снепшоты), сохраняются. Походы, отметки,
   чеки, исключения, правки состава, ручные позиции, стагинг, интеграции, пользователи — из
   документа, сид их не трогает. Документ без `seedVersion` (все записи до k1646) считается
   версией 0 → один обновляющий проход.
3. **401 на неизвестный токен.** `/auth/me` резолвит пользователя только по
   `mock-access-token-<id>`; нет токена/матча/пользователя → `{status: 401, title:
   'Unauthorized', detail: 'Invalid or expired access token'}` (форма как у login/бэкенда).
4. **Доки:** `tasks/mock-persistence.md` (статический импорт, демо-сид 18 vs 452),
   `ARCHITECTURE.md` §Режимы работы (то же), `README.md` — строка про версии документа.

## Подзадачи

- [x] 1. `mockServer.handleRequestAsync` + `await` в mock-ветках `ApiClient`
- [x] 2. `MOCK_SEED_VERSION`, поле в документе/строке, обновление каталога из сида
- [x] 3. `/auth/me`: 401 при неизвестном токене
- [x] 4. Доки: `tasks/mock-persistence.md`, `ARCHITECTURE.md`, `README.md`
- [x] 5. Тесты: unit (await записи, seedVersion, 401) + e2e (10 мутаций → reload; seed bump; 401)
- [ ] 6. Гейты: lint, typecheck:all, test, build (изоляция), parity preflight/full-diff, полигон

## Заметки

- **Почему не авто-хэш сида.** Версия сида — константа, поднимаемая при изменении демо-данных
  (`MOCK_SEED_VERSION`). Автогэш содержимого выглядел соблазнительно, но менял бы документ на
  каждой правке формата сида и делал бы «обновление каталога» неотличимым от шума; версия
  явная и проверяемая тестом.
- **Слияние каталога, а не замена.** Сид выигрывает по своим id (обновление демо-каталога);
  сохранённые строки с id, которых в сиде нет, остаются (иначе после обновления сида исчезли
  бы созданные вручную позиции и снепшоты походов — походы на них ссылаются).
- **Пользователи не из сида при seed-bump**: иначе саморегистрация и токены терялись бы при
  каждом обновлении демо-каталога.

## Результаты

**Изменено (файл:строка):**

- `src/api/mockStateSnapshot.ts` — `MOCK_SEED_VERSION = 1` (поднимать при изменении демо-каталога);
  `seedVersion` в `MockStateDocument`/`captureMockState`; `mergeCatalogWithSeed()` (сид выигрывает
  по своим id, строки вне сида сохраняются); `applyMockStateData(data, refreshCatalogFromSeed)`;
  `MockApplyResult.refreshedFromSeed/savedSeedVersion`.
- `src/api/mockPersistence.ts` — `MockStateRow.seedVersion`, запись/чтение поля, перезапись
  документа после миграции **или** обновления каталога, лог «каталог обновлён из сида vN → vM».
- `src/api/mockServer.ts` — `isMutatingMethod()` (GET/HEAD — не мутации), `handleRequestAsync()`
  (синхронный `handleRequest` + `await flushMockPersist()`), статический импорт `flushMockPersist`.
- `src/api/client.ts` — mock-ветки `request()` и `postFile()` ходят через `handleRequestAsync`.
- `src/api/mockAuth.ts` — `/auth/me`: неизвестный/битый/отсутствующий токен → 401
  `{title: 'Unauthorized', detail: 'Invalid or expired access token'}`, `users[0]` больше нет.
- Тесты: `src/api/mockStateSnapshot.test.ts` (+3: seedVersion в снимке, обновление каталога с
  сохранением правок/ручных позиций, документ с текущим seedVersion каталог не пересобирает),
  `src/api/mockPersistence.test.ts` (+3: каждая из 10 мутаций уже в документе сразу после ответа,
  без flush; `seedVersion` в строке; старый документ → каталог из сида, отметки целы),
  `src/api/mockAuth.test.ts` (новый, 5: 401 без токена/битый/неизвестный id, токены сида,
  саморегистрация = USER), `e2e/mock-persistence.spec.ts` (+3).
- Доки: `ARCHITECTURE.md` (§Режимы работы: seedVersion, ожидание записи, статический импорт,
  401, демо-сид 18 vs 452), `README.md` (раздел mock-режима), `tasks/mock-persistence.md`.

**Числа проверок (реальные прогоны 10.12.2026, не «на глаз»):**

| Проверка | Команда | Результат |
|---|---|---|
| unit/компонентные | `npm run test` | **1553/1553, 202 файла** (новых: snapshot +3, persistence +3, mockAuth +5) |
| типы | `npm run typecheck:all` | PASS (frontend + e2e + node + test tsconfig) |
| линт изменённых файлов | `npx eslint <9 файлов>` | 0 проблем (exit 0) |
| сборка (изоляция мока) | `npm run build` | PASS; в `dist` **0** файлов с `mockServer/mockPersistence/ProvisionMockDB/MOCK_SEED_VERSION` |
| e2e (запись, сид, auth) | `npx playwright test e2e/mock-persistence.spec.ts --project=chromium` | **6/6** (3 из k1645 + 3 новых) |
| паритет пре-флайт | `node scripts/parity/preflight.mjs` | чисто |
| паритет `m-trip-checks` | `node scripts/parity/full-diff.mjs --screen m-trip-checks --trip 50` | ролей 19, сопоставлено 19; **пропусков 0, расхождений 0, наложений 0** |
| паритет `m-trip-menu` | `node scripts/parity/full-diff.mjs --screen m-trip-menu` | ролей 21, сопоставлено 21; **пропусков 0, расхождений 0, наложений 0** |
| полигон | `node scripts/polygon.mjs --reset` | поход 37 — **эталон ДА**: чеки 0, куплено 0, исключено 0, stage=shopping, meals=1, checklist=4, cost=266.12 |
| бэкенд | `node scripts/backend.mjs status` | порт 8080, pid 21472, API отвечает |

**Интерактив (Playwright, mock-режим, `e2e/mock-persistence.spec.ts`):**

1. «10 быстрых отметок без reload → reload»: 10 чекбоксов отмечены подряд, reload сразу после
   десятой галочки → после перезагрузки **10 из 10** отмечены и в документе `bought: 10`. PASS.
2. «Смени seedVersion/сид → reload»: в документ записан `seedVersion: 0` + старое имя продукта
   `ing1` («УСТАРЕВШЕЕ ИМЯ») и ручная позиция `ing-manual-e2e`; после reload каталог из нового
   сида (имя сидовое, `УСТАРЕВШЕЕ ИМЯ` исчезло, ручная позиция на месте), отметки «куплено»
   целы, документ перезаписан с `seedVersion ≥ 1`. PASS.
3. «Неизвестный токен → 401»: `accessToken = mock-access-token-999` → `/auth/me` отвечает
   **401** (а не admin из `users[0]`). PASS.

**Этапы и минуты** (`node scripts/agent-timer.mjs`, оценочно по меткам времени):

| Этап | Мин |
|---|---|
| bootstrap (бэкенд, чтение правил/таймера) | 1 |
| study (код персиста, снимок, auth, клиент, тесты, доки) | 4 |
| data (файл задачи, полигон) | 1 |
| implement (4 правки + тесты) | 3 |
| tests (unit, типы, линт, build) | 2 |
| gates (preflight, m-trip-checks, m-trip-menu, полигон) | 2 |
| interactive (e2e: 10 мутаций, seed-bump, 401) | 1 |
| report (файл задачи, числа) | 1 |

**Что осталось / риски:**

- На реальном Android-девайсе не проверял (как и k1645): эквивалент — Chromium/Playwright с
  настоящим `page.reload()`.
- Цена фикса 1: +1 запись в IndexedDB на мутацию (приемлемо по условию задачи); коалесирование
  сохранено, `flushMockPersist` ждёт тот же `writing`, лишних параллельных записей нет.
- `MOCK_SEED_VERSION` — ручной счётчик: при следующем изменении демо-каталога его нужно поднять
  (комментарий в коде, раздел «Заметки»).
- `handleRequest` остался синхронным: 20+ контракт-/unit-тестов мока и `getBlob` не тронуты;
  приложение ходит только через `handleRequestAsync`.

## [BOARD] для доски

- k1646 → Review. Всё зелёно: 1553/1553 unit, 6/6 e2e, typecheck/lint/build PASS, паритет 0/0/0,
  полигон 37 эталон. Файл: `tasks/mock-persistence-hardening.md`. Не коммичено (по брифу).
- В рабочем дереве чужие правки: `.dsh-kanban.json`, `provisions/design-lab/page-settings.json`,
  `tasks/metrics-raw.jsonl` (записи таймера) — не моя задача.
