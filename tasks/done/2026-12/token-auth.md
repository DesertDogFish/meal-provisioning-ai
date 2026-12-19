# Задача: token-auth data-интерфейса

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4928
Источник: tasks/orchestrator-plugin-epic.md §6.8.

## Что сделать
1. `scripts/lib/auth.mjs`:
   - `ensureToken(store)`: если `access.tokenHash` не задан - сгенерировать токен (32 байта base64url), сохранить sha256-хэш в settings, вернуть токен ОДИН раз (для показа владельцу в UI), дальше возвращать null.
   - `checkRequest({ headers, remoteAddress, store })` → { ok, reason }:
     * loopback (127.0.0.1, ::1) - разрешено без токена [РЕШЕНО];
     * иначе заголовок `X-Orchestrator-Token` обязателен, сравнение sha256 в постоянном времени;
     * нет токена/неверный - отказ 401 с reason.
2. Обернуть data-роуты плагина (HTTP/MCP-абстракция): каждый запрос проходит checkRequest; локальные инструменты (tool-вызов) не проходят (они уже в доверенном контексте).
3. UI: показать/перевыпустить токен в настройках «Доступ» (поле password + кнопка).
4. Тесты: loopback без токена - ok; чужой адрес без токена - отказ; с верным токеном - ok; неверный - отказ; перевыпуск меняет хэш; токен не попадает в экспорт/логи.

## Файлы среза
файлы: scripts/lib/auth.mjs scripts/lib/auth.test.mjs scripts/lib/store/settings.mjs tasks/token-auth.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/auth.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
