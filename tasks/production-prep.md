# Задача: подготовка производства - maxWorkers и tmp-clean

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4670
Владелец 17.12: «запусти там, если есть что для подготовки, только подумай хорошенько». C1-путь.

Обе вещи нужны и в будущем плагине (не подпорка legacy): пул и чистота tmp остаются.

## 1. maxWorkers по моделям (правило k4662)
- `scripts/process-config.json → pool.models[]`: добавить `maxWorkers` (0..MAX_POOL, дефолт = count); `0` = модель только для ревью.
- `scripts/lib/coder-pool.mjs`: WIP кодеров = сумма `maxWorkers` (вместо суммы count), занятость по модели учитывает maxWorkers; `count` остаётся штуками модели (кодер+ревьюер).
- `scripts/process-settings.mjs`: реестр отдаёт `pool.maxWorkers` с источником.
- Тесты: модель с maxWorkers 0 не спавнит кодера; сумма WIP; дефолт = count.

## 2. tmp-clean с TTL (гигиена флоу)
- `scripts/tmp-clean.mjs [--dry-run] [--all] [--hours N]`: удаляет из `tmp/` файлы старше N часов (дефолт 24), кроме зарезервированных (в открытом замере/активном dispatch - проверять по mtime и по dispatch-файлам).
- Вызов из `spawn-slice`/начала оркестраторской сессии (или отдельной командой) - без риска удалить нужное.
- `guard`: предупреждение «tmp больше N МБ / есть файлы старше суток».
- Тесты: старое удаляется, свежее и зарезервированное остаётся, dry-run ничего не удаляет.

## Файлы среза
файлы: scripts/process-config.json scripts/coder-pool.mjs scripts/coder-pool.test.mjs scripts/lib/process-settings.mjs scripts/tmp-clean.mjs scripts/tmp-clean.test.mjs scripts/guard.mjs scripts/spawn-slice.mjs docs/practices.md tasks/production-prep.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/coder-pool.test.mjs scripts/tmp-clean.test.mjs (Git-bash в PATH)
- node scripts/process-settings.mjs --key pool.maxWorkers
- node scripts/tmp-clean.mjs --dry-run
- node scripts/guard.mjs --strict
