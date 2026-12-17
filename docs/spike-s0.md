# S0 DSH-спайк: интеграция с DSH API (k4719)

Дата замера: 17.12.2026 · профиль: `~/.dsh/profiles/desktop` (C:\Users\Oleg\.dsh\profiles\desktop) · DSH `0.2.2-rc.5`
Источник требований: `tasks/orchestrator-plugin-epic.md` §18 (строка S0) и Приложение L, чек-лист §L.9.
Снято чтением фактического профиля (cordis.patch.yml, package.json, живой `plugin_manager list_plugins`) и исходников установленного DSH в `D:\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\<пакет>\src\`.

## 1. Фактический профиль (не из памяти)

- DSH `0.2.2-rc.5` (`@deepseek-ai/dsh/package.json`).
- `package.json` профиля: 25 зависимостей плагинов + 19 бандлов в `dsh.profile.bundles` (`package.json:5-29, 34-52`).
- `cordis.patch.yml`: 593 строки; в нём пресет `orchestrator` (`cordis.patch.yml:430-438`), persona/instructions/time-context/tools/skill/goal/planning/compaction/delegation.
- Живая композиция: 232 записи плагинов (`plugin_manager list_plugins`, total 232). Из релевантного активно:
  `include:timer` (`@deepseek-ai/cordis-plugin-timer`), `include:hmr`, `include:subagent`, `include:agent-team`,
  `include:subagent-spawn-in-process`, `include:tools`, `include:plugin-manager`, `include:token-meter`,
  `include:session-query-sqlite`, `include:webserver`, `include:connection`, `include:workspace`, `include:ui-plugin-manager`.
- Пресет `orchestrator` даёт: делегирование spawn+fork (`cordis.patch.yml:539-566`), PTC-исполнитель с лимитами
  `maxSubCallsPerMinute: 1024`, `maxParallelSubCalls: 10` (`:578-583`), plugin-manager tool под `profileContext` (`:588-590`).
- Донорские образцы в профиле: `@local/dsh-lan-access` (link), `@alpacachen/dsh-kanban` 1.13.1 (`package.json:11, 5`).

## 2. Таблица L.9: возможность → вердикт → факт API / фолбэк

| # | Возможность (L.9) | Вердикт | Факт API / фолбэк | Доказательство (файл:строка / API) |
|---|---|---|---|---|
| 1 | tools.register + exec.актор/workspace | **ДА** | `ctx.tools.register(defineTool({...}), { when? })`; регистрация живёт на фибре и снимается при выгрузке. Актор: `exec.agent`. Workspace: `agent.session.header.cwd` + сервис `ctx.workingDirectory`; реестр `ctx.workspaceRegistry` | `dsh-tools/src/index.ts:128` (register), `:148-152` (effect); `dsh-tools/src/contracts.ts:186-188` (`agent?: Agent`); `dsh-agent/src/runtime-types.ts:190-197` (`session: Session`); `dsh-working-directory/src/index.ts:76-93, 105-106`; `dsh-workspace/src/index.ts:186, 210-212, 524` |
| 2 | Таймер сервиса, reload без дублей | **ДА** | `ctx.timeout(cb, ms)`, `ctx.interval(cb, ms)`, `ctx.throttle`, `ctx.debounce`; реализованы через `ctx.effect`, поэтому очищаются при dispose фибры (reload = dispose+apply). `ctx.setTimeout/setInterval` — устаревшие алиасы. Плагин `cordis-plugin-timer` в профиле активен | `cordis-plugin-timer/src/index.ts:4, 13-16, 35-41, 63-66`; README пакета (таблица API); профиль: `include:timer` active |
| 3 | Спавн сабагента из сервиса плагина | **ДА** | Публичный `ctx.subagents.startActivation(spec)`; провайдер `spawn` зарегистрирован. Обязателен `parent: Agent` — из сервиса берётся `ctx.agents.currentInitiator()` / `list()` / `get(id)`. Фолбэк не нужен; если родитель недоступен — `spawn_request` через оркестратора (§13.3) | `dsh-subagent/src/index.ts:194-199, 252-267`; `dsh-subagent/src/types.ts:144-161` (`parent`, `signal`, `delivery`); `dsh-subagent-spawn-in-process/src/index.ts:20, 57-59`; `dsh-agent/src/index.ts:314, 580, 588` |
| 4 | Session-события сабагентов для stage-таймингов | **ДА** (журнал + проекция) | События пишутся в журнал сессии: `turn/start`, `step/start`, `tool/result`, `step/end`, `turn/end`, `assistant/message`, `assistant/attempt`. Чтение постфактум: `ctx.sessionQuery.readSession(id)`, `listEvents(id)`; готовая проекция `subagentTiming` (settledMs/active) считает тайминги из этих событий. Live-подписка `session/event` есть, но scope-filtered — видимость событий дочерней сессии из родительского контекста не проверена (см. §4) | `dsh-agent-loop/src/agent.ts:342, 367, 383, 394, 428, 511, 529`; `dsh-session/src/index.ts:70-79`; `dsh-session-query/src/index.ts:196, 281`; `dsh-subagent/src/projection.ts:16-24, 61-68` |
| 5 | Client-роуты connection.fetch + realtime | **ДА** | Хост: `ctx.connection.fetch.register(route)` и `connection.rpc.handle(channel, handler)`. Клиент: `ctx.connection` (`rpc`, `openWebSocket(path)`). Realtime — push через Gateway WebSocket `/api/remote.mux` и Remote-стримы `@Remote({ mode: 'stream' })`; поллинг fetch-роута остаётся фолбэком | `dsh-client-connection/src/rpc-host.ts:104-120, 219-220`; `dsh-client-connection/src/client/index.ts:149-169`; `dsh-api-gateway/README.md:41, 49`; профиль: `include:connection`, `include:webserver` active |
| 6 | plugin_manager install/uninstall скелета | **ДА** (API), round-trip не прогонялся | Инструмент `plugin_manager`: действия `install_bundle`, `remove_bundle`, `set_bundle`, `set_plugin`, `list_*`, version-exemption. В этом пресете инструмент смонтирован под `profileContext` и доступен в сессии. Round-trip установки/снятия в профиль владельца не запускался намеренно (см. §4) | `dsh-plugin-manager/src/tools.ts:81, 88-91, 148-157`; `cordis.patch.yml:588-590`; профиль: `include:plugin-manager` active |
| 7 | Хуки на вызовы инструментов (before/after) | **ДА** | События конвейера: `tools/pre-execute` (waterfall allow/deny/ask), `tools/execute` (around-dispatch), `tools/post-execute` (waterfall inspect/replace), `tools/result` (emit). Плагин подписывается `ctx.on(...)`; монотонный guard — `ctx.tools.guard(guard)`. Фильтр по своим tools — `exec.name` | `dsh-tools/src/events.ts:18, 29, 41, 49`; `dsh-tools/README.md` (Enforce policy on calls); `dsh-session/src/known-event-types.ts:42` (`hook/invoked`) |
| 8 | Usage контекста сабагента (tokens для TTL) | **ДА** | Провайдерский `usage` лежит в durable-событии `assistant/message` (`event.data.usage`); сервис `ctx.tokenMeter` регистрирует usage/context-pressure проекции и даёт `measure(session, requestHeader?)`. Сам `SubagentResult` usage не несёт — читать сессию ребёнка через проекцию / `sessionQuery` | `dsh-token-meter/src/usage-projection.ts:81-83`; `dsh-token-meter/src/index.ts:80-83, 99, 105-107, 151`; `dsh-subagent/src/types.ts:247-265` |

Итог: 8 из 8 пунктов L.9 имеют вердикт ДА по факту API. Эмпирические тесты скелета (п. 2 reload, п. 3 спавн из apply, п. 6 install/uninstall) не прогонялись — для них нужен черновой пакет в профиле, а профиль владельца не трогается (см. §4).

## 3. Что это значит для спеки

- §16.1 / инструменты: `ctx.tools.register` + `exec.agent` подтверждены; актор оркестратора выводится из exec-контекста (`agent.session`).
- §13.3 / спавн: программный API есть, решение «всегда сервис» не противоречит DSH; нужен живой `parent` Agent.
- §10.4 / stage-тайминги: `stages_source='hooks'` достижим через события журнала и проекцию `subagentTiming`; live-подписка на дочерние сессии остаётся TBD с фолбэком на чтение журнала.
- §17 / панель: push через Gateway-стримы возможен; простой путь для v1 — fetch-роут + поллинг.

## 4. Остаточные TBD и почему они не блокируют

1. **Live-`session/event` из дочерней сессии.** `session/event` — emit со scope-filtered dispatch (`dsh-session/src/index.ts:70-79`); видимость событий сабагента в родительском контексте не проверена. Фолбэк: проекция `subagentTiming` + `ctx.sessionQuery` (ДА, п. 4 таблицы).
2. **Reload таймера без дублей (п. 2).** Структурно гарантировано владением `ctx.effect`, но не измерено. Проверка: смонтировать скелет, дважды reload, за окно `2×interval` число tick = 2.
3. **Install/uninstall round-trip (п. 6).** В профиль владельца ничего не ставилось. Проверка в temp-профиле: `dsh plugin --profile <tmp> add <путь-скелета>` → `dsh plugin --profile <tmp> remove <имя>` → `package.json`/lock/cordis.patch.yml побайтно как до.

## 5. Теория для проверки

- наблюдал: в установленном DSH 0.2.2-rc.5 весь набор L.9 закрывается существующими публичными API (8/8 ДА), ни один пункт не потребовал фолбэка.
- объясняет: DSH уже несёт сервисы tools/subagents/timer/connection/tokenMeter и проекции сессий; оркестраторскому плагину нужен не новый API, а композиция существующих сервисов в пресете.
- как проверить: собрать скелет пакета и прогнать три эмпирических теста из §4 · мерить: число tick после reload (ожидание 2), факт `startActivation` из apply (1 активация), побайтное сравнение файлов профиля до/после install+remove (0 отличий).
- если подтвердится: §16.1/§13.3/§10.4 остаются без изменений, S0 закрывается без правок ядра.

## 6. Правила и честные пометки

- Правила среза: 12 · соблюдены: К1-К6, code-1…code-6 · отклонены: нет.
- Не проверял: эмпирические п. 2, 3, 6 (см. §4) — профиль не мутировался.
- Не применимо: установка скелета в профиль владельца (запрещено заданием без нужды).

## 7. Что улучшить

- Что мешало: исходники DSH лежат в ASAR, а `glob`/`grep` (ripgrep) не умеют ходить внутрь ASAR — поиск приходилось делать чтением файлов через read-tool.
- Что ускорило бы: один раз спроектированный скелет-пакет ещё в S0, чтобы три эмпирических теста шли одной установкой.
- Кандидат в практики: `- [process] при исследовании API установленного DSH читать src из app.asar через read-tool (rg/glob ASAR не видят), а список пакетов снимать Electron-рантаймом (ELECTRON_RUN_AS_NODE) — k4719, 8/8 пунктов L.9`.
