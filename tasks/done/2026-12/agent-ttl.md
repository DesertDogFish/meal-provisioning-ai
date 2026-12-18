# Задача: TTL агента (кодер/ревьюер) с пересозданием на спавне

Status: READY (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4603
Владелец 17.12: «надо чтобы была настройка жизни кодера или ревьюера. они не могут жить по дефолту больше 60 минут. касается только новых задач: проверяется на спавне новой карточки в агента. если прошло больше минут из настройки с момента создания - для новой карточки его прибить и пересоздать, можно в том же worktree, чтобы не плодить тонны worktree. worktree придётся почистить, залить туда новый код из основной ветки».

## Продуманное решение (согласовано с реалиями DSH)
- В DSH нет API «убить агента»: пересоздание = **не переиспользовать** старого агента, а спавнить нового с новым именем (`<agent>-<n+1>`), освободив lease.
- Worktree переиспользуется: `worktree sync <имя>` (merge pool.branch) + `worktree-lease release --owner <старый>` + `acquire --owner <новый> --card <id>`. Никаких новых каталогов на каждую карточку.
- Возраст агента = время от **первого start-замера** этого агента в `tasks/metrics-raw.jsonl` (надёжнее dispatch-файла: переживает рестарты). Если start-записей нет - считаем молодым.
- Настройка: `scripts/process-config.json → agents.maxSessionMinutes` (по умолчанию 60); `0`/отсутствие - дефолт.

## Что сделать
1. `scripts/lib/agent-lifecycle.mjs`: `agentAgeMinutes({agent, records, now})` → число или null; `shouldRecreate({ageMin, maxMinutes})` → bool (граница: ageMin >= maxMinutes); `nextAgentName(agent, existingNames)` → `<base>-<n+1>`.
2. `scripts/spawn-slice.mjs` (k4579): перед запуском новой карточки - если агент старше настройки: печатать «агент <имя> живёт N мин > M → пересоздание», release lease, `worktree sync`, новое имя, замер нового, dispatch нового; worktree тот же (`--worktree`), не плодить новые.
3. Ничего не делать для агента младше порога - имя не меняется.
4. Настройка в `process-config.json` + описание в `skills/orchestrator.md`.
5. Не ломать: при отсутствии worktree/lease - обычный путь; чужой lease другого владельца не снимать (отказ с причиной).
6. Тесты: `agent-lifecycle.test.mjs` (граница, отсутствие записей, nextAgentName) и кейс spawn-slice «старый агент → пересоздание в том же worktree».

## Файлы среза
файлы: scripts/lib/agent-lifecycle.mjs scripts/lib/agent-lifecycle.test.mjs scripts/spawn-slice.mjs scripts/process-config.json skills/orchestrator.md tasks/agent-ttl.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/agent-lifecycle.test.mjs scripts/spawn-slice.test.mjs (Git-bash в PATH)
- Проба: агент с искусственно старым start-замером → spawn-slice печатает пересоздание и берёт новое имя
- node scripts/guard.mjs --strict
