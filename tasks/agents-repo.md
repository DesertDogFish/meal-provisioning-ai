# Задача: store agents.recordLive

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4796
Повод: live-status (k4757) требует writer-порт, а в store метода нет.

## Что сделать
1. `scripts/lib/store/agents.mjs`: `recordLive(name, { status, lastSeenAt, lastActionAt })` - обновляет строку агента (status ∈ running|idle|stale|dead, ISO-время), `retire(name)`, `byStatus(status)`, `stale(olderThanMin)`.
2. Валидация: неизвестный статус - ошибка; время ISO; name обязателен.
3. Событие `agent_status` не пишем (статус - факт реестра), но `agent_fail` при dead пишет вызывающий сервис.
4. Тесты: запись/чтение, фильтры, retire, ошибки валидации.

## Файлы среза
файлы: scripts/lib/store/agents.mjs scripts/lib/store/store.test.mjs scripts/lib/services/services.test.mjs tasks/agents-repo.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/store.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

## Заметки

### Решения (coder-2s, 17.12)
- **Сигнатура - один объект** `recordLive({ name, status, lastSeenAt, lastActionAt, lastActionLabel })`, а не
  `(name, {...})`: так порт зовёт `live-status.mjs` (k4757) и так записано в §7.2 эпика. С `(name, {...})`
  интеграция ломается: сервис передаёт один объект.
- **status пишется в колонку O.1** (`schema.sql`: CHECK running|idle|retired): `running→running`,
  `idle→idle`, `stale→running`, `dead→retired` (+retired_at). Схема не в этом срезе; CHECK не даёт
  хранить `stale`/`dead` напрямую (проба: «CHECK constraint failed»). Расширение CHECK - правка O.1
  отдельной карточкой; до неё точную выборку зависших даёт `stale(olderThanMin)`.
- `byStatus(status)` принимает тот же живой словарь; для `stale` отдаёт всех живых `running`.
- `retire` теперь ставит status='retired', `revive` возвращает 'idle' - иначе `byStatus('dead')` не видит ушедших.
- `services.test.mjs` пришлось поправить: старый тест проверял, что порта НЕТ; теперь он проверяет
  хранилище без порта (файл добавлен в список среза).
