# Задача: release-сервис

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4798
Источник: tasks/orchestrator-plugin-epic.md §12 и Приложение D, §7 (store API).

## Что сделать
1. `scripts/lib/store/releases.mjs`: create, get, list, addCards, block/unblock, setStatus, checks (add run), scopeLocked(releaseId), active() (один активный релиз).
2. `scripts/lib/tools/releases.mjs`: инструменты release_create, release_scope, release_checks, release_push (confirm), release_block, release_show - поверх репозитория и GitProvider (git-provider передаётся адаптером, без прямого git).
3. Права: агент не может release_*; оркестратор - по настройке release.pushBy; владелец - всегда.
4. Тесты: полный уголок scope lock → checks → push → PR → merge на фейковом провайдере; второй активный релиз блокируется для релиза; confirm обязателен.

## Файлы среза
файлы: scripts/lib/store/releases.mjs scripts/lib/tools/releases.mjs scripts/lib/tools/releases.test.mjs tasks/release-service.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/tools/releases.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict

## Результат среза (k4798, coder-3u)
- `scripts/lib/store/releases.mjs` - релизный репозиторий поверх `openStore` (SQL остаётся у `cards.mjs`): create/get/list/update, setStatus, block/unblock, addCards (карточка другого релиза - отказ), cards, checks/addCheckRun, scopeLocked, active(exceptId), lockScope.
- `scripts/lib/tools/releases.mjs` - release_create/scope/checks/push/block/show: права (агент - отказ всегда; оркестратор-пуш - по `release.pushBy`; владелец - всегда), confirm на push, второй активный релиз блокируется, пуш/ПР/CI/мерж через адаптеры (`pushBranch` + GitProvider), проверки через `runChecks`, события release_created/release_add/release_block/push/pr_created/pr_merged/gate_run/gate_failed/ci_red/pr_ci_red.
- `scripts/lib/tools/releases.test.mjs` - 25 тестов: полный уголок scope lock -> checks -> push -> PR -> merge на фейковом провайдере, второй активный релиз, confirm, права, красный CI ветки и ПР, блокировка.

Числа: 25/25 своих тестов; 172/172 вместе с cards/store/provider; вся scripts-сюита - 126 файлов, 1874 passed / 2 skipped, exit 0; guard --strict - 39 проверок, exit 0; eslint по трём файлам чистый; typecheck-scope не применим (нет .ts/.tsx).
Отчёт: tmp/report-k4798.md (копия в tmp главного checkout).

Хвост (кандидаты в карточки): index.mjs отдаёт releases (тогда releases.mjs перейдёт на сигнатуру db); release_unblock/release_cancel; command receipts для мутаций; перенос карточек релиза в Done после мержа; расширение скоупа по эпику (§12.2).
