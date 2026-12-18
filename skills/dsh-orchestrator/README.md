# Режим оркестратора meal-provisioning (DSH agent preset)

Версия 2.0.0 · пресет «Оркестратор» для DeepSeek Harness: persona v2 (тонкий bootstrap) и
плагин режима `@local/dsh-orchestrator`, который даёт инструменты `card_*`, `flow_event`,
`setting_*`, `pool_*`, `release_*`, `spawn_request` и `soul_show`.

## Что это

- `cordis.patch.yml` - одна запись `@deepseek-ai/dsh-agent-preset` с `config.id: orchestrator`:
  стандартная композиция web-пресета + PTC-исполнитель + плагин режима `orchestrator-mode`.
- `package.json` - bundle-манифест (`@local/dsh-orchestrator-preset`, semver, `engines.dsh`,
  `dsh.compatibility`); `dsh.bundle.patch` указывает на пресет.
- `SKILL.md` + `references/` - содержимое режима как справочные инструкции проекта;
  устанавливаются в корни скиллов DSH (`.dsh/skills`, `~/.dsh/skills`).
- `ARCHITECTURE.md` - архитектура плагина: слои, границы ответственности, данные,
  PTC-песочница, пресет и режим.
- `docs/tools.md` - карта инструментов (App K): имя, что делает, когда звать, права.
- `INSTALL.md` - подробная установка; `scripts/check.mjs` - проверка структуры канона.

## Быстрый старт

```bash
# 1. Проверить канон режима (ничего не пишет)
node skills/dsh-orchestrator/scripts/check.mjs

# 2. Поставить скил-содержимое в проектные скиллы DSH: сначала dry-run
node skills/dsh-orchestrator/scripts/check.mjs --install .dsh/skills/dsh-orchestrator --dry-run
node skills/dsh-orchestrator/scripts/check.mjs --install .dsh/skills/dsh-orchestrator
```

`--install` копирует `SKILL.md`, `references/`, `scripts/` и `INSTALL.md`; `ARCHITECTURE.md`
и `docs/` - документация канона в репозитории, в установленную копию не входят.

Дальше - bundle пресета в профиль через `plugin_manager` (ниже) и выбор режима в
Settings → режимы → «Оркестратор». Новая сессия с пресетом получает инструменты режима
сразу, клиентская панель приходит бандлом профиля.

## Установка через plugin_manager

Нужен full access / approval:

```text
plugin_manager { action: "install_bundle", target: "<repo>/skills/dsh-orchestrator" }
plugin_manager { action: "list_bundles" }   // бандл виден
plugin_manager { action: "remove_bundle", target: "@local/dsh-orchestrator-preset" }  // удаление
```

Профиль владельца правится только через `plugin_manager`; ручная правка `cordis.patch.yml`
профиля не рекомендуется. После установки режим выбирается в Settings → режимы
(или через `selectedDefault` у `agent-preset-registry`). Плагин режима
`@local/dsh-orchestrator` ставится в профиль вместе с бандлом: без него строка
`orchestrator-mode` в пресете не активируется.

## Режим (persona v2)

- Работа - только инструментами плагина: доска и карточки `card_*`, переходы `flow_event`,
  настройки `setting_*`, пул и агенты `pool_*`, релизы `release_*`.
- Доску, пул и настройки оркестратор не трогает shell-ом и файлами: состояние - в БД
  плагина, скиллы проекта - справочные инструкции, а не источник состояния.
- Спавн потоков - `spawn_request`: решение принимает сервис по данным (очередь, лимиты,
  занятость, TTL, бюджет ошибок), а не модель.
- Настройки - только по явной команде владельца из чата с `ownerInstruction`; без неё
  инструмент отвечает `NEEDS_OWNER_INSTRUCTION`.
- Соул и вставки роли читаются `soul_show(role=orchestrator)` в начале работы и по команде
  «обнови Соул»; persona их не дублирует.
- Shell (pwsh/bash) - только для кода проекта, тестов и git вне доски.

## Документация и спека

| Что | Где |
|---|---|
| SPEC плагина (v4.1: архитектура, данные, флоу, сервисы, инструменты, UI, декомпозиция) | `tasks/orchestrator-plugin-epic.md` |
| Архитектура плагина (этот режим) | `skills/dsh-orchestrator/ARCHITECTURE.md` |
| Карта инструментов App K | `skills/dsh-orchestrator/docs/tools.md` |
| История изменений (Keep a Changelog, SemVer) | `skills/dsh-orchestrator/CHANGELOG.md` |
| UI-SPEC панели (S1–S10) | `../meal-provisioning-notes/UI-SPEC.md` |
| UI-DATA-MODEL панели | `../meal-provisioning-notes/UI-DATA-MODEL.md` |
| Видение владельца, решения и ответы | `../meal-provisioning-notes/PROCESS-NOTES.md` |

Пути к notes - от корня этого репозитория: `meal-provisioning-notes` - соседний checkout.
При расхождении источников действует позднее решение владельца, зафиксированное в SPEC
(реестр §21), по виду - UI-SPEC, по данным панели - UI-DATA-MODEL.

## Совместимость

- `engines.dsh`: `0.2.2-rc.5`.
- `dsh.compatibility`: `dsh` - проверенный релиз, `dshReleases` - карта статусов релизов,
  `profiles` - web/desktop.

## Версия

`2.0.0` - semver: major = несовместимая переделка режима (persona или контракт
инструментов), minor = новые инструменты/настройки совместимо, patch = тексты и фиксы.
Единственный источник версии - `package.json`; история изменений и миграция с 1.x -
`CHANGELOG.md`.

## Скриншот

<!-- слот: docs/screenshots/orchestrator-mode.png - скрин панели режима в DSH -->
Скриншот панели режима добавляется в `docs/screenshots/orchestrator-mode.png`.
