# Задача: k3291 - backend JUnit

Status: DONE
Closed: 2026-12-16
Created: 2026-12-14
Родитель: tasks/tests-parallel-epic.md

Верификация 8 потоков (k3198 включил), surefire forkCount, пул Spring-контекстов, долгие интеграционные. Агент coder-1v упал без отчёта - перезапустить с меньшим срезом.

## Файлы среза
файлы: backend/src/test backend/pom.xml tasks/tests-parallel-backend.md

## Заметки

### Вердикт (15.12.2026, coder-1d)
k3198 действительно включил 8 потоков (коммит e3b3c128): `junit-platform.properties` (parallel.enabled, fixed 8),
интеграционные `@ContainerSuite` помечены `@Tag("integration") @Isolated @Execution(SAME_THREAD)`,
глобальные тесты (System.out, Locale) получили `@Execution`/`@ResourceLock`. Проверка прогоном подтверждает:
в логе mock-прогона работали все 8 воркеров JUnit (`Pool-1-worker-1..8`), сумма времён классов 56.4 с при
стене ~26 с (ускорение ~2.2x; потолок задают самые долгие классы и старт JVM/Maven, а не конфиг).

### Что изменено
- `backend/pom.xml:219-226` - явно закреплены surefire `forkCount=1` и `reuseForks=true` с комментарием:
  JUnit-параллельность и `@Isolated` работают внутри одной JVM; при forkCount > 1 форки не видят друг друга,
  снова сталкиваются на общем PostgreSQL/файлах и каждый держит свой набор Spring-контекстов.
  Проверено: effective-pom содержит `<forkCount>1</forkCount><reuseForks>true</reuseForks>`.
- `backend/src/test/resources/spring.properties` (новый) - `spring.test.context.cache.maxSize=16`
  (дефолт Spring 7.1 - 32, проверено javap). Каждый `@SpringBootTest` интеграционного класса имеет свой
  datasource URL -> свой контекст -> свой Hikari-пул (maximum-pool-size=10), общий PostgreSQL держит
  max_connections=400. 32 контекста = до 320 соединений (запас 80), 16 = до 160.

### Числа прогонов (backend/)
- до изменений, mock-профиль: 485 тестов, 0 падений, 0 ошибок, 1 skipped, 25.7 с; 8 разных воркеров в логе.
- до изменений, полный набор: 819 тестов, 0 падений, 0 ошибок, 1 skipped, BUILD SUCCESS, 7:44.
- после изменений, mock-профиль: 485 тестов, 0 падений, 0 ошибок, 1 skipped, BUILD SUCCESS, 12.3 с (тёплый кэш Maven; времени не ухудшили).
- после изменений, полный набор: 819 тестов, 0 падений, 0 ошибок, 1 skipped, BUILD SUCCESS, 7:40.
- соединения к общему PostgreSQL во время полного прогона (pg_stat_activity, 1 с): было peak 101 / avg 74.6 / 35 БД,
  стало peak 54 / avg 43.6 / 18 БД. Время сьюта не изменилось (7:44 -> 7:40), флейков нет -> `e2e/flakes.json` не трогал.
- `ArchitectureBoundariesTest`: 12 тестов, зелено в обоих полных прогонах.

### Не проверял / не применимо
- Повторная попытка распараллелить сами интеграционные классы (сейчас `@Isolated`) - это отдельный риск и объём:
  нужен аудит общего состояния каждого класса. В этом срезе сознательно не делал (coder-1v как раз упал на большом срезе).
- `npm run test`, `npm run typecheck:all`, eslint - не применимо: срез backend-only (Java/Maven).
- Три прогона подряд для «флейки ноль» уже сданы в k3198; здесь по одному полному прогону до/после.

### [BOARD] для оркестратора
Готово к ревью: 819/819 тестов зелено дважды, конфиг закреплён числами. Карточку можно переводить в Review.

### Что улучшить
Кандидат в `docs/practices.md` (не писал сам - файл вне среза):
`- [tests] Параллельный JUnit: surefire forkCount=1 обязателен при @Isolated-интеграционных (изоляция только внутри JVM), а размер Spring TestContext cache привязывать к max_connections x Hikari pool (k3291: peak 101 -> 54 соединения, 819 тестов, 7:44 -> 7:40) · 15.12.2026`

Мешало: полный backend-прогон - 8 минут, поэтому любая правка конфига проверяется только следующим полным прогоном.
Ускорило бы: отдельный профиль «интеграционные только» для точечной проверки пула контекстов без mock-части.

## Ревью (15.12.2026, review-5): APPROVE
- Вердикт записан машинно из снимка `wt-review-k3291` (хэш 13fb021c2b345ef3, коммит 2ad38a48), снимок не правился.
- Проверено ревьюером: 8 воркеров JUnit в mock-логе, `@ContainerSuite` = `@Tag(integration) @Isolated @Execution(SAME_THREAD)`; effective-pom `forkCount=1`, `reuseForks=true`; `spring.test.context.cache.maxSize=16` против дефолта 32 (javap), Hikari 10, PostgreSQL max_connections=400; `DevDataInitializerTest` `@Isolated`, `RecipeCategoryNormalizeKeyTest` `@ResourceLock(GLOBAL)`.
- Повторено: mock-полоса 485 тестов 0/0/1 дважды (18.2 с и 11.1 с), `ArchitectureBoundariesTest` 12/12, флейков 0, `e2e/flakes.json` не изменён.
- Не проверено: полный набор 819 и статистика соединений (8-минутный прогон, состояния «до» в снимке нет).
- Замечание: верхняя секция отчёта coder-1d устарела (литерал forkCount=1 → `${forkCount}` в 2ad38a48); блок «Теория для проверки» у автора отсутствовал.
