# Задача: docs/practices.md разрешён в срезе по умолчанию

Status: READY (генерируется, не править руками)
Created: 2026-12-16
Решение владельца (16.12.2026): включать docs/practices.md в список файлов среза по умолчанию.

## Проблема
В docs/practices.md §«Кандидаты» кодер дописывает одну строку-кандидата в конце работы (docs/practices.md:7-14). Но файла часто нет в строке «файлы:» карточки, и slice.mjs / check-staged-scope не дают его закоммитить: кандидаты не появляются, секция «Кандидаты» пуста (k3701, k3474, k4355 - "вне списка среза").

## Что сделать
- docs/practices.md считать разрешённым файлом по умолчанию для любого среза (как процессный файл), не требуя его в строке «файлы:»: правка в scripts/check-staged-scope.mjs (allowlist процессных путей) и, если нужно, в scripts/slice.mjs.
- В брифе (brief.mjs или inject-шаблон) явно: «кандидат одной строкой в docs/practices.md разрешён всегда».
- Тест: staged docs/practices.md при карточке без него в списке - коммит проходит; чужой продуктовый файл - по-прежнему блокируется.
- Не ослаблять: allowlist только docs/practices.md (и, если уже есть, другие процессные журналы).

## Файлы среза
файлы: scripts/lib/staged-scope.mjs scripts/check-staged-scope.mjs scripts/check-staged-scope.test.mjs scripts/slice.mjs scripts/inject-template.md tasks/practices-always-allowed.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/check-staged-scope.test.mjs
- node scripts/guard.mjs --strict; npx eslint по изменённым
- Ручная проба: staged docs/practices.md + чужой src-файл -> отказ; staged docs/practices.md один -> ok
