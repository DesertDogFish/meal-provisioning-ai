# Задача: ускорители B (#2, #8, #9)

Status: READY (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4582
C1-путь владельца: без плана, быстро.

## 1 (#2). close-card: один шаг закрытия
- Сейчас: ревью → снимок → evidence → review-record → iteration-close → Done → git mv → коммит → пуш - 9 шагов.
- Нужно: `scripts/close-card.mjs --card <id> [--iter N]`: проверяет вердикт ревью и зелёный CI, закрывает итерацию, переносит файл задачи в tasks/done/<месяц>/, переводит карточку в Done и коммитит доску. При красном guard - откат.
- Критерий: одна команда закрывает подготовленную карточку; повторный вызов идемпотентен.

## 2 (#8). accept-slice: approve + итерация одной транзакцией
- Сейчас: approve ревью и iteration-close - два журнала и два коммита.
- Нужно: `scripts/accept-slice.mjs --card <id> --reviewer <кто> --commit <sha> --review-dir <снимок> --tests <evidence> [поля метрики…]`: запись ревью → итерация → метрика → ретро одной транзакцией с откатом при красном guard.
- Критерий: после вызова оба журнала согласованы; при сбое - ни одной частичной записи.

## 3 (#9). zero-slice: нулевой срез одной командой
- Сейчас: 6+ ручных шагов (результаты в файл, отчёт na, итерация, Done, перенос).
- Нужно: `scripts/zero-slice.mjs --card <id> --results "<текст>" [--evidence "коммиты/числа"]`: дописывает «Результаты» в файл задачи, закрывает итерацию с na-полями, переводит карточку и переносит файл.
- Критерий: одна команда; при отсутствии доказательств отчёт-файл не пишется.

## Файлы среза
файлы: scripts/close-card.mjs scripts/accept-slice.mjs scripts/zero-slice.mjs scripts/lib/card-close.mjs scripts/card-close.test.mjs tasks/speedup-close.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/card-close.test.mjs (Git-bash в PATH)
- Пробный прогон на тестовой доске во временном каталоге
- node scripts/guard.mjs --strict
