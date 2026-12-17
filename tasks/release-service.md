# Задача: release-сервис

Status: READY (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4798
Источник: tasks/orchestrator-plugin-epic.md §12 и Приложение D, §7 (store API).

## Что сделать
1. `scripts/lib/store/releases.mjs`: create, get, list, addCards, block/unblock, setStatus, checks (add run), scopeLocked(releaseId), active() (один активный релиз).
2. `scripts/lib/tools/releases.mjs`: инструменты release_create, release_scope, release_checks, release_push (confirm), release_block, release_show - поверх репозитория и GitProvider (git-provider передаётся адаптером, без прямого git).
3. Права: агент не может release_*; оркестратор - по настройке release.pushBy; владелец - всегда.
4. Тесты: полный уголок scope lock → checks → push → PR → merge на фейковом провайдере; второй активный релиз блокируется для релиза; confirm обязателен.

## Файлы среза
файлы: scripts/lib/store/releases.mjs scripts/lib/tools/releases.mjs scripts/lib/tools/releases.test.mjs tasks/release-service.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/tools/releases.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
