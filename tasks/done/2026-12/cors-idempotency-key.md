# Задача: CORS - разрешить Idempotency-Key в preflight

Status: DONE
Created: 2026-12-14
Источник: k2894 (coder-1n, живой прогон Android CDP 14/18 PASS), 14.12.2026.

## Проблема
Реплей очереди синка шлёт заголовок `Idempotency-Key` (src/sync/replayChecklist.ts:224), а CORS-конфиг бэкенда разрешает только `Authorization, Content-Type` (backend/src/main/java/com/provision/config/SecurityConfig.java:151). Браузер отклоняет PUT на preflight: `HeaderDisallowedByPreflightResponse: idempotency-key`. OPTIONS отвечает 200, GET проходит, PUT блокируется - поэтому k2894 не может дойти до «сервер == UI».

## Что сделать
- добавить `Idempotency-Key` в allowedHeaders CORS (и в exposedHeaders, если фронт читает ответ);
- тест: preflight OPTIONS с `Access-Control-Request-Headers: idempotency-key` отвечает 200 и содержит заголовок в `Access-Control-Allow-Headers` (MockMvc/CorsConfigurationSource);
- проверить остальные заголовки очереди: grep по src/sync и src/api на headers.

## Приёмка
- красный тест до фикса, зелёный после;
- mvn-тесты CORS/контроллера зелёные;
- k2894 после этого добивается до 18/18.

## Файлы среза
файлы: backend/src/main/java/com/provision/config/SecurityConfig.java backend/src/test tasks/cors-idempotency-key.md
