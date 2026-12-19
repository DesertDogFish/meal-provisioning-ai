# Задача: ретраи и сбои провайдера

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4657
Владелец 17.12: «агент попадает на 429 по лимиту, может работать дальше; савант выдаёт невалидный ключ API, хотя это сбой на секунду - это не должно ломать флоу, аккуратно подпинывать агентов».

## Что сделать
1. Классификация сбоя по ответу провайдера: `rate_limit` (429), `auth` (401/403), `server` (5xx/timeout), `unknown`. Функция `classifyProviderError(err)` с тестами.
2. Политика повтора: 3 попытки с backoff 10/30/60 с для `rate_limit` И `auth` (владелец 17.12: auth такая же частая, как 429 - одного повтора мало). **Смена модели - только если включена настройка `failoverModels`** (по умолчанию `false`: владелец не хочет, чтобы выбранная им модель менялась; не работает кодер / кончилась подписка или деньги - значит встал). По умолчанию после исчерпания повторов - остановка с явным сообщением владельцу (событие `provider_error`), карточка не теряется, но и модель не подменяется.
3. «Пинок» агенту: сообщение «продолжи с места, состояние на диске» вместо перезапуска с нуля; worktree и коммиты не трогаются.
4. Замер при сбое не закрывается; guard не красится (событие в журнале, а не красная проблема).
5. Если агент умер - пересоздание новым именем с переиспользованием worktree (правило TTL k4603).
6. Метрика: число сбоев по типам/моделям, среднее время восстановления - в журнал событий и дашборд.

## Файлы среза
файлы: scripts/lib/provider-errors.mjs scripts/lib/provider-errors.test.mjs scripts/agent-timer.mjs scripts/spawn-slice.mjs tasks/provider-retries.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/provider-errors.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

## Заметки (17.12.2026, coder-2j)

Реализовано в срезе (ветка coder-2, worktree D:/Study/Code/wt-coder-2):
- `scripts/lib/provider-errors.mjs` - чистые правила: `classifyProviderError` (429 → rate_limit, 401/403 → auth, 5xx/408/timeout → server, иначе unknown), `retryPlan` (3 повтора с backoff 10/30/60 для rate_limit/auth/server; unknown не повторяется), `failoverModelsEnabled` (строго `true` из `scripts/process-config.json → providers.failoverModels`, по умолчанию false), `pickFailoverModel`, `kickMessage`, записи журнала (`provider-error`, `provider-recovered`) и `summarizeProviderEvents`.
- `scripts/agent-timer.mjs` - команды `provider-error` и `provider-recovered`: пишут событие `provider_error`/`provider_recovered` в `tasks/metrics-raw.jsonl`, НЕ пишут finish (замер не закрывается), exit 0 (guard не краснеет); `report` показывает сбои по типам/моделям и среднее время восстановления.
- `scripts/spawn-slice.mjs` - при TTL-пересоздании (оно уже было по k4603): закрывает всплеск сбоя записью `provider-recovered`, вкладывает пинок «продолжи с места» в задание новой жизни, worktree переиспользует (release → acquire → sync), модель подменяет только при `failoverModels=true`.
- `scripts/lib/provider-errors.test.mjs` - 19 тестов: классификатор, политика, настройка, пинок, журнал/сводка, CLI «не закрывает замер», пересоздание spawn-slice с failover и без.

Решения:
- «3 повтора» = первая попытка + 3 повтора с задержками 10/30/60 с (`attempt` в `retryPlan` - номер уже упавшей попытки).
- 5xx/timeout повторяется тем же backoff (тоже временный сбой провайдера); unknown - без повторов и без подмены модели.
- Модель не подменяется по умолчанию никогда: после исчерпания повторов - остановка с явным сообщением, карточка не теряется.
- Включение подмены - только добавлением `"providers": { "failoverModels": true }` в `scripts/process-config.json` (файл не входит в срез; код читает ключ, если он есть).

Проверки:
- `npx vitest run --config vitest.scripts.config.ts scripts/lib/provider-errors.test.mjs` - 19/19 passed.
- `agent-timer.test.mjs + metrics-timer.test.mjs + spawn-slice.test.mjs` - 53/53 passed.
- `node scripts/guard.mjs --strict` - exit 0, 40 проверок, проблем нет.
- `npx eslint` по 4 изменённым файлам - чисто (exit 0).
- `node scripts/typecheck-scope.mjs` - «свой срез пуст»: изменённых .ts/.tsx нет.
- `npm run test` / `npm run typecheck:all` - не применимо: правок в src/ нет.
- Гейты паритета - не применимо: UI не менялся.

Не сделано в этом срезе (нужно отдельным срезом): секция сбоев провайдера на веб-дашборде (`scripts/dashboard*` не входит в файлы среза) - метрика сейчас в журнале и в `agent-timer report`.
