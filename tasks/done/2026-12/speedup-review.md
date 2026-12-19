# Задача: ускорители C (#3, #6, #7)

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4586
C1-путь владельца: без плана, быстро.

## 1 (#3). review-prep: снимок и evidence одним вызовом
- Сейчас: review-checkout create и review-tests.mjs - отдельные шаги, evidence забывается.
- Нужно: `scripts/review-prep.mjs --card <id> --commit <sha> --from <worktree>`: создаёт read-only снимок, гоняет evidence, печатает готовую команду review-record.
- Критерий: один вызов даёт каталог снимка, evidence-файл и команду; при сбое evidence - отказ с причиной.

## 2 (#6). Доска: предупреждение о панели
- Сейчас: CLI молча пишет - панель откатывает (частично сделано в k4576: PANEL_WRITER_WARNING в kanban/archive-done).
- Нужно: то же предупреждение во всех пишущих CLI доски (`card.mjs`, `iteration-close` при записи доски) и строка подсказки в выводе guard, когда доска менялась CLI.
- Критерий: любой CLI-писатель печатает предупреждение; stdout-контракт не ломается.

## 3 (#7). Авто-H при кодовом срезе
- Сейчас: iteration-close без H и без чисел отказывает с требованием owner-ok.
- Нужно: если срез кодовый и H нет - предлагать готовую строку H (из отчёта: что проверялось, предсказание, метрику) и подсказку `--new-hypothesis … --prediction …`; без интерактива просто отказ с готовым текстом.
- Критерий: вывод содержит конкретный готовый H-текст для копирования; лимит открытых H соблюдается.

## Файлы среза
файлы: scripts/review-prep.mjs scripts/card.mjs scripts/iteration-close.mjs scripts/lib/board.mjs scripts/review-prep.test.mjs tasks/speedup-review.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/review-prep.test.mjs (Git-bash в PATH)
- node scripts/review-prep.mjs --card <тестовая> --commit <sha> --from <wt> (dry-run)
- node scripts/guard.mjs --strict
