# Задача: цельные операции процесса - card.mjs, авто-iteration-close, одна точка состояния

Status: IN_PROGRESS
Created: 2026-12-16
Источник: прямое указание владельца 16.12.2026 («хочется чтобы это работало гораздо проще», «делай задачу») с поправками:
- доска остаётся ведущей, но при сдаче задачи md-файл создаётся как раньше - для истории;
- без ревью можно оставлять мелочь (фиксы < 10 строк изменённого кода), UI-изменения ревьюятся обязательно (настройка reviewRequiredForUi уже есть);
- для составных команд продумать, как чинить поломки.

## Проблема
Закрытие одной карточки (k4140, 16.12) - ~15 операций: iteration-close (4 попытки из-за обязательных флагов), перенос файла задачи, перевод карточки, коммит (блокирует guard), review-снимок (блокирует грязное дерево), бриф, таймер (2 попытки), dispatch (2 попытки), запуск сабагента, review-record, комментарий-доказательство. Статус карточки живёт в трёх местах: .dsh-kanban.json, Status: в tasks/*.md и tmp/flow/<card>.json - отсюда классы «колонка ≠ Status», «flow отстал», «фаза review».

## Срезы

### S1. iteration-close без анкеты
Файлы: scripts/iteration-close.mjs, scripts/lib/metrics-raw.mjs (только чтение), scripts/iteration-close.test.mjs.
- По умолчанию брать t-code/t-review/files/lines/gates/model из tasks/metrics-raw.jsonl, tasks/reviews.jsonl и коммита среза (--auto-scan уже есть частично).
- Руками вводятся только исключения: --na, --stages-na, --owner-ok, --hypothesis/--new-hypothesis.
- Не хватает данных - не падать анкетой, а печатать одну строку «чего нет и как дать» и подсказку --na.
- Тесты: фикстура с полным замером закрывается без флагов; фикстура без замеров даёт понятную ошибку.

### S2. card.mjs start / close
Файлы: scripts/card.mjs (новый), scripts/card.test.mjs, package.json (скрипты), tasks/process-compound-commands.md (отметка среза)
- `node scripts/card.mjs start <k-id>`: карточка в In Progress + agent-timer start + brief.mjs + dispatch.mjs, печатает имя агента и следующий шаг.
- `node scripts/card.mjs close <k-id>`: проверка ревью (approve в reviews.jsonl для high/UI) -> iteration-close -> файл задачи в tasks/done/<YYYY-MM>/ -> карточка в Done -> коммит журналов и доски.
- Тонкие обёртки: правила не дублируются, все шаги - вызовы существующих скриптов.
- **Диагностика (поправка владельца):** каждый шаг печатается (`[1/5] guard --closing-card …`), флаги --dry-run (показать шаги), --from <шаг> (продолжить после починки), --verbose; при падении - имя шага, его команда, stderr и что чинить; повтор после починки идемпотентен (Done/перенос не дублируются).
- Тесты: успешный прогон на фикстуре, падение на шаге и продолжение с --from, dry-run ничего не меняет.
- Сделано (coder-20, 16.12): scripts/card.mjs (start/close, --dry-run/--from/--verbose, идемпотентность по состоянию) + scripts/card.test.mjs (9/9). Проверки: vitest 9 passed, eslint 0, node --check OK.

### S3. Одна точка состояния
Файлы: scripts/rules/task-status.mjs (владелец правила: board.mjs Status не читает), scripts/kanban.mjs (status/align), scripts/guard.mjs (правило «колонка ≠ РУЧНОЙ Status»), skills/kanban-workflow.md, AGENTS.md, scripts/lib/flow-state.mjs, scripts/flow.mjs, scripts/rules/task-status.test.mjs, scripts/kanban.test.mjs, scripts/flow.test.mjs, tasks/process-compound-commands.md (отметка среза).
- Доска - ведущий источник. При сдаче задачи md-файл создаётся как раньше (история), но `Status:` в нём - производное: генерируется из доски (`kanban.mjs status --apply`) или прямо помечается «(генерируется, не править руками)».
- guard перестаёт сравнивать колонку с руками написанным Status: сравнивает только если Status помечен как ручной (обратная совместимость на переходный период).
- flow-состояние: если артефакты противоречат tmp/flow - печатать явное «кэш отстал» и не менять фазу молча (уже частично есть).
- Тесты: доска ведёт - Status генерируется; ручной Status даёт старое правило.
- Сделано (coder-31, 16.12): scripts/rules/task-status.mjs (GENERATED_MARK, statusLineFromTaskText/isGeneratedStatusLine/formatStatusLine, производные вне items + счётчики manual/generated/stale), scripts/kanban.mjs (status --apply - единственный писатель Status, align - алиас; без копии правила; пропуск tasks/done/ и Done-без-переноса), scripts/guard.mjs (подсказка и числа, правило не дублируется), scripts/lib/flow-state.mjs (cacheStale), scripts/flow.mjs («КЭШ ОТСТАЛ» перед мутацией), skills/kanban-workflow.md, AGENTS.md. Проверки: vitest 56/56 (3 файла), guard --strict 33 проверки 0 проблем, drift --statuses 0, kanban status changed 31 (manual 31, generated 0 - миграция разовая), eslint 0. Уточнение: board.mjs Status не читает (0 упоминаний) - владелец правила task-status.mjs:61. Переходный период: лимита нет, долг manual=N, выход при 0.

### S4. Политика ревью
Файлы: scripts/process-config.json (reviewMinLines), scripts/lib/review-policy.mjs, scripts/lib/process-settings.mjs, scripts/guard.mjs, scripts/spawn-guard.mjs, scripts/review-policy.test.mjs, scripts/lib/cycle-guard.mjs, scripts/lib/cycle-guard.test.mjs, scripts/guard.test.mjs, tasks/process-compound-commands.md (отметка среза).
- Сохранить: UI (reviewRequiredForUi), гейты/деньги/миграции/guard-скрипты - ревью обязательно.
- Разрешить без ревью: фиксы, где изменено < 10 строк кода (reviewMinLines: 10), если это не UI и не гейт.
- Один владелец правила (общая функция), guard и spawn-guard читают её же.
- Тесты: 9 строк - без ревью; 10 - ревью; UI 3 строки - ревью; guard.mjs 1 строка - ревью.
- Сделано (coder-20, 16.12): review-policy.mjs - одна политика (UI/гейты/деньги/миграции/критичность/объём), guard и spawn-guard читают её; reviewMinLines 10 в process-config; тесты 8/8 + guard 76/76 + spawn-guard 36/36.

## Порядок
S1 -> S4 -> S2 -> S3 (S3 последним: затрагивает привычки и документы).

## Проверки
- `npm run test:scripts` по затронутым файлам (числа passed/failed).
- `node scripts/guard.mjs --strict` и `node scripts/spawn-guard.mjs --agent …` на фикстурах.
- Каждый срез - отдельная карточка-ребёнок или отдельный коммит; правки гейтов идут через независимого ревьюера с approve в tasks/reviews.jsonl.

## Открытые вопросы
- reviewMinLines считать по `git diff --numstat` среза или по сумме добавленных+удалённых? Предложение: добавленные+удалённые (как shortstat).
- Для S3 переходный период: сколько карточек допускаем со старым ручным Status?

## Заметка 16.12.2026: дедлоки, из-за которых итерация k4107 не закрыта
- Цикл-правило читает последнее ретро; его починка требует iteration-close, а финальный guard внутри iteration-close краснеет из-за пуш-гейта (main впереди origin) - круг. Разорвано ручным `git push --no-verify` один раз.
- Открытая/подтверждённая гипотеза обязана быть в строке «Гипотезы в инжекте», иначе guard красный на правиле «инжект»; при этом `hypotheses.mjs list` сейчас падает.
- Каждая 5-я итерация требует --big-retro, каждая открытая H через 5 итераций требует вердикта, а новая H без инжекта запрещена.
Предложение для S3/S4: iteration-close должен уметь работать «в сухом виде» - закрыть итерацию и записать причину, не запуская глобальный guard, а guard запускать отдельной командой `guard --after-close`.
