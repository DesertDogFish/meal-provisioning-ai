# Задача: OPS edit_file отказывает

Status: READY
Created: 2026-12-12
Closed:
Источник: два независимых агента, 12.12.2026: оркестратор в главном дереве (tasks/improvement-cycle.md) и coder-b2 в worktree wt-coder-b.

## Симптом
tools.ops_edit_file(...) → {code: ACCESS_DENIED, message: edit_file: Access is denied. (os error 5), effectState: none} при политике danger-full-access. Нативный инструмент edit те же правки применяет.

## Почему дорого
Агент либо бросает правку, либо идёт в shell/Node IO — обход path policy и аудита, ровно то, что OPS должен предотвращать.

## Подзадачи
- [ ] 1. Воспроизвести минимально: файл в workspace и в worktree (../wt-*), текст с кириллицей и без.
- [ ] 2. Понять причину: политика OPS-плагина, права ACL на каталоге или expectedRevision.
- [ ] 3. Починить так, чтобы агент не обходил OPS.
- [ ] 4. Записать в инструкции правило «не обходить OPS shell-правкой».
## Заметки
- Карточка: k1848

## Результаты (заполнить при закрытии)
