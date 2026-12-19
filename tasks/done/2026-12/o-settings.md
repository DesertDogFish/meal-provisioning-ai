# Задача: settings к O.6 и experiments

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4763
Полный чек-лист: tasks/revise-v41.md, раздел «Аудит 2», блоки «store/settings.mjs vs O.6» и «experiments + effective-settings».

## Кратко
- settings.mjs к O.6: review.wipLimit, release.pushBy owner|orchestrator|auto, pool.slotSemantics, agents.stalePingMin, automation.leadCanChangeSettings, automation.errorBudget*, prev.waitRemindMin, рычаги §15, storage.eventsDays/measurementDays, experiments.calibrationWindow, storage.maxDbBytes с потолком, flow.types.needsImages, release.checks.when.
- experiments: flag_key в schema.sql и в createExperimentsRepository; effective-settings не пропускает без flagKey; arm = hash(cardId+expId)%2 (без cardType).

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/store/store.test.mjs scripts/lib/experiments/experiments.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
