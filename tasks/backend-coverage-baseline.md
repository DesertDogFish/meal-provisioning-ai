# Задача: backend coverage baseline

Status: IN_PROGRESS
Created: 2026-12-13
Closed:
Источник: остаток k2209 после ревью review-1.

## Цель
Зафиксировать backend-baseline покрытия и включить backend-модуль в гейт. Брать только при реальной правке бэкенда: полный `mvn test jacoco:report` дорогой (OOM при -Xmx400m, длинные тесты), а на неизменённом слое он не нужен (владелец 13.12.2026).

## Что сделать
- [ ] 1. Полный `mvn -B -o test jacoco:report` с адекватным heap (не 400m) на зелёном наборе.
- [ ] 2. `node scripts/coverage-gate.mjs --update` - зафиксировать backend-baseline (было измерено 80.7%, 6199/7679).
- [ ] 3. Проверить, что backend-модуль гейтится (baseline не null) и красный кейс падает.
- [ ] 4. Обновить k2209-заметки в done, если нужно.

## Приёмка
- baseline.backend не null, `coverage-gate` зелёный на факте, красный кейс доказан.

## Заметки
- Карточка: k2438
- Связано: k2209.

## Результаты
