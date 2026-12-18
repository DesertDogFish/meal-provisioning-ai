# STATUS: оркестратор как плагин DSH

Снимок: 2026-12-18 17:05 UTC · эпик k4618. Источники: store `.dsh/orchestrator.db`, `.dsh-kanban.json` (архив источника), `node scripts/cutover-check.mjs --panel-off`, `node scripts/guard.mjs --strict`, `scripts/process-config.json`, живой реестр инструментов.

## Коротко
- **Cutover состоялся**: маркер `migration.complete` и `migration.counts` записаны; `cutover-check --panel-off` = ГОТОВО. Источник правды — store, JSON остаётся импортом/экспортом.
- Store: **219 карточек, 8 колонок, 1188 событий, 101 комментарий, 52 замера, 12 настроек, 1 релиз**. По колонкам: archive 163, review 19, done 15, todo 14, triage 8.
- Старая доска `.dsh-kanban.json`: 219 карточек (архив, не источник).
- **Инструменты**: в реестре **44** (все группы Приложения K, кроме epic_reorder, setting_propose, experiment_*, tick_report, model_catalog, notification_ack). Полный набор тестов плагина: **231 passed / 0 failed**.
- **Панель**: канонический UI режима — bundle-клиент `dsh-orchestrator/client.js`; `provisions/orchestrator-panel-app/` — дизайн-макет, не рантайм. Корень store резолвится по workspaceId из клиента (проверено логом: root = проект). Главный экран ждёт финальной проверки владельцем.
- Эпик k4618: ядро, инструменты, сервисы, панель (D1) и cutover сделаны; остались D2–D4, несколько инструментов, синхронизация спеки.

## Пул (`scripts/process-config.json`)
- 4 кодера: `sub/subq-savant-1.4` ×2, `opencode-go/deepseek-v4.1-flash` ×2; ветка цикла `dev`; worktree all-coders.
- UI-карточки отдаются только DeepSeek-потокам (flash, supportsImages) по указанию владельца 18.12.

## Гейты
- `guard --strict`: красный по пушам — `dev` впереди `origin/dev` на 35+ коммитов (самый старый > 30 мин) и финиши без закрытых итераций. Пуш блокирует красный CI (правило владельца 16.12).
- CI по `dev`: красный на 296f029f (Process Guard, Frontend Tests, Conventional Commits, Repo Hygiene, Security Scans); статус старше HEAD.
- `cutover-check --panel-off`: ГОТОВО (warn: CI-статус не по HEAD).

## Открытые долги (аудит владельца 18.12)
1. `orchestrator_status` читал мёртвый JSON — срез в работе (перевод на store).
2. `scripts/spec-drift.mjs` хардкодит пути `scripts/lib/store/*` после переезда ядра в пакет.
3. Спека v4.1 устарела относительно кода (SCHEMA_VERSION 5 против O.1, новые виды событий, маршруты панели).
4. Две панели/два patch-источника: bundle client канон, Vite app — макет (решение записано).
5. 15 карточек в Review без approve; k5277 в Review без тела.
6. Ветка coder-26 не смержена в origin/dev.
7. Store: 8 колонок (семантические + унаследованные) — проверить отображение в панели.

---

## Предыдущий снимок (сохранён из версии 15:10 MSK, 18.12)

Снимок: 2026-12-18 15:10 MSK · эпик k4618 (C5, на паузе с 17.12). Источники: живая доска `.dsh-kanban.json` главного checkout, store `.dsh/orchestrator.db`, `node scripts/cutover-check.mjs`, `node scripts/guard.mjs --strict`, `scripts/process-config.json`. Что не проверено - «не проверял». Канон для процесса и аудита - этот файл; читаемая владельцем версия - `D:/Study/Code/meal-provisioning-notes/STATUS.md`.

## Коротко
- Доска (15:08): **209 карточек** - Triage 13 / Todo 14 / In Progress 1 / Review 3 / Done 15 / Archive 163; открыто 31. Доска живая: числа меняются каждые минуты.
- `guard --strict`: в главном checkout 15:03 - чисто, 40 проверок, 2 предупреждения (tmp старше 24 ч - 267 файлов; доска записана CLI). В worktree 15:05 - 1 проблема: `coder-2br` работает, а k5682 в Triage, плюс чужой долг k5680.
- `cutover-check`: **НЕ ГОТОВО** - 4 fail: нет маркера `migration.complete`, нет счётчиков `migration.counts`, старая панель пишет доску (файл менялся 2 мин назад), In Progress `k5284` без открытого замера; 1 warn: статус CI старше суток.
- Store: `.dsh/orchestrator.db` - 335 872 байт, user_version 5: cards 93 (Review 92 / In Progress 1), events 347, measurements 0, agents 0, settings пуста. Источник правды по-прежнему `.dsh-kanban.json`.
- Эпик k4618 - в Todo, на паузе.

## Пул (`scripts/process-config.json`)
- 3 слота: coder-1, coder-2, coder-3 · ревьюеров 3 · maxWorkers 3 · ветка цикла `dev` · worktree `all-coders` · смена состава только с разрешения владельца.
- Смесь моделей: `sub/subq-savant-1.4` ×1 (без картинок), `opencode-go/deepseek-v4.1-flash` ×2 (с картинками).

## В работе
- In Progress **1**: k5672 «Плагин: ядро (store, tools, services) внутрь пакета».
- При открытых замерах в Triage висят k5680 (coder-1bm) и k5682 (coder-2br) - guard это ловит, доска должна вернуть их в In Progress.

## Review и Done
- Review **3**: k5277, k5666, k5669 - ровно на лимите (reviewWipLimit 3).
- Done **15** при лимите 15 - полный; Archive 163. Влитое в Review ≠ готово: приёмка теряется, если Done закрывается по факту мержа.

## origin/dev
- tip `dc8aeec6` 2026-12-18 `chore(k5669): merge coder-2`.
- `coder-2` (этот worktree) синхронизирован с origin/dev: 0 позади / 0 впереди на 15:05.

## Метрики
- `tasks/metrics-log.md`: 356 строк · `tasks/retro-log.md`: 451 строка · последняя итерация 500 (k5669) в живом журнале; в закоммиченном dev - 499 (60 уникальных).

## Долги
- waivers: **105 записей** (68 активных, 37 истекают/истекли); унаследованные нарушения приняты до 2027-01-31.
- Status в файлах задач: 194 генерируются, 0 ручных, 174 устарели - выровнять `node scripts/kanban.mjs status --apply`.
- practices: 60 активных, в бюджете.
- tmp: 267 файлов старше 24 ч в главном checkout - `node scripts/tmp-clean.mjs`.
- Store отстаёт от доски: его In Progress k5284 на доске Done; миграция не завершена.
- nullable-колонки O.1 (k4749), `attachment_added` вне O.2 (k4859), живой session/event S0-2 - по прежним отчётам, не перепроверял.

## CI
- Локальная очередь открыта с 16.12 22:00 UTC: CI красный, E2E shared stand (k3450); закрытия нет.
- `tmp/ci-status.json`: success от 17.12 00:58 для sha `ae9a20ce` (не HEAD), старше суток. Реальный CI на HEAD не проверял.

## Ждёт решения владельца
1. **Cutover доски на store** - сейчас не готов (см. выше).
2. **Установка плагина в профиль** - установлен ли `@local/dsh-orchestrator`, не проверял.

## Следующий шаг
Довести cutover-check до «ГОТОВО» (закрыть старую панель, прогнать миграцию на живой доске), затем установка плагина в профиль; решение о переключении - за владельцем.
