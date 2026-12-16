# Задача: CI - Backend Tests 6 мин в один job, разнести на параллельные

Status: IN_PROGRESS (генерируется, не править руками)
Created: 2026-12-16
Решение владельца (16.12.2026): «все джобы, что мы можем себе позволить - параллельно».

## Замер (прогон 49802732783, минуты)
Migration Upgrade 1 · Frontend Tests 2 · Process Guard 1 · Conventional Commits 0 · **Backend Tests 6** · E2E shared stand 1 · E2E parallel 3+3 · Repo Hygiene 0 · Docker Build 2 · Security Scans 1.
Джобы уже идут параллельно, но стенка = самый долгий: Backend Tests 6 мин.

## Что сделать (.github/workflows/ci.yml, job backend/Backend Tests)
- Разнести один Maven-прогон на два параллельных джоба с общим кэшем Maven:
  1. `Backend unit (fast)`: `mvn -B -P fast test` (тег integration исключён) - ожидаемо ~2 мин;
  2. `Backend integration`: `mvn -B test -Dgroups=integration` (или `-P integration-only`, если профиль есть) - остаток.
- Или, если проще и безопаснее: `-DforkCount=2` и/или `-T 1C` в текущем джобе (замерить оба варианта по логу).
- Surefire-отчёты обоих джоб грузить артефактами, чтобы падение было видно по классам.
- Ничего не удалять: остальные шаги (setup-java, .env, Docker) продублировать в новом джобе.
- Число прогнать на ветке и записать: общий wall-time прогона до/после.

## Файлы среза
файлы: .github/workflows/ci.yml tasks/ci-backend-parallel.md

## Проверки
- yaml валиден (python -c "import yaml; yaml.safe_load(open(...))"); actionlint, если есть.
- В прогоне CI: оба backend-джоба зелёные, суммарный wall-time прогона меньше (числа из run).
- Полный набор тестов не потерян: 821 тест (+1 skipped) распределён по джобам (сверка по surefire-отчётам).
