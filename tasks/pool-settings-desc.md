# Задача: описания пула в process-settings

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4699
Хвост от k4691: код пула починен, но `scripts/process-settings.mjs` печатает старые описания.

## Что сделать
1. Описание `pool.size`: было «min(MAX_POOL, сумма maxWorkers)» → «сумма maxWorkers по моделям (предел задаёт владелец настройкой, потолка платформы нет)».
2. `pool.maxSize`: убрать «потолок платформы» или переименовать в честное «сумма maxWorkers».
3. Если MAX_POOL остался в коде только для реестра - убрать и оттуда (одна точка правды).
4. Тест: `node scripts/process-settings.mjs --key pool.size` печатает новое описание и значение 3 при текущем конфиге.

## Файлы среза
файлы: scripts/process-settings.mjs scripts/lib/process-settings.mjs scripts/process-settings.test.mjs scripts/coder-pool.mjs docs/worker-distribution.md tasks/pool-settings-desc.md

## Проверки
- node scripts/process-settings.mjs --key pool.size
- npx vitest run --config vitest.scripts.config.ts scripts/process-settings.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
