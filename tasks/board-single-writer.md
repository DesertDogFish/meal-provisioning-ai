# Задача: один писатель доски - не ломаться и не писать мимо

Status: TRIAGE
Created: 2026-12-15
Владелец, 15.12.2026: «надо переделать так чтобы всё и дальше работало, но не ломалось и мимо не писало… делай карточку.»

## Проблема
Доску (.dsh-kanban.json) пишут одновременно: панель DSH (держит копию в памяти и перезаписывает файл), скрипты (kanban.mjs, archive-done, iteration-close, hooks), и worktree-копии (каждый worktree держит свою устаревшую доску). Следствия за день: ReplaceFileW EIO отказы записи, «потеряны карточки» (панель вернула удалённую), «ревизия откатилась», колонка ≠ Status, 9 проблем доски в worktree при каждом коммите, коммиты блокируются.

## Что сделать
1. Определить единственного писателя: панель через kanban_*; скрипты пишут через ту же очередь/лок, а не напрямую.
2. Атомарная запись с межпроцессной блокировкой (lock-файл в общем git-каталоге) + retry на EIO; снимки last-good/bak обновлять в той же транзакции.
3. Worktree: доска читается из общего git-каталога или синхронизируется хуком перед коммитом; устаревшие копии не должны блокировать коммит чужими проблемами.
4. guard: сравнивать доску с последней согласованной транзакцией, а не со старым снимком; убрать ложные «потеряны карточки».
5. Идемпотентность: повтор операции не создаёт дублей и не откатывает чужие изменения.

## Приёмка
- Параллельные записи (панель + скрипт + worktree-коммит) не теряют карточки и не дают EIO-отказов.
- Worktree-коммит проходит без ручного копирования доски.
- guard чист без «перезагрузи панель».
- Тесты на блокировку/ретрай/идемпотентность зелёные.

## Файлы среза
файлы: scripts .dsh-kanban.json tasks/board-single-writer.md

## Заметки

### Вердикт по факту (coder-3y, 15.12.2026)
Частично: `scripts/lib/board.mjs` уже писал атомарно с блокировкой `.cli-lock`, копиями `.bak`/`.last-good` и ревизией, `spawn-guard` и `archive-done` ходили через него. Но `kanban.mjs` дублировал lock/atomic-запись, `withBoard` не повторял запись на EIO, снимки обновлялись не одной транзакцией, worktree читал свою устаревшую копию доски (guard падал 9 ложными «потеряны карточки / перезагрузи панель»), `detectLoss` сравнивал со старым `.last-good`, а повтор `kanban new/comment/done/move` создавал дубли или лишние ревизии.

### План
1. Один писатель: `scripts/lib/board.mjs` — блокировка в общем git-каталоге (для linked worktree), retry на EIO/EBUSY/EPERM, атомарная транзакция «доска + .bak + .last-good + журнал транзакции». `kanban.mjs` больше не держит свою копию lock/записи.
2. Worktree: `boardPath()` в linked worktree указывает на доску главного checkout (общий git-каталог), все читатели/писатели скриптов ходят через него; guard проверяет задачи и в главном checkout, чтобы чужие карточки не блокировали коммит.
3. guard: `detectLoss` сверяет доску с последней согласованной транзакцией (`.git/dsh-kanban.txn.json`), для legacy `.last-good` не выдаёт потерю, если в доске есть карточки новее снимка; правка панели на той же ревизии согласована.
4. Идемпотентность: `--key` (журнал операций в транзакции), повтор одинакового `comment/done`/перехода в ту же колонку/заметки — no-op без роста ревизии.

### Результат
- Изменены: `scripts/lib/board.mjs`, `scripts/kanban.mjs`, `scripts/guard.mjs`, `scripts/drift.mjs`, `scripts/check-staged-scope.mjs`, `scripts/spawn-guard.mjs`, `scripts/brief.mjs`, `scripts/card-context.mjs`, `scripts/flow.mjs`, `scripts/integrate.mjs`, `scripts/lint-budget.mjs`, `scripts/metrics.mjs`, `scripts/next-card.mjs`, `scripts/typecheck-scope.mjs`, тесты `scripts/board-single-writer.test.mjs` (новый), `scripts/{metrics,card-context,typecheck-scope}.test.mjs` (копия `lib/board.mjs` в фикстуре).
- Тесты: `scripts/board-single-writer.test.mjs` — 13 passed; `scripts/board-lib.test.mjs` + `scripts/kanban.test.mjs` — 32 passed; `scripts/archive-done.test.mjs` + `scripts/drift.test.mjs` — 15 passed; `scripts/flow.test.mjs` + `scripts/lint-budget.test.mjs` — 45 passed; `scripts/metrics.test.mjs` — 10 passed. Тесты, поднимающие git через `bash -lc git init` (guard/spawn-guard/install-hooks/card-context/typecheck-scope), в этом окружении падают до кода из-за WSL (`ERR_FILE_NOT_FOUND` / `Bash/Service/CreateInstance`), не из-за правок.
- guard в worktree: на момент прогона 06:23 «Всё в порядке — проблем не найдено» (28 проверок), ложных «потеряны карточки / перезагрузи панель» нет; позже живая доска главного checkout изменилась (Done 17 при лимите 15 — чужие карточки), это штатный глобальный сигнал, не связанный со срезом.
- Не применимо: UI-интерактив, паритет, полигон — срез только scripts (правила/доска).
