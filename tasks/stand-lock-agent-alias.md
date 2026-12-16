# Задача: stand-lock acquire не понимает --agent (и молчит о причине)

Status: IN_PROGRESS (генерируется, не править руками)
Created: 2026-12-16
Источник: агент 16.12: «stand-lock acquire требует --owner, а не --agent (первый вызов молча ничего не взял)».

## Диагноз (воспроизведено)
- scripts/stand-lock.mjs:64: `owner = arg('owner', process.env.AGENT_NAME || '')` - флаг `--agent` не читается.
- `node scripts/stand-lock.mjs acquire --agent probe` → stderr «нужно --owner <агент>», exit 2; tmp/stand.lock не создаётся (стенд свободен). То есть замок НЕ взят молча - агент не увидел stderr/код возврата.
- Причина путаницы: агенты думают именами агентов (`--agent`), а скрипт ждёт `--owner`; сообщение не подсказывает алиас.

## Что сделать
- Принять `--agent` как алиас `--owner` (owner = --owner ?? --agent ?? AGENT_NAME).
- Сообщение об ошибке: «нужно --owner <агент> (или --agent) - node scripts/stand-lock.mjs acquire --owner coder-1», exit 2.
- Тест: acquire --agent x берёт замок с owner=x; без обоих - exit 2 и текст с подсказкой; release --agent x снимает свой.
- Поведение с --owner не меняется.

## Файлы среза
файлы: scripts/stand-lock.mjs scripts/stand-lock.test.mjs tasks/stand-lock-agent-alias.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/stand-lock.test.mjs
- node scripts/stand-lock.mjs acquire --agent probe && node scripts/stand-lock.mjs release --agent probe (в конце status = свободен)
- node scripts/guard.mjs --strict; npx eslint scripts/stand-lock.mjs
