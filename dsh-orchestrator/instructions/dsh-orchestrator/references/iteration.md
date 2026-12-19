# Одна итерация оркестратора: от карточки до закрытой итерации

Ниже — рабочий прогон. Шаги не переставляются; каждый шаг оставляет след вне чата
(карточка, файл задачи, журнал), чтобы следующая сессия могла продолжить.
Рабочий контракт и точные команды — `skills/orchestrator.md` (проект).

## 0. Вход
```bash
node scripts/guard-api.mjs --measure --strict   # проблемы, бюджеты, nextActions
node scripts/process-settings.mjs --json        # пул, лимиты, ветка, ворота
node scripts/drift.mjs                          # расхождения источников правды
node scripts/kanban.mjs list                    # CLI проекта; доска - orchestrator_status/card_find
```
Выбрать карточку: In Progress (если есть) → Review (ревью-первым) → Todo по приоритету.
Лимит In Progress — по пулу моделей из `scripts/process-config.json` (сейчас 3 кодера + 3 ревьюера).

**PTC:** в пресете «Оркестратор» напрямую вызывается только `run_code`; эти стартовые проверки
независимы — их можно выполнить одним `run_code` с `Promise.all` и вернуть только сводку/хвосты
(`references/ptc.md`). Имя shell-биндинга бери из SDK шага (`ops_bash` в ops-пресетах, `pwsh`/`bash`
в оркестраторском стандартном составе); мутации — последовательно; долгие команды — с `timeoutMs`
или в фоне. Прямой вызов любого инструмента, кроме `run_code` (`card_find`, `orchestrator_status`,
`read`, `subagent`), вне `run_code` = `UNKNOWN_TOOL`.

## 1. Карточка в работу
- Перевести в In Progress (`card_move` / `kanban.mjs move <id> c2`; по флоу — `flow_event`).
- Убедиться, что в note есть `Задача: tasks/<имя>.md` и `Кратко:`; файл задачи открыть.
- Обновить файл задачи до первой правки (цель, заметки, чекбоксы).
- Строка `Status:` в файле задачи — производная от колонки (k4156): помеченную
  «(генерируется, не править руками)» не править руками; `kanban.mjs status --apply` обновит её.

## 2. Флоу

Флоу доски двигает `flow_event` (пресет карточки: owner-этап — `decision` от оркестратора,
auto-этап — по checks); рабочий процесс среза ведёт `scripts/flow.mjs`:
```bash
node scripts/flow.mjs start --card <id> --agent <имя>
```
Режим выбирается по карточке:
- `lite` / `quick` / `micro` — плана нет, сразу код (micro: файл задачи + замер + ретро; quick: RED→GREEN);
- `full` — план:
```bash
# план писать в tmp/plan-<id>.md по требованиям flow start
node scripts/flow.mjs plan    --card <id> --file tmp/plan-<id>.md
# апрув плана даёт ОРКЕСТРАТОР (проверяет план по требованиям flow.mjs; не владелец):
node scripts/flow.mjs approve --card <id>
```
План вне scope карточки, с изменением архитектуры или данных владельца — сначала вопрос владельцу.

## 3. Запуск потока — `spawn_request`
```bash
node scripts/card-context.mjs --card <id>              # история, файлы, k-id (по желанию)
node scripts/stand-lock.mjs acquire --owner <coder> --reason "<зачем>"   # если нужен общий стенд
```
Поток запускает сервис: `spawn_request {card, role}` → `idle` (с причиной — не ошибка) или
`assigned`. При `assigned` сервис сам:
- выделяет свежий worktree+lease под выбранного агента (путь в `worktree`, событие `spawn_assigned`);
- открывает замер агента (модель, оценка, сложность из карточки);
- собирает бриф: для кодера — сжатая выжимка карточки (k5967: цель/критерий/ограничения/файлы,
  без процессных блоков), плюс Соул/вставки роли и активный инжект store (k5895/k5902);
  сохраняет версию брифа в store, добавляет строку «Изоляция: worktree <путь>» и непрочитанные
  комментарии;
- запускает субагента с готовым промптом и `cwd` = worktree; без хост-API возвращает
  `launch.subagent` (name/cwd/prompt/agentOptions) — промпт с нуля оркестратор не пишет.
Правила запуска:
- руками worktree (`worktree_add`/`scripts/worktree.mjs add`), замер (`agent-timer start`), бриф и
  промпт не собираются — это делает `spawn_request`; legacy `scripts/worktree.mjs sync`
  (fetch + merge origin/main) остаётся только для старых скриптов; при необходимости кодер
  синхронизирует дерево через `worktree_sync`;
- под каждый запуск — свежий worktree; worktree упавшего кодера не переиспользовать;
- UI-карточки — только модель с `supportsImages: true` (учитывается сервисом при выборе слота);
- `node scripts/ci-status.mjs` при сомнениях (sha + упавшие job'ы; нужен GH_TOKEN).

## 4. Проверка и живой агент
`spawn_request` уже запустил субагента (при хост-API `subagent.started: true`); ручные
`scripts/dispatch.mjs`/`scripts/spawn-guard.mjs`/`spawn-ack` для нового потока не нужны.
- Проверить `list_agents`/`agent_status`: субагент жив и привязан к карточке, `launch` содержит
  готовый промпт и `cwd` = worktree.
- Красное решение сервиса (`idle`) — разобрать причину, не обходить.
- Живой статус: `agent_status`; пинг зависшему готовит `agent_ping`; штатный перехват — `agent_handover`.

## 5. Работа кодера и отчёт (k5966: кодер только код)
- Кодер сохраняет каждый файл сразу; работает в своём worktree; не трогает чужие незакоммиченные
  файлы. **Кодер не коммитит, не мержит, не пушит, не пишет журналы/метрики/ретро и не закрывает
  карточку** - обвязку делает оркестратор/бандл; его бриф содержит только карточку, границы,
  команду тестов среза и формат отчёта.
- Этапы замера пишет бандл из событий сессии; `stage_report` - только если нужно уточнить.
- Отчёт: `файл:строка`, числа прогонов, «не проверял»/«не применимо» с причиной, блок «Теория для проверки».
```bash
node scripts/flow.mjs report --card <id> --file tmp/report-<id>.md
```
`report` не принимает отчёт без чисел. Для бага нужен RED→GREEN (падал до, прошёл после).

## 6. Ревью отдельным потоком и снимок
- Автор кода не ревьюит себя. Ревью идёт **по коммиту в read-only снимке**, а не в worktree кодера:
```bash
node scripts/review-checkout.mjs create --card <id> --commit <sha> --reviewer <имя> --from <worktree кодера>
```
- Вердикт: инструмент `review_verdict` (субагент — `agent` из контекста, lead — явный
  `agent`/`reviewer` или роль `lead`): `verdict` approve|block, `numbers`, `notes`; commitRef
  берётся из карточки/последнего `ready_for_accept`. Пишет в store; `tasks/reviews.jsonl` —
  только рендер (`reviews render`) и не обязателен.
- Ревьюер не кодит: только чтение, проверки, вердикт (`review_verdict`; тесты — `test_verdict`).
  Approve без целого снимка или от того, кто стартовал кодером по карточке, отклоняется механически.
- После approve/тестов:
```bash
node scripts/flow.mjs tests  --card <id> --file tmp/tests-<id>.md --commit <sha>
node scripts/flow.mjs review --card <id> --commit <sha>
```
- Отклонено (block) → карточка обратно в In Progress тому же кодеру; пока идёт ревью, кодер ждёт.

## 7. Мерж, снос, тесты и пуш
- Принято → оркестратор мержит в `pool.branch` (`node scripts/integrate.mjs` / `node scripts/slice.mjs merge`);
  `integrate.mjs` не мержит при свежем красном CI на main (кроме `ci-red`).
- Итерация Done-карточки закрывается автоматически тиком (`auto_close_iterations`): строка
  метрики и мини-ретро собираются из фактов замера/test_run/git-объёма; ручной `iteration_close`
  нужен только как фолбэк для нестандартных случаев.
- При переводе карточки в Done сервис сам закрывает открытый замер и сносит worktree/lease
  (`worktree_cleanup_failed` в журнале, если дерево грязное); если срез закрыт вручную раньше —
  `worktree_remove`. Целевые тесты среза — в main сразу после merge.
- Тесты перед пушем (оркестратор): `npm run test` для `src/**`, полный `mvn test` для `backend/**`,
  при сомнении оба; числа — в карточку. Красный прогон — не пушим.
- Пуш: `"/d/Program Files/Git/cmd/git.exe" -C <repo> push origin main` (Git for Windows).
- **Пуш при красном CI запрещён** (16.12.2026): последний прогон по ветке красный (хоть один job не
  success: `failure`, `cancelled`, `timed_out`) → не пушим, все кодеры на `ci-red` фикс, накопленное
  заливаем вместе с фиксом. Статус — `node scripts/ci-status.mjs` → store (`ci_status`), `tmp/ci-status.json` — только legacy-экспорт.
- Карточка закрывается по локальной приёмке: принятый результат и запись итерации
  (`iteration-close`); пуша и зелёного CI для Done не ждём.
- Внешний блокер (нет пуша/CI) — явная локальная очередь `node scripts/lib/local-queue.mjs open --reason "…"`,
  выход по свежему зелёному CI — `close`; CI-резерв — `node scripts/lib/ci-reserve.mjs open|close|list`.
- Автоматика шагов — `scripts/slice.mjs` (`commit`, `finish`, `snapshot`, `review`, `merge`, `done`, `run`).

## 8. Закрытие итерации

Числа из store за окно — `metric_show`, хвост событий — `log_tail`.
```bash
node scripts/iteration-close.mjs --card <id> --t-code <мин> \
  --retro "что узнали, что сработало, что провалилось" \
  --observation "наблюдение по открытой гипотезе"
# или новая гипотеза:
# --new-hypothesis "…" --prediction "…"
```
Обязательны `t-code`, `t-review` (или `--review-na "<причина>"`), `files`, `lines`, `rounds`,
`gates`, `model`, `kind`; пропуск без причины — отказ до записей. Что можно — собирается само:
`--auto-scan` (files/lines из git по k-id), `tasks/reviews.jsonl` (t-review, rounds),
stage `gates` и последний `start` (gates, model), `e2e/flakes.json` (flakes). Нет этапов —
`--stages-na "<причина>"`: причина уходит в ретро строкой «Этапы не сняты: …».
Каждые 5 итераций требуется `--big-retro "…"`. В конце команда гоняет `guard --strict`
и не даёт закрыть итерацию при нарушениях. Теория из отчёта: `theories.mjs add/check/route/gate`
(подтверждённая без пути — красный guard).
Закрытие карточки считается только полным `guard --closing-card <id> --closing-iteration <номер>`
(его делает `iteration-close`); голый `--closing-card` — красный. Done закрывается по локальной
приёмке, без ожидания пуша и CI.

## 9. Завершение карточки
- Комментарий в карточку: что сделано, числа проверок, что не проверено (`card_comment`).
- Ревью пройдено → карточка в Done (локальная приёмка); затем файл задачи закрывается (`skills/close-task.md`:
  `git mv tasks/<имя>.md tasks/done/<YYYY-MM>/`), коммит доски и файла задачи — вместе с работой.
- В цикле среза коммит/пуш/мерж/закрытие карточки — штатная работа оркестратора (отдельного
  разрешения владельца не требуется); вне цикла среза коммит — только по прямой просьбе владельца.
- Файл задачи и доска коммитятся явными путями (никакого `git add -A`).

## 10. Стенд и данные
`node scripts/stand-lock.mjs release --owner <coder>`; после проверок на данных:
`node scripts/polygon.mjs --reset` → эталон (0 чеков, 0 отметок, 1 приём).
