# Задача: тесты новых модулей

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4967
Модули: auth (k4928), backup (k4925), realtime (k4875), estimate (k4883), verify-all (k4947), git-provider (k4732), releases (k4798).

## Что сделать
Добавить недостающие негативные кейсы и границы (не дублировать существующие):
1. auth: токен длиной не кратен, заголовок с лишними пробелами, dataAuth с loopback требует токен, тайминг сравнения не зависит от длины.
2. backup: prune при пустой БД и при БД больше maxBytes, restore битой копии (отказ до подмены), окно 7 удаляет самый старый.
3. realtime: подписчик бросает в onEvent - остальные живы, буфер переполнен - остаются последние N, since больше максимума id.
4. estimate: n < 5 - деградация, все замеры с разгоном - глобальный уровень, пустая БД.
5. verify-all: команда, которая не найдена (exit 2), таймаут одной проверки - остальные идут с --keep-going.
6. git-provider: pending при null conclusion, red при failure и cancelled.
7. releases: pushBy оркестратор при 'owner' - отказ.
Таблица в отчёте: «кейс → тест есть/добавлен».

## Файлы среза
файлы: scripts/lib/auth.test.mjs scripts/lib/backup.test.mjs scripts/lib/realtime.test.mjs scripts/lib/estimate/from-queries.test.mjs scripts/verify-all.test.mjs scripts/lib/git-provider/provider.test.mjs scripts/lib/tools/releases.test.mjs tasks/tests-new-modules.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts по этим файлам (Git-bash в PATH)
- node scripts/guard.mjs --strict
