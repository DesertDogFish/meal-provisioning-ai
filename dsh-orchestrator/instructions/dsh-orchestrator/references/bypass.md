# Ручка «без обходов» (gates.forbidBypass)

Настройка `gates.forbidBypass` (bool, по умолчанию **false**) запрещает известные обходы
процесса: guard красит учтённый обход, инструменты и CLI отказывают в обходных путях и
называют штатную команду. При выключенной ручке поведение прежнее.

## Как включить и выключить

Только через реестр настроек store (`setting_show` / `setting_change`):

- включить (владелец или оркестратор по инструкции владельца):
  `setting_change({ key: "gates.forbidBypass", value: true })`;
- выключить может **только владелец** (`actor=user`): при включённой ручке lead/agent
  получают `BYPASS_FORBIDDEN` - ручку нельзя снять обходным путём;
- перенос между инсталляциями: `config_export` / `config_import` (ключ входит в
  `PROCESS_SETTING_KEYS`), значение по умолчанию - `DEFAULT_CONFIG.gates.forbidBypass = false`.

## Что проверяется

| Обход | Где отказ | Штатный путь |
|---|---|---|
| `reviews import` из `tasks/reviews.jsonl` (ручная строка журнала) | сервис `importReviews` и CLI | `review_verdict` / `review-record.mjs` с `--review-dir` и `--tests` |
| `setting_change` по `pool.models` (удаление/правка модели) | инструмент `setting_change` | `pool_change({ model, count })`; `count: 0` выключает модель, не удаляя запись |
| `setting_change` по `gates.forbidBypass = false` не владельцем | инструмент `setting_change` | решение владельца в его сессии |
| `journals import`, `theories import`, `ci-status import` из файла | CLI `dsh-orchestrator` | `iteration_close`, `theories check/add`, `ci_status` |
| `--no-verify` на коммите/пуше | **технически не запретить**: git не зовёт хук | починить причину красного guard/CI; обход обязан быть учтён в журнале |
| прямой SQL / ручной CLI в store | **технически не перекрыть** | только инструменты плагина; расхождения ловят guard, drift и аудит receipts |

## Учёт обходов (--no-verify и ручные пропуски)

Git не сообщает плагину, что коммит сделан с `--no-verify`: хук в этот момент не запускается.
Поэтому защита - явный учёт, а не мнимое «запрещено»:

- маркеры (`no-verify`, `обход`, `owner-ok`, `stages-na`, `force-reason`, `ownerApprovals`)
  пишутся в `tasks/retro-log.md`, `tasks/metrics-log.md`, `tasks/improvement-cycle.md`;
  поиск литеральный - слово «обход» считается в любом контексте, поэтому в ретро не пиши
  его про обычный цикл по массиву (иначе маркер живёт 5 итераций и красит guard);
- `node scripts/bypass-count.mjs [--window N] [--since N] [--json]` (или
  `dsh-orchestrator bypass`) считает маркеры по итерациям; exit 1 - маркер в последних
  5 итерациях;
- при `gates.forbidBypass=true` guard добавляет правило `обход` (секция `process`) с теми же
  попаданиями - красный, пока маркер держится в пороговом окне. Журналы читаются из
  **главного checkout**: копия в worktree не прячет обход. Включение ручки может сразу дать
  красный, если в последних 5 итерациях уже есть маркеры, - это и есть учёт, а не поломка;
- git-хуки (`hook_install`) запускают `guard --strict`, поэтому правило действует и на коммит,
  и на пуш; сам флаг `--no-verify` хук не отменяет.

## Диагностика

```bash
node scripts/bypass-count.mjs            # таблица маркеров и вердикт порога
node scripts/bypass-count.mjs --json     # машиночитаемо
node scripts/guard-api.mjs --strict      # guard целиком, правило «обход»
setting_show({ key: "gates.forbidBypass" })
```

## Что не меняется

- Ручка не редактирует журналы и не удаляет маркеры: обход убирается исправлением причины и
  новой записью ретро, а старые маркеры выходят из окна сами.
- Разрешения владельца (`ownerApprovals`) - отдельный механизм: при `ownerApprovals.enabled=false`
  цитата `--owner-ok` не принимается; `gates.forbidBypass` дополнительно запрещает такие
  маршруты как повседневные обходы.
- Реестр маршрутов и тексты отказов живут в `lib/process/bypass.mjs` - один владелец.
