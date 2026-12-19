# Задача: инструменты оркестратора для карточки

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4709
Спека: tasks/orchestrator-plugin-epic.md §16.1

## Что сделать
1. `scripts/lib/tools/cards.mjs` поверх store:
   - `find({ query?, column?, status?, agent?, model?, type?, parent?, limit? })` - поиск по id, title, note, тегам;
   - `get(id)` - карточка + комменты + дети + события (кратко);
   - `create({ title, column?, type?, priority?, note?, parent?, orderNo? })`;
   - `update(id, patch)` - тип, C, теги, приоритет, агент, релиз, prev, order, статус;
   - `comment(id, text, { requiresAck })`;
   - `move(id, column, reason)`;
   - `status(id, status, reason)`;
   - `epicChildren(parent, [{ title, orderNo }])` и `epicStack(parent)`.
2. Все мутации: событие с `actor` (lead/user) и `rules_version`; опасные (move в Done, status release-block) требуют `confirm: true`.
3. Единый свитч: если `settings.agentCannotChangeSettings` - `update` по полям настроек отклоняется.
4. Тесты на temp-БД: каждый инструмент, поиск по тексту, ордер детей, отказ без confirm, событие записано.

## Файлы среза
файлы: scripts/lib/tools/cards.mjs scripts/lib/tools/cards.test.mjs tasks/card-tools.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/tools/cards.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

## Заметки

Реализовано 17.12 (coder-1o, ветка coder-1), worktree D:/Study/Code/wt-coder-1:
- `scripts/lib/tools/cards.mjs` - фабрика `createCardTools({ store, actor, rulesVersion })` с инструментами `find/get/create/update/comment/move/status/epicChildren/epicStack`; без SQL, только репозитории store.
- `scripts/lib/tools/cards.test.mjs` - 32 теста на temp-БД: каждый инструмент, поиск по id/title/note/тегу, ордер детей и стека, отказ без confirm, событие с actor/rules_version, единый свитч.

Решения и отклонения от текста задачи:
1. Store (k4636/k4678) пока не имеет полей parent/orderNo/tags/complexity/agent/release/prev/status. Инструмент хранит их событиями: каждая мутация пишет `state` (полный снимок наложенных полей) вместе с `actor` и `rules_version`, чтение складывает строку карточки с последним снимком. Когда эти колонки появятся в store, снимок можно убрать без смены контракта.
2. `move` пишет пару `column_leave`/`column_enter` вручную в одной транзакции (как flow-runner k4687): `store.events.columnMove` открывает свою транзакцию, а `withTransaction` не вложенный. Поля from/to/reason не тронуты, payload дополнен actor/rules_version/state.
3. `update(id, patch, { confirm })`: patch.settings - канал настроек (отдельного settings-инструмента в срезе нет). Если `agentCannotChangeSettings = true`, патч отклоняется с SETTINGS_FORBIDDEN и настройка не меняется; при false - пишется через `store.settings.set`.
4. Имена: C - `complexity` (1..5, принимает «C3»), order - `orderNo`, агент - `agent`. Колонку меняет только `move` (там confirm для Done), `update` колонку не трогает.
5. `get` не отдаёт attachments: в store нет репозитория вложений (в задаче не требуется; §16.1 эпика упоминает - долг будущего среза).
6. `actor` (lead|user) пишется и в `events.agent` (как flow-runner), и в `payload.actor`; `comment.source` - human для user, agent для lead.

Проверки (числа):
- `npx vitest run --config vitest.scripts.config.ts scripts/lib/tools/cards.test.mjs` - 32 passed / 0 failed.
- `npx eslint scripts/lib/tools/cards.mjs scripts/lib/tools/cards.test.mjs` - exit 0.
- `npm run typecheck:all` - exit 0.
- `npm run lint` - exit 0 (181 warning при бюджете 192).
- `node scripts/guard.mjs --strict` - exit 0, 39 проверок, проблем нет.
- `npm run test` (основной фронтенд-сьют) не запускал: `vitest.config.ts` включает только `src/**`, .mjs-скрипты он не видит - к срезу не применимо.

### Теория для проверки
- наблюдал: store на k4709 знает 6 полей карточки, а инструменты §16.1 требуют ещё 9 атрибутов (parent, orderNo, tags, complexity, agent, release, prev, status, statusReason) при правиле «SQLite единственный писатель» и без прямого SQL у tools-слоя.
- объясняет: разрыв закрывается журналом событий: events уже хранит произвольный payload_json, поэтому снимок состояния - единственный способ сохранить атрибуты без второго писателя и без правки схемы store в этом срезе.
- как проверить: предсказание - после появления колонок в cards снимок станет лишним и карточки прочитаются без потерь. мерить: миграция cards + сравнение `tools.get` до/после; порог - те же 32/32 теста без изменения контракта.
- если подтвердится: карточка «перевести overlay-поля cards.mjs на колонки store» и общий overlay-хелпер для tick/flow срезов.

Кандидат в практики не дописан в docs/practices.md: файл 18.4 КБ при бюджете 18 КБ (guard). Строка для оркестратора: `- [process] Срез инструментов поверх store без нужных колонок закрывай снимком состояния в events (payload.state + actor + rules_version): контракт не зависит от схемы, второй писатель не появляется — k4709: 32/32 теста, guard 39 ✓ · 17.12.2026`
