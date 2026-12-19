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
| 4 | Session-события сабагентов для stage-таймингов | **ДА** (журнал + проекция) | События пишутся в журнал сессии: `turn/start`, `step/start`, `tool/result`, `step/end`, `turn/end`, `assistant/message`, `assistant/attempt`. Чтение постфактум: `ctx.sessionQuery.readSession(id)`, `listEvents(id)`; готовая проекция `subagentTiming` (settledMs/active) считает тайминги из этих событий. Live-подписка `session/event` есть; S0-2: сервис плагина в scope поколения пресета видит и дочерние сессии, из scope самого агента — нет (см. S0-2) | `dsh-agent-loop/src/agent.ts:342, 367, 383, 394, 428, 511, 529`; `dsh-session/src/index.ts:70-79`; `dsh-session-query/src/index.ts:196, 281`; `dsh-subagent/src/projection.ts:16-24, 61-68` |
| 5 | Client-роуты connection.fetch + realtime | **ДА** | Хост: `ctx.connection.fetch.register(route)` и `connection.rpc.handle(channel, handler)`. Клиент: `ctx.connection` (`rpc`, `openWebSocket(path)`). Realtime — push через Gateway WebSocket `/api/remote.mux` и Remote-стримы `@Remote({ mode: 'stream' })`; поллинг fetch-роута остаётся фолбэком | `dsh-client-connection/src/rpc-host.ts:104-120, 219-220`; `dsh-client-connection/src/client/index.ts:149-169`; `dsh-api-gateway/README.md:41, 49`; профиль: `include:connection`, `include:webserver` active |
| 6 | plugin_manager install/uninstall скелета | **ДА** (API), round-trip не прогонялся | Инструмент `plugin_manager`: действия `install_bundle`, `remove_bundle`, `set_bundle`, `set_plugin`, `list_*`, version-exemption. В этом пресете инструмент смонтирован под `profileContext` и доступен в сессии. Round-trip установки/снятия в профиль владельца не запускался намеренно (см. §4) | `dsh-plugin-manager/src/tools.ts:81, 88-91, 148-157`; `cordis.patch.yml:588-590`; профиль: `include:plugin-manager` active |
| 7 | Хуки на вызовы инструментов (before/after) | **ДА** | События конвейера: `tools/pre-execute` (waterfall allow/deny/ask), `tools/execute` (around-dispatch), `tools/post-execute` (waterfall inspect/replace), `tools/result` (emit). Плагин подписывается `ctx.on(...)`; монотонный guard — `ctx.tools.guard(guard)`. Фильтр по своим tools — `exec.name` | `dsh-tools/src/events.ts:18, 29, 41, 49`; `dsh-tools/README.md` (Enforce policy on calls); `dsh-session/src/known-event-types.ts:42` (`hook/invoked`) |
| 8 | Usage контекста сабагента (tokens для TTL) | **ДА** | Провайдерский `usage` лежит в durable-событии `assistant/message` (`event.data.usage`); сервис `ctx.tokenMeter` регистрирует usage/context-pressure проекции и даёт `measure(session, requestHeader?)`. Сам `SubagentResult` usage не несёт — читать сессию ребёнка через проекцию / `sessionQuery` | `dsh-token-meter/src/usage-projection.ts:81-83`; `dsh-token-meter/src/index.ts:80-83, 99, 105-107, 151`; `dsh-subagent/src/types.ts:247-265` |
| 9 | Каталог моделей профиля (providers/models/input[]) | **ДА** | `ctx.llm.listProviders()`, `await ctx.llm.listModels(provider)` → `LlmModelInfo.inputModalities`, `ctx.llm.listConfigurableProviders()`, `ctx.llm.resolveModelInfo(provider, model, signal)`, `ctx.llm.discoverModels()`/`registerModelDiscovery()`; события `llm/models-updated`, `llm/adapters-updated`. Хранится в профиле: `llm-pi-ai.providers.*.models[]` + `subagent-model-selection-settings.allowedModels` (`cordis.patch.yml`); allowedModels читается `ctx.settings.describe()` или из события `subagent/model-selection-policy` сессии | `dsh-llm/src/index.ts:497-500, 569-572, 584-604, 616, 733, 775-781`; `dsh-llm/src/types.ts:18-30, 369-385`; `dsh-llm-pi-ai/src/adapter.ts:346-363`; `dsh-llm-pi-ai/src/config.ts:93, 365`; профиль: `cordis.patch.yml:4-11, 37-307` (5 маршрутов, 44 модели) |

Итог: 9 из 9 пунктов L.9 имеют вердикт ДА по факту API. Эмпирические тесты скелета (п. 2 reload, п. 3 спавн из apply, п. 6 install/uninstall) не прогонялись — для них нужен черновой пакет в профиле, а профиль владельца не трогается (см. §4).

## 3. Что это значит для спеки

- §16.1 / инструменты: `ctx.tools.register` + `exec.agent` подтверждены; актор оркестратора выводится из exec-контекста (`agent.session`).
- §13.3 / спавн: программный API есть, решение «всегда сервис» не противоречит DSH; нужен живой `parent` Agent.
- §10.4 / stage-тайминги: `stages_source='hooks'` достижим через события журнала и проекцию `subagentTiming`; live-подписка на дочерние сессии подтверждена в S0-2 (фолбэк на чтение журнала остаётся).
- §17 / панель: push через Gateway-стримы возможен; простой путь для v1 — fetch-роут + поллинг.
- §13.7 / пул: каталог моделей читается из `ctx.llm` (`listProviders`/`listModels`/`listConfigurableProviders`), `supportsImages` — из `inputModalities` (с оговоркой про default `['text']`), `allowedModels` — из `ctx.settings.describe()` или события сессии; плагин файл профиля сам не правит (см. S0-2).

## 4. Остаточные TBD и почему они не блокируют

1. **Live-`session/event` из дочерней сессии.** **Снят в S0-2:** сервис плагина в scope поколения пресета получает события и родительской, и дочерней сессии синхронно; из scope самого агента детей не видно. Фолбэк: проекция `subagentTiming` + `ctx.sessionQuery` (см. S0-2).
2. **Reload таймера без дублей (п. 2).** Структурно гарантировано владением `ctx.effect`, но не измерено. Проверка: смонтировать скелет, дважды reload, за окно `2×interval` число tick = 2.
3. **Install/uninstall round-trip (п. 6).** В профиль владельца ничего не ставилось. Проверка в temp-профиле: `dsh plugin --profile <tmp> add <путь-скелета>` → `dsh plugin --profile <tmp> remove <имя>` → `package.json`/lock/cordis.patch.yml побайтно как до.

## 5. Теория для проверки

- наблюдал: в установленном DSH 0.2.2-rc.5 весь набор L.9 закрывается существующими публичными API (9/9 ДА), ни один пункт не потребовал фолбэка.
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

## S0-2 (довесок, k4771): каталог моделей профиля и живой session/event

Дата: 17.12.2026 · DSH `0.2.2-rc.5` · источник: `tasks/orchestrator-plugin-epic.md` L.9 п. 9 и §13.7. Профиль не мутировался: только чтение `cordis.patch.yml` и исходников DSH из `app.asar`.

### Модельный каталог профиля (L.9 п. 9) — ДА

**Где хранится.** Профиль `~/.dsh/profiles/desktop/cordis.patch.yml`:
- `llm-pi-ai.providers.<route>.models[]` — `id, name, contextWindow, maxTokens, input[]` (`cordis.patch.yml:37-307`; в живом профиле 5 маршрутов и 44 модели: openrouter 1, opencode-go 29, sub 7, zai-free 1, gemini-free 6);
- `subagent-model-selection-settings.allowedModels` — `{provider, model}` (`cordis.patch.yml:4-11`: `sub/subq-savant-1.4`, `opencode-go/deepseek-v4.1-flash`).

Формы настроек DSH пишут в этот же profile patch (`dsh-settings/src/index.ts:292` → `dsh-config-editor/src/index.ts:34` `profileContext.patchPath`), отдельного yaml с моделями нет. Установленный pi-ai каталог (`dsh-llm-pi-ai/src/catalog.ts:217-221`) даёт дефолты для моделей, которых нет в записи профиля.

**Как читать плагину (без парсинга yaml).** Сервис `ctx.llm`:
- `listProviders(): LlmProviderInfo[]` — `dsh-llm/src/index.ts:497-500`;
- `await listModels(provider): LlmModelInfo[]` — `:733`; у pi-ai `inputModalities` = `model.input` (`dsh-llm-pi-ai/src/adapter.ts:346-363`);
- `listConfigurableProviders(): LlmConfigurableProvider[]` — каталог для мастера, включая ещё не активированные маршруты (`:569-572`; поля `settingsNs/settingsPath` — `dsh-llm/src/types.ts:252-285`);
- `resolveModelInfo(provider, model, signal)` — точный маршрут (`:775-781`);
- `discoverModels(settingsNs, request, signal)` + `registerModelDiscovery(settingsNs, fn)` — опрос endpoint для черновика мастера (`:584-604`, `:616`; pi-ai регистрирует в `dsh-llm-pi-ai/src/index.ts:305`);
- события `llm/models-updated(provider)`, `llm/adapters-updated()` — `dsh-llm/src/types.ts:18-30`.

`allowedModels`: живое значение записи читается `ctx.settings.describe()` (`dsh-settings/src/index.ts:20-31, 298-341`; ns = `subagent-model-selection-settings`), per-session — из durable-события `subagent/model-selection-policy` (`dsh-tool-subagent/src/model-selection-state.ts:17-19, 29-46`).

**Как влияет на `pool.models` и мастер §13.7.**
- `pool.models` — наша настройка (orchestrator.db), каталог её не хранит, а ограничивает. Спавн ребёнка отвергает маршрут вне allowedModels (`assertAllowedModelSelection` — `dsh-tool-subagent/src/model-selection.ts:136-147`; preflight `:173-193`), поэтому `pool.models ⊄ allowedModels` падает в DSH, а не в нашем коде (`tasks/orchestrator-plugin-epic.md:1012`).
- `supportsImages` = `inputModalities.includes('image')`, но pi-ai всегда отдаёт массив: `input` записи → каталог → `defaultInput`, а `defaultInput` по умолчанию `['text']` (`dsh-llm-pi-ai/src/config.ts:93, 365`; `catalog.ts:65-67, 619-629`). Для `sub/subq-savant-1.4` в профиле `input` не указан → придёт `['text']` и `supportsImages=false`, хотя это дефолт, а не факт: ручной чекбокс пула приоритетнее (`tasks/orchestrator-plugin-epic.md:1012`).
- `listModels` возвращает `[]`, если у маршрута не разрешается ключ (`MISSING_CREDENTIAL`) (`dsh-llm-pi-ai/src/adapter.ts:350-355`): пустой каталог ≠ «моделей нет», мастер обязан различать.
- Мастер §13.7 (`tasks/orchestrator-plugin-epic.md:548-555`): `model_catalog` (`:990`) собирает `{provider, models:[{id, inAllowedModels, supportsImages}]}` из `listProviders/listModels` + policy; для незарегистрированной модели плагин показывает сниппет `cordis.patch.yml` (сам файл профиля не правит), статус `unregistered→active` перепроверяется тиком.

### Живой session/event дочерней сессии — ДА (live), фолбэк — sessionQuery

- `session/event` — синхронный emit в append-пути журнала, не поллинг: объявление `dsh-session/src/index.ts:79`, батч `:895-907`, одиночный commit `:972-992` (сбор слушателей `:980`, вызов `:984`).
- Scope-фильтр: `dsh-scope/src/index.ts:170-185` — untagged слушатель получает всё, tagged — только события своего scope-ключа и его потомков (`:173-180`).
- Ключ носителя = scope контекста, через который сессия вошла в store: `scopeTarget(session, scopeOf(this.ctx))`, `emitCtx: this.ctx` (`dsh-session/src/index.ts:1311-1322`). `ctx.sessions` отдаётся трассируемым прокси, у которого `this.ctx` — контекст вызывающего (`cordis/src/service.ts:42-58`; `cordis/src/utils.ts:117-126, 170-177`), поэтому `agent.ctx.sessions.enter(session)` даёт ключ scope агента.
- Плагин пресета монтируется в scope поколения пресета (`dsh-agent-preset-registry/src/index.ts:119-127`), а каждый агент, включая дочернего, привязывается под этот же ключ (`:281-290` `bindScopeParent`; `:313-326` `composeFrom` — ребёнок наследует поколение родителя, если не выбрал независимый `agentPreset`).
- Вывод: сервис плагина, смонтированный в пресете или в корне профиля, через `ctx.on('session/event', (session, event) => …)` видит поток и родительской, и дочерней сессии в реальном времени. Ограничение: слушатель в scope самого агента (не поколения пресета) событий детей не увидит — scope агентов не вложены друг в друга (`dsh-agent-loop/src/agent.ts:148` `createScope` без parent; `loopCtx = runtime.ctx` — `dsh-agent-loop/src/index.ts:470`).
- Фолбэк (pull): `ctx.sessionQuery.observeSession(id)` / `inspectSession` / `readSession` / `listEvents(id)` — live-preferred снимки журнала (`dsh-session-query/src/index.ts:140-145, 155-157, 196, 281`); проекция `subagentTiming` (settledMs/active) сворачивает `turn/start|end` ребёнка (`dsh-subagent/src/projection.ts:61-108`); id детей — `ctx.subagents.listDescendants(rootSessionId)` (`dsh-subagent/src/index.ts:411-426`), а `subagent/start|end` несут id/stopReason в реальном времени (`:150-166`; `dsh-subagent/src/types.ts:95-124`).

### Теория для проверки (S0-2)
- наблюдал: 2 из 2 вопросов закрылись существующим API (9/9 пунктов L.9 — ДА); каталог профиля в живом дереве — 5 маршрутов/44 модели, allowedModels — 2 маршрута.
- объясняет: DSH уже держит каталог моделей как сервис (`ctx.llm`) и синхронный журнал сессий (`session/event`), а scope-фильтр устроен так, что композиция-предок видит все вложенные агентские scope.
- как проверить: в скелете плагина подписаться на `session/event` в пресете и сравнить число событий ребёнка с `sessionQuery.listEvents(childId)` после прогона · мерить: расхождение 0; `model_catalog` против `cordis.patch.yml` — 44 модели/5 провайдеров.
- если подтвердится: §10.4 получает `stages_source='hooks'` для сабагентов, §13.7 — runtime-каталог без ручного yaml, live-status тика — без heartbeat агента.
