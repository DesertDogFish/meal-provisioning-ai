# Задача: backend fast-профиль по тегу integration (срез 2 k3285)

Status: READY
Created: 2026-12-16
Родитель: k3285 (эпик параллельных тестов), срез 2
Исполнитель: coder-16 (ветка coder-16, worktree wt-coder-16)

## Проблема
backend/pom.xml: профиль fast исключает тесты по именам файлов (**/*IntegrationTest.java, **/*SmokeTest.java),
а не по тегу. Из 58 @ContainerSuite-классов 18 остаются в fast-лейне (PR-гейт CI) и поднимают
Testcontainers/PostgreSQL вопреки «без интеграционных».

## Что сделать
- Заменить <excludes> в профиле fast на <excludedGroups>integration</excludedGroups> (как у mock).
- backend/README.md: описание fast-лейна по замеру.
- Замер до/после: сколько контейнерных классов/тестов остаётся в fast; прогон fast зелёный; время.

## Проверки
- mvn -P fast ... (числа классов/тестов до/после, время).
- node scripts/guard.mjs --strict.

## Заметки
[BOARD] План эпика: tmp/plan-k3285.md, апрув flow k3285. Отчёт: tmp/report-k3285.md.
