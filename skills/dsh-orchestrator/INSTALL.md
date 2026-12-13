# Установка режима оркестратора

Режим = **DSH agent preset** «Оркестратор» (`cordis.patch.yml` + `package.json` в этом каталоге)
плюс **содержимое режима** — скил `dsh-orchestrator` (`SKILL.md` + `references/`), который пресет
подхватывает из штатных корней скилов DSH.

## Механизм (проверено по установке 13.12.2026)
- Сервис `agentPresets` (`@deepseek-ai/dsh-agent-preset-registry`): `resolve(id)`, `mount(ctx, id)`,
  `select(agent, id)`, `presetForSession(session)`. Конфиг реестра: `default` (дефолт развёртывания)
  и `selectedDefault` (выбор пользователя из Settings, volatile).
- Пресет объявляется обычной Cordis-записью `@deepseek-ai/dsh-agent-preset` с
  `config.id/name/description/order/plugins`. Сессия хранит выбор в логе событием
  `agent-preset/selected` и проекцией `agentPreset`.
- Пресеты не редактируются на месте: их приносит bundle-патч, установленный в профиль
  (`~/.dsh/profiles/desktop/cordis.patch.yml` + `node_modules` профиля).
- Скилы DSH ищет в `<project>/.dsh/skills` (100), `<project>/.agents/skills` (200),
  `customSkillDirs` (300), `~/.dsh/skills` (400), `~/.agents/skills` (500); глубина — 1.

## Быстрая проверка
```bash
node skills/dsh-orchestrator/scripts/check.mjs
```
Проверяет frontmatter, 12 практик со статусами, структуру пресета и `dsh.bundle.patch`. Ничего не пишет.

## Шаг 1. Скил-содержимое (проектная установка, без пользовательских каталогов)
Из корня рабочего чекаута:
```bash
node skills/dsh-orchestrator/scripts/check.mjs --install .dsh/skills/dsh-orchestrator --dry-run
node skills/dsh-orchestrator/scripts/check.mjs --install .dsh/skills/dsh-orchestrator
```
После этого скил виден всем DSH-сессиям этого проекта без правки конфигурации
(`.dsh/skills/` в `.gitignore`; канон коммитится в `skills/dsh-orchestrator/`).
В сессии: `dsh-orchestrator` в каталоге скилов и `/dsh-orchestrator`.

Для всех проектов сразу (меняет `~/.dsh`, только с разрешения владельца):
```bash
node skills/dsh-orchestrator/scripts/check.mjs --install ~/.dsh/skills/dsh-orchestrator --dry-run
```

## Шаг 2. Пресет «Оркестратор» (носитель режима)
Через `plugin_manager` в DSH (нужен Full access/approval):
```text
plugin_manager { action: "install_bundle", target: "<repo>/skills/dsh-orchestrator" }
```
Затем в Settings → режимы выбрать «Оркестратор» (или выставить `selectedDefault` у
`agent-preset-registry`). Проверка: `plugin_manager` `list_bundles` показывает бандл,
`list_plugins` — строку `preset-orchestrator` без ошибки активации.

Без `plugin_manager` пресет не ставится (ручная правка профиля не рекомендуется).
**Пресет не установлен этим изменением:** кодовая правка и установка в профиль разделены.
