# Задача: CI Backend Tests - падает шаг «Backend tests + coverage gate (JaCoCo LINE >= 0.60)»

Status: IN_PROGRESS
Created: 2026-12-14
Closed:
Источник: CI #391 на de6bf59b (job Backend Tests) - failure.

## Что сделать
- [ ] 1. Достать хвост лога CI: какой класс/тест упал или это гейт покрытия (LINE < 0.60).
- [ ] 2. Воспроизвести локально per-class (`cmd.exe /c "mvn -B -o test -DforkCount=0 -Dtest=<Класс>"` из backend/, с `.env`).
- [ ] 3. Если это гейт: найти непокрытые классы (JaCoCo отчёт) и либо тесты, либо baseline по k2438.
- [ ] 4. Если падает тест: RED → GREEN по`skills/fix-bug.md`.
- [ ] 5. Числа: `Tests run: N, Failures: 0` и LINE-покрытие.

## Приёмка
- Job Backend Tests зелёный, покрытие ≥ порога или явный baseline.

## Заметки
- Карточка: k2579
- Связано: k2438 (baseline), CI #391.

## Результаты
