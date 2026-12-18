# Задача: CHANGELOG плагина

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4939

## Что сделать
1. `skills/dsh-orchestrator/CHANGELOG.md`: формат Keep a Changelog.
   - 2.0.0 (2026-12-18): SQLite-store как единственный писатель, флоу-движок с пресетами и attention, flow-runner с receipt-идемпотентностью, сервисы (тик, спавн, integrate, live-status, backup/prune), GitProvider (github/manual), метрики и экспериментальная петля, панель (доска, карточка, метрики, журнал, настройки, Соул), token-auth, preset orchestrator.
   - Раздел «Миграция с 1.x»: мигратор доски и журналов с dry-run, backup, откат; что изменилось для CLI-пользователей.
2. Ссылки на SPEC и UI-SPEC в notes.
3. Проверить, что README ссылается на CHANGELOG.

## Файлы среза
файлы: skills/dsh-orchestrator/CHANGELOG.md skills/dsh-orchestrator/README.md tasks/plugin-changelog.md

## Проверки
- node skills/dsh-orchestrator/scripts/check.mjs
- node scripts/guard.mjs --strict

## Заметки

- 2026-12-18 (coder-3ah, k4939): `CHANGELOG.md` 2.0.0 в формате Keep a Changelog + SemVer
  (шапка со ссылками на форматы, `Unreleased`, Added/Changed/Removed, раздел «Миграция с 1.x»,
  «Ссылки»). Факты - из SPEC v4.1 (`tasks/orchestrator-plugin-epic.md`: §6-§17, Приложение M,
  §N.3), `ARCHITECTURE.md`, `README.md`, UI-SPEC (S1–S10) и файлов задач миграции
  (`tasks/migration-f.md`, `tasks/board-export-import.md`); ничего не додумано.
  - 2.0.0 покрывает: store (SQLite, единственный писатель, receipts, миграции + backup),
    доску (8 семантических колонок, Triage, режимы, статусы, эпики, Done/Archive), флоу
    (движок + flow-runner), панель (S1–S10), пул (count/maxWorkers/supportsImages, TTL,
    спавн сервисом), хостовые сервисы, метрики и экспериментальную петлю, token-auth/секреты,
    пресет «Оркестратор» и PTC-режим.
  - «Миграция с 1.x»: мигратор `scripts/migrate-to-store.mjs` (dry-run по умолчанию,
    `--apply`, `--json`), импорт доски/журналов/настроек, сверка N→N с откатом транзакции,
    идемпотентность через receipts; backup (`VACUUM INTO`, ежедневно 7 копий) и откат
    (до cutover - сайдкар, после - restore + старая панель); что изменилось для
    CLI-пользователей (`board_export`/`board_import`, `tasks/*.md` не источник правды);
    оговорки первого прогона.
- README: CHANGELOG добавлен в таблицу «Документация и спека» и в раздел «Версия»; ссылки на
  SPEC и UI-SPEC уже были в README и сохранены, в CHANGELOG добавлен раздел «Ссылки» на SPEC,
  UI-SPEC, UI-DATA-MODEL, ARCHITECTURE, docs/tools и INSTALL.
- Замечание: файл задачи отсутствовал в worktree (untracked-копия в главном checkout) -
  перенесён из главного checkout в ветку coder-3 и коммитится вместе со срезом
  (практика k4636/k4863).
- Проверки: `node skills/dsh-orchestrator/scripts/check.mjs` - 10 ok, 0 проблем, exit 0;
  `node scripts/guard.mjs --strict` - 37 проверок, до коммита 1 замечание доски
  (незакоммиченный файл задачи), снимается коммитом среза.
