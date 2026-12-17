# Задача: owner-approve как настройка

Status: READY (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4537
Источник: PROCESS-NOTES P-7 + требование владельца 17.12: «мой апрувал должен стать настройкой».

## Проблема
Сейчас разрешение владельца передаётся цитатой в каждой команде (`--owner-ok "…"`) или ручной записью в эфемерный `tmp/owner-approvals.json`. Потребители читают его по-своему: `iteration-close.mjs:143-157`, `spawn-guard.mjs:313-319`; guard только подсказывает текст. Итог: один и тот же апрув копируется вручную, файл в tmp теряется, источники расходятся.

## Что сделать
1. Единый владелец чтения: `scripts/lib/owner-approval.mjs` - `findOwnerApproval({ card, file, approvals, now })` с приоритетом источников: `--owner-ok` > карточка в `tmp/owner-approvals.json` > глобальная настройка в `scripts/process-config.json` (например `ownerApprovals: { enabled, by, since, quote, maxAgeHours }`).
2. CLI для владельца: `scripts/owner-approve.mjs add|list|remove` - `add --card k… --quote "…" [--hours N]` пишет запись с датой; `list` показывает активные и истёкшие; `remove` снимает.
3. Перевести iteration-close и spawn-guard на lib (поведение то же, один источник).
4. Подсказки guard/iteration-close печатают, откуда взято разрешение и сколько ему жить.
5. Не ослаблять: без цитаты разрешения нет; протухшее/чужая карточка не принимаются; глобальная настройка не даёт `lease-force` без карточки.

## Файлы среза
файлы: scripts/lib/owner-approval.mjs scripts/owner-approve.mjs scripts/iteration-close.mjs scripts/spawn-guard.mjs scripts/process-config.json scripts/owner-approve.test.mjs tasks/owner-approval-setting.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/owner-approve.test.mjs scripts/iteration-close.test.mjs
- node scripts/owner-approve.mjs add --card k1 --quote "тест" ; node scripts/owner-approve.mjs list
- node scripts/guard.mjs --strict
- Ручная проба: iteration-close --no-hypothesis без --owner-ok, но с записью в tmp/owner-approvals.json и с глобальной настройкой - проходит; без обеих - отказ.
