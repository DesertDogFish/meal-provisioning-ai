# Задача: role-soul.mjs к v4.1

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4810
Полный список: tasks/revise-v41.md (Аудит 2, role-soul.mjs).

## Пункты
- Свитч читать из automation.agentCannotChangeSettings с дефолтом TRUE (сейчас legacy-ключ с false).
- Акторы user|lead|agent|system вместо 'owner' (владелец = user).
- Подключить soul_versions/restore через store.settings.souls (репозиторий из k4721): снапшот при setSoul, история, restore по версии.

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/role-soul.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
