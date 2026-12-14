# Задача: CI - Lint budget красный из-за отсутствующего eslint-факта

Status: REVIEW
Created: 2026-12-14
Closed:
Источник: CI #424 на 5ab02fc0, шаг «Lint budget (ratchet, k2207)».

## Факт (лог CI)

```
node scripts/lint-budget.mjs
ЛИНТ-ФАКТ НЕ ИЗМЕРЕН: нет eslint-конфига tmp/eslint.facts.config.mjs - факт не измерен (это не «нарушений 0»)
Process completed with exit code 2.
```

Локально гейт зелёный, потому что `tmp/eslint.facts.config.mjs` лежит в рабочем дереве, но `tmp/`
в `.gitignore` (строка 71) и в CI этого файла нет. Поведение «явно красный вместо ложного зелёного» -
правильное (k2445), дефект в том, что конфиг живёт только локально.

## Что сделать

- Перенести факт-конфиг в отслеживаемый путь (например `scripts/eslint.facts.config.mjs`,
  поправив импорт базового конфига) и обновить `ESLINT_CONFIG` в `scripts/lint-budget.mjs`; либо
  генерировать его шагом в `ci.yml` до lint-budget.
- Один владелец: конфиг не должен существовать в двух местах.
- Убрать `tmp/`-зависимость из гейта и из подсказок.

## Проверки

- `node scripts/lint-budget.mjs` при отсутствующем tmp-файле → зелёный с реальными числами.
- Полный `npm run lint` exit 0.
- Тесты `scripts/lint-budget.test.mjs`.

## Заметки

[BOARD] Заведена оркестратором 14.12.2026 по логу CI #424.
