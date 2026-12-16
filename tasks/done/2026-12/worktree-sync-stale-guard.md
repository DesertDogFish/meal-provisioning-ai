# Задача: worktree отстаёт от main - ложный красный guard у кодеров

Status: IN_PROGRESS
Created: 2026-12-16
Источник: повторялось 4+ раз за сессию 16.12 (k4008, k4118 D, k4178, k4156 S4)

## Проблема
Кодер работает в изолированном worktree, который срезан со старого коммита. guard в нём читает УСТАРЕВШИЕ tasks/metrics-log.md, tasks/reviews.jsonl, .dsh-kanban.json и файлы задач (например, задачи, уже перенесённые в tasks/done/). Из-за этого:
- «финиши без закрытой итерации» краснеет, хотя в main всё закрыто;
- «Done без итерации» по карточке, которая давно закрыта;
- «колонка расходится со Status файла» по старому файлу.
Кодер не может закоммитить срез, просит оркестратора «закрой итерации», тот видит зелёный guard в main - и круг повторяется.

## Что сделать
- `node scripts/worktree.mjs sync <имя>` (fetch + merge origin/main, отказ при грязном дереве) или автоматическая синхронизация в начале dispatch.
- Правило: первым шагом задания кодер синхронизирует worktree с origin/main (в бриф/пул-доки).
- guard в worktree должен говорить «worktree отстал от main» (с числом коммитов), а не показывать чужой долг.
- Проверки: тест на worktree позади main → диагностика; после sync guard зелёный.

## Проверки
- npx vitest run --config vitest.scripts.config.ts (затронутые)
- node scripts/guard.mjs --strict

## Файлы среза
файлы: scripts/ skills/ AGENTS.md tasks/worktree-sync-stale-guard.md

## Заметки
- 16.12.2026: worktree отставал от origin/main на 17 коммитов; после `git merge origin/main` `guard --strict` = exit 0 (до: красный на чужом долге k3654).
- Реализовано: `node scripts/worktree.mjs sync <имя>` - разрешает дерево по `git worktree list`, отказывает при грязном дереве (exit 2), делает fetch origin + merge origin/main (фолбэк main), печатает отставание до/после.
- guard: отдельная строка «⚠ worktree отстал от main на N коммитов» (notes, не проблема) и та же причина в «Как починить» у проблем правил доска/WIP/ревью/итерации/агенты/гипотезы/практики-кандидаты/фидбек. Пороги и сами правила не менялись; в --json добавлено поле notes.
- Правило «первым шагом кодер синхронизирует worktree» - в skills/orchestrator.md и AGENTS.md.
- Тесты: scripts/lib/worktree-sync.test.mjs 6 passed; scripts/worktree.test.mjs 9 passed; scripts/guard-git.test.mjs 26 passed (включая «worktree позади main → диагностика; после sync диагностика уходит»).
- Не применимо: npm run test (frontend) - срез не меняет src/**; полный test:scripts - прогнаны затронутые файлы.
- Review-40 block: sync считал отставание ДО fetch и при 0 выходил без merge - устаревший origin/main давал ложное «отставание 0». Исправлено: fetch всегда первым, только потом расчёт; тест «устаревший origin/main» в worktree.test.mjs. Некритичные: upstream-логика вынесена в pickUpstream (общая с guard), убран дубль wt/byName, git status в не-worktree каталоге даёт понятную ошибку.
