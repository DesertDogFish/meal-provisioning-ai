# Задача: регистрация инструментов ядра в DSH (A-срез)

Status: READY (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5766
Эпик: k4618 · tasks/orchestrator-plugin-epic.md §16, Приложение K, L.2 · мандат владельца: довести до работающего бандла

## Цель
`dsh-orchestrator/index.js` в `apply(ctx)` регистрирует инструменты из `dsh-orchestrator/lib/tools/*` как нативные DSH-инструменты (`ctx.tools.register`), с актором из exec-контекста и store, открытым на workspace сессии. Сейчас регистрируется только `orchestrator_status` (пример).

## Контекст (факты на 18.12, проверено оркестратором)
- В пакете уже лежат: `lib/store` (openStore), `lib/tools/{cards,settings,pool,attachments,board-io}.mjs`, `lib/services/{spawn,integrate,live-status}.mjs`.
- Фабрики возвращают объект функций (не DSH-определения):
  - `createCardTools`: find, get, create, update, comment, ack, move, status, settingChange, epicChildren, epicStack
  - `createSettingTools`: settingShow, settingChange
  - `createPoolTools`: poolShow, poolChange
  - `createAttachmentTools`: attach, detach
  - `createBoardIoTools`: boardExport, boardImport
- `exec`: `agent.session.header.cwd` - workspace; `agent.session` - актор; `signal` - отмена. Контракт DSH: `{name, description, parameters, output:{schema, render}, execute(args, exec)}`.
- Store: `.dsh/orchestrator.db` в корне workspace (`openStore({ root })` / `resolveDbPath`).

## Что сделать
1. Адаптер `defineTool(...)` (в index.js или `lib/tools/registry.mjs`):
   - канонические имена (Приложение K): card_find, card_show, card_create, card_change, card_comment, card_ack, card_move, card_status, setting_show, setting_change, pool_show, pool_change, card_attach, card_detach, epic_children, epic_stack, board_export, board_import;
   - `parameters` - JSON Schema: ключевые поля описать по валидации lib; для остальных допустим permissive объект, lib валидирует сам;
   - `output.schema` = `{type:'object'}`, `render` - компактный человекочитаемый текст (не весь сырой JSON);
   - `execute`: вызвать функцию lib; доменную ошибку (CardToolError/SettingToolError/...) поймать -> `{ok:false, code, message}`; AbortError - rethrow.
2. Актор `actorKind(exec)`: нет session -> `user`; есть session -> `lead` для корневой сессии пресета, `agent` для дочерней (имя из spawn_assigned/session, если доступно). Обосновать фактами из DSH runtime types; deny by default для lead-прав незарегистрированной агентной сессии.
3. Store lifecycle: открыть на workspace, кэшировать по корню, закрыть при dispose фибры (ctx.effect / ctx.on('dispose')); повторный вызов не открывает второй дескриптор.
4. Регистрация всех перечисленных инструментов в `apply`; `orchestrator_status` остаётся.
5. Тесты (`node --test`):
   - apply на стабе ctx: N инструментов, уникальные имена, у каждого description/parameters/output.render/execute;
   - smoke на temp-store: card_create -> card_find -> card_move -> setting_show; agent не может setting_change (отказ), lead может;
   - dispose закрывает store, после dispose можно открыть снова;
   - в index.js нет импортов из scripts/.
6. `npm pack --dry-run` в dsh-orchestrator и `node --check index.js`.

## Файлы среза
dsh-orchestrator/index.js dsh-orchestrator/index.test.mjs dsh-orchestrator/lib/tools/registry.mjs dsh-orchestrator/lib/tools/registry.test.mjs tasks/plugin-tools-registration.md

## Проверки
- node --test dsh-orchestrator/index.test.mjs dsh-orchestrator/lib/tools/registry.test.mjs
- node --check dsh-orchestrator/index.js
- npm pack --dry-run (в dsh-orchestrator)
- node scripts/guard.mjs --strict (из главного checkout)

## Не делать
- Не трогать scripts/ и существующие тесты scripts.
- Не менять профиль DSH и его cordis.patch.yml.
- Не регистрировать инструменты, которых нет в lib (release_*, flow_event и т.п.) - отдельные срезы.
- Не коммитить в main: работа в своём worktree, коммит среза - там.
## Заметки

- 18.12.2026 · A-срез (coder-1a): `apply` регистрирует 18 канонических инструментов Приложения K + `orchestrator_status` = 19; store кэшируется по корню главного checkout и закрывается через `ctx.effect`; актор из exec по `SessionHeader` (parentSession/origin/delegationDepth, deny by default).
- Числа: `node --check` 2/2; apply на стабе ctx 19 регистраций / 19 уникальных; ручной smoke на temp-store 13/13 PASS; `npm pack` 34 → 35 файлов (registry.mjs).
- Тесты среза (`index.test.mjs`, `registry.test.mjs`) - отдельная фаза флоу. Старый `index.test.mjs` сейчас красный 0/10: его стаб ctx без `effect`/`inject` и утверждение «ровно 1 инструмент».
- Границы: `card_move`/`card_status` в lib не ограничивают агента (`cards.mjs:508-543`); имя агента = id сессии (в `agents` нет session_id); `pool_*` без каталога `ctx.llm` → `CONFIG`, а не ложный `unregistered`.
- Тесты (18.12.2026): `index.test.mjs` обновлён (стаб ctx с `effect`/`inject`, 19 регистраций, контракт registry, запрет импортов `scripts/`), добавлен `lib/tools/registry.test.mjs` (actorKind-матрица, кэш store + dispose, маппинг ошибок, smoke, права setting_change, каталог пула). Прогон `node --test`: **24 passed / 0 failed**.

