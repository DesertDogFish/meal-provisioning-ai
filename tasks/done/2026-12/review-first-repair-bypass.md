# Задача: review-first не входит в repairOnly-обход

Status: READY (генерируется, не править руками)
Created: 2026-12-15
Источник: ревью плана k3576 (пограничный остаток), владелец 15.12.2026: «Разрешается одновременный спавн карточек в кодеров и ревьюеров, если они все направлены на починку CI или гейтов процессов».

## Проблема
k3576 добавила repairOnly-обход для флейк-гейта, процессного-WIP и WIP пула, но review-first остался вне обхода:
  scripts/spawn-guard.mjs:130-132  if (reviewFirst && reviewCards.length > reviewWipLimit && !targetInReview && !/^review/i.test(agent))
  scripts/guard.mjs:307-310 - то же правило.
Следствие: в работе только CI/гейт-карточки, Review переполнен, а старт кодера-починки блокируется review-first - то есть разрешение владельца не действует в этой точке.

## Что сделать
- Не применять review-first при repairOnly (как уже сделано для WIP и флейков), с сообщением в выводе, почему старт разрешён.
- Если Review переполнен и карточка НЕ CI/гейт - правило остаётся.
- Тесты: ci-red стартует при Review > лимита; продуктовая - нет; смешанный случай.
- Строка в skills/orchestrator.md (правило пула) при необходимости.

## Приёмка
- При repairOnly и Review > reviewWipLimit старт кодера разрешён и это видно в выводе.
- Продуктовый старт по-прежнему блокируется.

## Файлы среза
файлы: scripts/lib/review-first.mjs scripts/guard.mjs scripts/spawn-guard.mjs scripts/spawn-guard.test.mjs scripts/review-first.test.mjs skills/orchestrator.md tasks/review-first-repair-bypass.md
Оценка: C3 · 30 мин

## Результаты

- Сделано: repairOnly снимает и review-first.
- scripts/lib/review-first.mjs:41-49 - reviewFirstIssue({ …, repairOnly }) возвращает замечание с bypassed: true; scripts/guard.mjs:416-418 передаёт repair.repairOnly и пишет ok-строку «лимит N не применяется (k3576/k3952)».
- scripts/spawn-guard.mjs:205-214 - при repairBypass старт разрешён с логом «review-first не применяется»; inline-копия правила оставлена намеренно (в lib правило требует работу в WIP, здесь блокирует и при пустом c2 - k2277).
- skills/orchestrator.md:56 - review-first добавлен в список снимаемых при починке CI/гейтов лимитов.
- Тесты (17.12.2026): review-first.test.mjs + spawn-guard.test.mjs - 57 passed / 0 failed (Git-bash в PATH); полный test:scripts - 1189 passed | 2 skipped (101 файл); npm run test 315/2485; typecheck:all 0; eslint 0; guard --strict 0 проблем; polygon --reset - эталон ДА.