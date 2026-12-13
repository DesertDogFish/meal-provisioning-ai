# Задача: Semgrep (blocking) красный в CI

Status: DONE
Created: 2026-12-14
Closed: 2026-12-14
Источник: CI #391 на de6bf59b, job Security Scans, шаг «Semgrep (blocking)» - failure.

## Факт
`.github/workflows/ci.yml:616-619`: `pip install semgrep; semgrep scan --config auto --error` - любая находка валит job.

## Что сделать
- [ ] 1. Достать вывод Semgrep из лога CI (или прогнать локально, если semgrep ставится): список rule id + файл:строка.
- [ ] 2. По каждому: реальная проблема → починить; ложное срабатывание → `// nosemgrep: <rule-id>` с причиной в комментарии.
- [ ] 3. Проверить локальным прогоном (или повторить CI job), что находок 0.
- [ ] 4. Числа в файл.

## Приёмка
- Semgrep (blocking) зелёный, каждая подавленная находка обоснована.

## Заметки
- Карточка: k2568
- Связано: CI #391.

## Результаты
