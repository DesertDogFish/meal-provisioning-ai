# Задача: линт-бюджет - вернуть факт к бюджету рефакторингом (CI Frontend красный)

Status: DONE
Created: 2026-12-14
Closed: 2026-12-14
Источник: CI #405: job Frontend Tests падает на шаге «Lint budget (ratchet, k2207)». Долг записан под k2562/k2579 до 21.12, но бюджет не соблюдён.

## Факт
`node scripts/lint-budget.mjs` → complexity и max-lines выше бюджета (долг не покрывает). Текущий бюджет: complexity 93, max-lines 21.

## Что сделать
- [ ] 1. `node scripts/lint-budget.mjs` - полный список нарушителей по правилам.
- [ ] 2. Разбить самые крупные файлы (guard.mjs > 1000 строк, dashboard-sections.mjs ~870, guard.test.mjs ~620 и т.д.) на модули - по одному, с тестами после каждого.
- [ ] 3. Бюджет НЕ поднимать. Долг не продлевать: цель - 0 долгов.
- [ ] 4. После каждого разбиения: npm run test:scripts, node scripts/guard.mjs --strict.
- [ ] 5. Числа до/после в файл.

## Приёмка
- `lint-budget.mjs` зелёный без долгов; CI Frontend Tests проходит шаг Lint budget.
- Поведение не меняется: все тесты зелёные.

## Заметки
- Карточка: k2847
- Правки guard.mjs - через независимое ревью.

## Результаты
