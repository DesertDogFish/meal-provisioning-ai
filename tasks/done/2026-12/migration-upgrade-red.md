# Задача: Migration Upgrade - текущий бэкенд не стартует на БД предыдущей версии

Status: DONE
Created: 2026-12-14
Closed: 2026-12-14
Источник: CI #391 на de6bf59b, job Migration Upgrade (existing DB), шаг «Start CURRENT backend against the already-migrated DB» - failure.

## Факт
Job поднимает БД на предыдущем релизе, применяет миграции текущего дерева, собирает jar текущего дерева и запускает его: `curl http://localhost:8080/api/v1/meta` должен ответить за 300 c. Не стартовал - в CI логе `backend-upgrade.log` (шаг «Backend startup log») есть причина.

## Что сделать
- [ ] 1. Достать `backend-upgrade.log` из CI-артефактов/лога job: там стектрейс Spring/Flyway.
- [ ] 2. Воспроизвести локально: поднять контейнер provision-postgres на дампе предыдущей версии, собрать jar, запустить, смотреть лог.
- [ ] 3. Типовые корни: Flyway validate (checksum/lookup вне миграций), незакрытая миграция, старт на схеме без колонки/индекса, ошибка JPA validate.
- [ ] 4. Починить корень (миграция или конфиг), а не ослабить job.
- [ ] 5. Числа: лог «backend поднялся» + flyway info с ожидаемой версией.

## Приёмка
- Job Migration Upgrade зелёный на чистой ветке main, апгрейд на БД предыдущей версии происходит без ручных шагов.

## Заметки
- Карточка: k2570
- Связано: CI #391, деплой/миграции (skills/migrations.md).

## Результаты
