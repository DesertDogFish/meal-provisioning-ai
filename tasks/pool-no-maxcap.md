# Задача: убрать MAX_POOL над суммой maxWorkers

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4691
Владелец 17.12: «MAX_POOL отменён, у нас будет модель-кол-во, из этих пар макс пул и посчитаем»; затем: «код не спорит с решением - ты закодил говно, которое я не просил».

## Проблема
В k4670 влито `pool.size = min(MAX_POOL, сумма maxWorkers)` и MAX_POOL = 3 остался. Это ограничивает пул владельца: «A 3, B 1, C 3» = 7 кодеров не влезает.

## Что сделать
1. `scripts/lib/coder-pool.mjs`: `poolSizeOf` (или аналог) = сумма `maxWorkers` без `min(MAX_POOL, …)`; MAX_POOL оставить только как верхнюю sanity-границу валидации конфига (или убрать совсем, если не нужен) - с комментарием, почему.
2. Если сумма 0 или пуст состав - дефолт 1.
3. Предупреждение (не отказ) при большой сумме (> числа, заданного `agents.maxWorkersWarn`, дефолт 12): «ресурсы машины».
4. Тесты: сумма 7 при 3 моделях → 7; maxWorkers 0 → только ревью (не входит в WIP кодеров); пустой конфиг → 1; предупреждение при 13.
5. Обновить `docs/worker-distribution.md` и ретро-примечание, что прежнее min(MAX_POOL) было ошибкой.

## Файлы среза
файлы: scripts/lib/coder-pool.mjs scripts/coder-pool.test.mjs docs/worker-distribution.md tasks/pool-no-maxcap.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/coder-pool.test.mjs (Git-bash в PATH)
- node scripts/process-settings.mjs --key pool.size
- node scripts/guard.mjs --strict

## Заметки
### 17.12.2026 · coder-2l · k4691 · реализация
- `poolSizeOf(modelUnits)` = сумма `maxWorkers` без `min(MAX_POOL, …)`; пустой состав или сумма 0 → 1.
- `maxWorkers` больше не валидируется сверху `MAX_POOL`: целое `>= 0`. Большая сумма - `warnings` (порог `agents.maxWorkersWarn`, дефолт 12, читается из process-config), не отказ.
- `MAX_POOL` оставлен экспортом только ради `process-settings.mjs` (строка `pool.maxSize`) - файл вне среза; удалить отдельной правкой.
- Ретро-примечание: прежнее `min(MAX_POOL, сумма maxWorkers)` из k4670 было ошибкой - код урезал объявленный состав владельца (7 → 3) и спорил с его решением «предел задаю числами».
