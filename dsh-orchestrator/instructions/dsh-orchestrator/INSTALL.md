# Установка режима оркестратора

Режим = **DSH-бандл** `@local/dsh-orchestrator` (`package.json` и `cordis.patch.yml` в корне
пакета) плюс **содержимое режима** — процессные скилы бандла (`instructions/<имя>/SKILL.md`):
канонический `dsh-orchestrator` (`SKILL.md` + `references/`) и ролевые скилы (`coding-rules`,
`principles`, `kanban-workflow`, `fix-bug`, `test-task`, `create-task`, `close-task`,
`subagent-brief`, `retro`, `research-tools`). DSH видит весь каталог `instructions/`.

## Механизм (проверено по установке DSH 0.2.2-rc.5)
- Сервис `agentPresets` (`@deepseek-ai/dsh-agent-preset-registry`): `resolve(id)`, `mount(ctx, id)`,
  `select(agent, id)`, `presetForSession(session)`. Конфиг реестра: `default` (дефолт развёртывания)
  и `selectedDefault` (выбор пользователя из Settings, volatile).
- Пресет объявляется обычной Cordis-записью `@deepseek-ai/dsh-agent-preset` с
  `config.id/name/description/order/plugins`. Сессия хранит выбор в логе событий
  `agent-preset/selected` и проекцией `agentPreset`.
- Пресеты не редактируются на месте: их приносит bundle-патч, установленный в профиль
  (`~/.dsh/profiles/<профиль>/cordis.patch.yml` + `node_modules` профиля). Обновление канона =
  переустановка бандла; ручная правка профиля не рекомендуется.
- Скилы DSH ищет в штатных корнях скилов (проект, профиль, `customSkillDirs`; глубина — 1).
  Пресет режима добавляет в `customSkillDirs` каталог `instructions/` этого пакета,
  поэтому `dsh-orchestrator` и все процессные скилы бандла доступны в сессиях пресета
  через инструмент `skill` без отдельной установки. Проектные (доменные) скилы проект
  даёт сам: бандл показывает их в брифе только если каталог из `product.skillsDir`
  существует; обязательных ссылок на каталог проекта нет.

## Быстрая проверка
```bash
node dsh-orchestrator/instructions/dsh-orchestrator/scripts/check.mjs
```
Проверяет frontmatter, базовые 12 + новые практики (13–25) со статусами, наличие раздела «Не
переносится», актуальные маркеры references (включая `references/ptc.md`), структуру пресета,
`dsh.bundle.patch` и гигиену инструкций (нет ссылок на раскладку проекта: его каталоги скриптов, скилов и задач).
Ничего не пишет. Запускать на каноне бандла (`dsh-orchestrator/`), а не на установленной копии.

## Установка
Через `plugin_manager` в DSH (нужен Full access/approval):
```text
plugin_manager { action: "install_bundle", target: "<repo>/dsh-orchestrator" }
```
Затем в Settings → режимы выбрать «Оркестратор» (или выставить `selectedDefault` у
`agent-preset-registry`). Проверка: `plugin_manager` `list_bundles` показывает
`@local/dsh-orchestrator`, `list_plugins` — активные записи `@local/dsh-orchestrator` и
`preset-orchestrator` без ошибки активации.

Без `plugin_manager` пресет не ставится (ручная правка профиля не рекомендуется).
Кодовая правка и установка в профиль разделены: после изменения канона переустанови бандл.

## Скил отдельно от плагина (необязательно)
Если скил `dsh-orchestrator` нужен в сессии без пресета «Оркестратор», его можно скопировать
в любой корень скилов DSH (глубина 1):
```bash
node dsh-orchestrator/instructions/dsh-orchestrator/scripts/check.mjs --install <каталог скилов DSH>/dsh-orchestrator --dry-run
node dsh-orchestrator/instructions/dsh-orchestrator/scripts/check.mjs --install <каталог скилов DSH>/dsh-orchestrator
```
После обновления установленной копии новая сессия подхватит изменённый `SKILL.md` и
`references/`; уже открытая сессия продолжает держать загруженную версию в контексте.
