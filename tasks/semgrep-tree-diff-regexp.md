# Задача: semgrep блокирует main - detect-non-literal-regexp в tree-diff.mjs

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-16
Источник: замечание review-33 по срезу D k4118

## Проблема
`semgrep scan --config auto --error` по репозиторию даёт 1 blocking finding:
`scripts/parity/lib/tree-diff.mjs:55` - `detect-non-literal-regexp`, `new RegExp(p, 'i')`.
Файл в origin/main, срезом не тронут, но CI security job из-за него красный независимо от карточки.

## Что сделать
- Экранировать/ограничить источник паттерна или подавить точным nosemgrep с причиной (паттерны приходят из конфига сравнения, не от пользователя), решив по факту.
- Проверки: semgrep scan --config auto --error (0 blocking), node --test scripts/parity/lib/*.test.mjs.

## Проверки
- semgrep --config auto --error scripts/parity/lib/tree-diff.mjs -> 0 findings
- node --test scripts/parity/lib/*.test.mjs
- node scripts/guard.mjs --strict
