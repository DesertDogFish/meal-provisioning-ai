# Режим оркестратора meal-provisioning (DSH agent preset)

Пресет «Оркестратор» для DeepSeek Harness: persona v2 (тонкий bootstrap) и плагин
режима `@local/dsh-orchestrator`, который даёт инструменты `card_*`, `flow_event`,
`setting_*`, `pool_*`, `release_*`, `spawn_request` и `soul_show`.

## Что это

- `cordis.patch.yml` - одна запись `@deepseek-ai/dsh-agent-preset` с `config.id: orchestrator`:
  стандартная композиция web-пресета + PTC-исполнитель + плагин режима `orchestrator-mode`.
- `package.json` - bundle-манифест (`@local/dsh-orchestrator-preset`, semver, `engines.dsh`,
  `dsh.compatibility`); `dsh.bundle.patch` указывает на пресет.
- `SKILL.md` + `references/` - содержимое режима как справочные инструкции проекта;
  устанавливаются в корни скиллов DSH (`.dsh/skills`, `~/.dsh/skills`).
- `INSTALL.md` - подробная установка, `scripts/check.mjs` - проверка структуры.

## Режим (persona v2)

- Работа - только инструментами плагина: доска и карточки `card_*`, переходы `flow_event`,
  настройки `setting_*`, пул и агенты `pool_*`, релизы `release_*`.
- Доску, пул и настройки оркестратор не трогает shell-ом и файлами: состояние - в БД плагина,
  скиллы проекта - справочные инструкции, а не источник состояния.
- Спавн потоков - `spawn_request`: решение принимает сервис по данным (очередь, лимиты, занятость).
- Настройки - только по явной команде владельца из чата с `ownerInstruction`; без неё
  инструмент отвечает `NEEDS_OWNER_INSTRUCTION`.
- Соул и вставки роли читаются `soul_show(role=orchestrator)` в начале работы и по команде
  «обнови Соул»; persona их не дублирует.
- Shell (pwsh/bash) - только для кода проекта, тестов и git вне доски.

## Установка

Через `plugin_manager` в DSH (нужен full access / approval):

```text
plugin_manager { action: "install_bundle", target: "<repo>/skills/dsh-orchestrator" }
```

Затем Settings → режимы → «Оркестратор» (или `selectedDefault` у `agent-preset-registry`).
Удаление - `plugin_manager { action: "remove_bundle", target: "@local/dsh-orchestrator-preset" }`.
Профиль владельца правится только через `plugin_manager`; ручная правка `cordis.patch.yml`
не рекомендуется.

## Совместимость

- `engines.dsh`: `0.2.2-rc.5`.
- `dsh.compatibility`: `dsh` - проверенный релиз, `dshReleases` - карта статусов релизов,
  `profiles` - web/desktop.
- Плагин режима `@local/dsh-orchestrator` ставится в профиль вместе с бандлом: без него
  строка `orchestrator-mode` в пресете не активируется.

## Версия

`2.0.0` - semver: major = несовместимая переделка режима (persona или контракт инструментов),
minor = новые инструменты/настройки совместимо, patch = тексты и фиксы.

## Скриншот

<!-- слот: docs/screenshots/orchestrator-mode.png - скрин панели режима в DSH -->
Скриншот панели режима добавляется в `docs/screenshots/orchestrator-mode.png`.
