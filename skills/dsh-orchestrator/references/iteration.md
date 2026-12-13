# Одна итерация оркестратора: от карточки до закрытой итерации

Ниже — рабочий прогон. Шаги не переставляются; каждый шаг оставляет след вне чата
(карточка, файл задачи, журнал), чтобы следующая сессия могла продолжить.

## 0. Вход
```bash
node scripts/guard.mjs            # мягкий; красное -> строка "починить:"
node scripts/kanban.mjs list     # без панели; с панелью - kanban_get
```
Выбрать карточку: In Progress (одна) → Review (ревью-первым) → Todo по приоритету.

## 1. Карточка в работу
- Перевести в In Progress (`kanban_move_card` / `kanban.mjs move <id> c2`).
- Убедиться, что в note есть `Задача: tasks/<имя>.md` и `Кратко:`; файл задачи открыть.
- Обновить файл задачи до первой правки (цель, заметки, чекбоксы).

## 2. Флоу
```bash
node scripts/flow.mjs start --card <id> --agent <имя>
```
Режим выбирается по карточке:
- `lite` / `quick` / `micro` — плана нет, сразу код (micro: файл задачи + замер + ретро; quick: RED→GREEN);
- `full` — план:
```bash
# план писать в tmp/plan-<id>.md по требованиям flow start
node scripts/flow.mjs plan    --card <id> --file tmp/plan-<id>.md
# апрув даёт владелец/оркестратор:
node scripts/flow.mjs approve --card <id>
```

## 3. Подготовка запуска
```bash
node scripts/worktree.mjs add <coder>          # если пул all-coders и worktree ещё нет
node scripts/stand-lock.mjs acquire --owner <coder> --reason "<зачем>"
node scripts/brief.mjs --card <id> --agent <coder>   # -> tmp/brief-<coder>.md
```
Задание пишется файлом `tmp/task-<coder>.md`: цель, файлы, запреты, проверки, формат отчёта
(шаблон — `skills/subagent-brief.md`). Бриф должен содержать блоки `Гипотеза цикла`, `Правила`,
`Проверки`, `Не коммить`.

## 4. Dispatch
```bash
node scripts/dispatch.mjs --agent <coder> --card <id> --brief tmp/brief-<coder>.md --task tmp/task-<coder>.md
```
Красный spawn-guard → dispatch не печатает сообщение (exit 1): чинить причину, не обходить.
Зелёный → отправить агенту напечатанное сообщение (`send_message` / subagent-инструмент).
`tmp/dispatch-<coder>.json` фиксирует факт запуска (guard проверяет свежесть).

## 5. Работа кодера и отчёт
- Кодер сохраняет каждый файл сразу, не коммитит, не трогает чужие незакоммиченные файлы.
- Отчёт: `файл:строка`, числа прогонов, «не проверял»/«не применимо» с причиной.
```bash
node scripts/flow.mjs report --card <id> --file tmp/report-<id>.md
```
`report` не принимает отчёт без чисел. Для бага нужен RED→GREEN (падал до, прошёл после).

## 6. Ревью отдельным потоком
- Автор кода не ревьюит себя. Ревьюер получает бриф с 5–7 заявлениями автора и проверяет каждое.
- Вердикт:
```bash
node scripts/review-record.mjs --card <id> --reviewer <reviewer> --verdict approve \
  --notes "PASS/FAIL по пунктам + правки" --commit <sha>
```
- После approve и тестов:
```bash
node scripts/flow.mjs tests  --card <id> --file tmp/tests-<id>.md --commit <sha>
node scripts/flow.mjs review --card <id> --commit <sha>
```
- Review-карточка закрывается в Done только после approve.

## 7. Закрытие итерации
```bash
node scripts/iteration-close.mjs --card <id> --t-code <мин> \
  --retro "что узнали, что сработало, что провалилось" \
  --observation "наблюдение по открытой гипотезе"
# или новая гипотеза:
# --new-hypothesis "…" --prediction "…"
```
Обязательны `t-code`, `t-review` (или `--review-na "<причина>"`), `files`, `lines`, `rounds`,
`gates`, `model`, `kind`; пропуск без причины - отказ до записей. Что можно, собирается само:
`--auto-scan` (files/lines из git по k-id), `tasks/reviews.jsonl` (t-review, rounds),
stage `gates` и последний `start` (gates, model), `e2e/flakes.json` (flakes). Нет этапов -
`--stages-na "<причина>"`: причина уходит в ретро строкой «Этапы не сняты: …».
Каждые 5 итераций требуется `--big-retro "…"`. В конце команда гоняет `guard --strict`
и не даёт закрыть итерацию при нарушениях.

## 8. Завершение карточки
- Комментарий в карточку: что сделано, числа проверок, что не проверено (`kanban_add_comment`).
- Ревью пройдено → карточка в Done; затем файл задачи закрывается (`skills/close-task.md`:
  Status DONE, результаты, `git mv tasks/<имя>.md tasks/done/<YYYY-MM>/`).
- Коммит делает владелец/оркестратор по прямой просьбе; режим сам не коммитит.

## 9. стенд
`node scripts/stand-lock.mjs release --owner <coder>`; после проверок на данных:
`node scripts/polygon.mjs --reset`.
