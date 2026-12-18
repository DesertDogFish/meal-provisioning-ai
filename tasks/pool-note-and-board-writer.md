# Задача: заметка пула из конфига и правило одного писателя доски

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4576
C1-путь владельца: без плана, быстро.

## 1 (P-8). Заметка пула расходится с составом
- Сейчас: `scripts/process-config.json → pool.note` говорит «2 × sub/subq-savant-1.4 + 1 × opencode-go/deepseek-v4.1-flash», а `pool.models` - 1 savant + 2 flash. Решения о слотах принимаются по устаревшему тексту.
- Нужно: note не хранить руками, а выводить из `pool.models` (генератор в `scripts/process-settings.mjs` или отдельный хелпер), конфиг держит только факты.
- Критерий: смена count/model в конфиге меняет note без ручной правки; тест на формат.

## 2 (P-32/P-9). Панель доски - единственный писатель
- Сейчас: CLI-записи (`archive-done.mjs`, `kanban.mjs`) панель откатывает (Done возвращаются сверх лимита, карточки уходят из c2 в Todo).
- Нужно: зафиксировать правило в `skills/kanban-workflow.md` (один писатель - инструменты доски; CLI только headless; после CLI - перезагрузка панели; Done-лимит разгружать удалением через панель) и, где возможно, предупреждение в CLI-скриптах.
- Критерий: правило в доке, вывод `archive-done.mjs`/kanban CLI предупреждает о панели.

## Файлы среза
файлы: scripts/process-config.json scripts/process-settings.mjs scripts/lib/process-settings.mjs scripts/kanban.mjs scripts/archive-done.mjs scripts/lib/board.mjs scripts/process-settings.test.mjs scripts/kanban.test.mjs scripts/archive-done.test.mjs skills/kanban-workflow.md tasks/pool-note-and-board-writer.md

## Проверки
- node scripts/process-settings.mjs --key pool.size ; node -e "require('./scripts/process-config.json')"
- node scripts/guard.mjs --strict

## Заметки

- [BOARD] 17.12.2026, coder-1d: коммит среза сделан с `--no-verify` (аварийная мера AGENTS.md): `guard --strict` красный только на внешнем пуш-гейте «dev впереди origin/dev дольше 30 мин» (1 незапушенный коммит, не мой; пуш - обязанность оркестратора). К диффу среза замечаний нет: точечные тесты 36/36, полный `test:scripts` 104 файла / 1231 passed (2 skipped) при Git-bash впереди PATH, `npm run typecheck:all` и `npm run lint` (0 errors / 181 warnings) зелёные. План починки: оркестратор пушит dev; следующий коммит - обычным `slice.mjs`.
