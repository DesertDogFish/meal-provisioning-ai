# Эпик-подготовка A: схема БД (SQLite) и слой-интерфейс

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4636
Часть эпика k4618 (оркестратор как плагин), но самостоятельная работа: ядро данных.

## Что сделать
1. Проба: `node -e "const {DatabaseSync}=require('node:sqlite'); ..."` - работает ли в текущей Node; если нет - зафиксировать и предложить better-sqlite3.
2. Схема (SQL, миграции в одном файле):
   - `columns(id, title, position, wip_limit)` - колонки доски (Triage, Todo, In Progress, Review, Testing, Done - порядок настраиваемый);
   - `cards(id, column_id, title, type, priority, note, created_at, updated_at, done_at)`;
   - `card_comments(card_id, author, source, text, created_at)`;
   - `events(id, ts, kind, card_id, agent, payload_json)` - журнал событий (started/stage/ready_for_accept/blocked/done и др.);
   - `agents(name, base_name, model, created_at, retired_at)`;
   - `measurements(id, card_id, agent, model, start_ts, finish_ts, estimate_min, complexity, stages_json)`;
   - `settings(key, value_json, updated_at)` - пул, ветка, лимиты, свитч.
3. Интерфейс-слой `scripts/lib/store/` (repository API): `cards`, `events`, `agents`, `measurements`, `settings` - только через него, без прямого SQL наружу (чтобы потом заменить на HTTP/MCP).
4. Путь к БД: `.dsh/orchestrator.db` в проекте (git-ignore), WAL, busy_timeout.
5. **Слой програмного доступа для агентов (PTC, владелец 17.12: «честный слой через код»)**: поверх repository - `run(program)`, где program - JS-код агента, исполняемый в **песочнице** (node:vm с белым списком: только объект `db` с методами repository, без require/fs/process/сети, лимит времени и памяти). Оркестратор пишет одну программу и получает все данные за раз.
6. **Готовность к удалённому доступу**: слой не знает, локальный он или сетевой - никаких путей к файлу БД снаружи, только интерфейс (потом тот же interface ляжет на HTTP/MCP).
7. **Ретенция**: настройки `retention` (дни/строки) для events и measurements + команда `prune`, архив старых строк в файл (как rotate-journal).
8. Тесты на слой (temp-файл БД): вставка/выборка/транзакция, миграция с нуля, идемпотентность, пакетная программа, prune.

## Файлы среза
файлы: scripts/lib/store/db.mjs scripts/lib/store/cards.mjs scripts/lib/store/events.mjs scripts/lib/store/agents.mjs scripts/lib/store/measurements.mjs scripts/lib/store/settings.mjs scripts/lib/store/index.mjs scripts/lib/store/store.test.mjs scripts/lib/store/schema.sql .gitignore tasks/plugin-db-layer.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/store.test.mjs (Git-bash в PATH)
- node -e "const {DatabaseSync}=require('node:sqlite');console.log(typeof DatabaseSync)"
- node scripts/guard.mjs --strict
