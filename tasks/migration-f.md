# Задача: F - миграция доски и бэкфилл журналов

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4847
Источник: tasks/orchestrator-plugin-epic.md §18 (срез F) и Приложение M.

## Что сделать
1. `scripts/migrate-to-store.mjs` (idempotent, --dry-run по умолчанию, --apply):
   - импорт .dsh-kanban.json: колонки (маппинг c3467→triage и т.д.), карточки (id, title, type, priority, C, note, parent/order, release-пометка), комментарии (author, source human|agent, requires_ack из текста «обязательный»).
   - бэкфилл events из tasks/metrics-raw.jsonl (stage-записи → measurements), tasks/retro-log.md и комментариев доски.
   - настройки из scripts/process-config.json → settings (pool.models, branch, лимиты, release.*), если ключ ещё не задан.
   - отчёт сверки: карточек N→N, комментов N→N, замеров N→N, настройки K→K; любое расхождение - ошибка.
2. Снапшот БД до импорта (backup), повторный запуск не дублирует (receipts).
3. Тест на фикстуре доски + фикстуре журнала: сверка чисел, идемпотентность, dry-run ничего не пишет.

## Файлы среза
файлы: scripts/migrate-to-store.mjs scripts/migrate-to-store.test.mjs tasks/migration-f.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/migrate-to-store.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

## Результаты (coder-3x, 2026-12-18)

Сделано: `scripts/migrate-to-store.mjs` (CLI: dry-run по умолчанию, `--apply`, `--json`,
переопределение путей) + `scripts/migrate-to-store.test.mjs` (15 тестов на фикстурах доски и журнала).

- Импорт доски: 8 канонических колонок (5 из доски по маппингу c3467→triage, c1→todo, c2→in_progress,
  c3→review, c4→done + 3 сида), карточки (колонка, title, type, priority, C из note, note, parent/order
  из «Родитель: k…», due_at, done_at, legacy_source, tags из метки), комментарии (author/source,
  requires_ack по слову «обязательный»), вложения из images[].
- Бэкфилл: metrics-raw → measurements (start + stage-записи + finish) и events started/stage;
  retro-log → events iteration_closed; комментарии доски → events comment_added.
- Настройки из process-config: pool.models, pool.branch, review.wipLimit, agents.maxSessionMinutes
  (только ещё не заданные ключи; каждое изменение - событием settings_change).
- Снапшот: VACUUM INTO в .dsh/backups/ перед импортом; идемпотентность - command receipts по
  ключу источника (повтор ничего не дублирует).
- Сверка источник→БД: карточки, комментарии, вложения, замеры, настройки; расхождение - откат
  транзакции и exit 1.

Числа (реальные данные на момент прогона, dry-run): карточки 103→0, комментарии 62→0,
вложения 0→0, замеры 20→0, настройки 4→0 (БД ещё нет; 250 событий, 81 запись ретро).
Smoke `--apply` во временную БД: 103/62/0/20/4 перенесено; повторный запуск: created=0,
103 existing / 247 событий replay / 4 настройки уже были. Тесты: 15/15 passed.
guard --strict: 39 проверок, проблем 0.

Не применимо / отклонения:
- release.* не импортируется: в process-config источника нет; release_id карточек null -
  релизной пометки доска не хранит.
- type: своего поля у доски нет; метка bug → type bug, остальное feat.
- вложение: id генерирует store.cards.addAttachment (UUID), а не sha256 из M.1 - store вне среза.
- finish в O.2 не зарегистрирован: закрывает measurement.finish_ts, отдельного события нет.
- iteration_closed.totalMin: журнал ретро не хранит итог минут - null у 80 из 81 (O.2-долг).
- waivers retirement (§N.3), отключение панели старой доски и cutover-дата в settings - не входят
  в карточку k4847 (файлы среза - только три, реестр settings правится отдельным срезом).
