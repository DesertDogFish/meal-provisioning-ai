# Задача: план установки плагина в профиль

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5027
Повод: STATUS (k4994) - пакета @local/dsh-orchestrator в профиле нет; установку делает владелец.

## Что сделать (без мутации профиля!)
1. Прочитать фактический профиль ~/.dsh/profiles/desktop (cordis.patch.yml, package.json, зависимости бандлов) и INSTALL.md в skills/dsh-orchestrator.
2. Составить пошаговый план: как собрать бандл (npm pack / путь), что прописать в cordis.patch.yml (строка плагина в пресет orchestrator), какие зависимости нужны, как проверить (dsh стартует, инструменты видны в сессии с пресетом).
3. Откат: как убрать (plugin_manager remove_bundle, git-версия cordis.patch.yml, backup).
4. Риски: конфликт версий DSH (engines.dsh 0.2.2-rc.5), клиентский бандл, порт data-интерфейса.
5. Отчёт docs/install-plan.md с командами и ожидаемым результатом - владелец запускает сам.
ПРОФИЛЬ НЕ МЕНЯТЬ: только чтение.

## Файлы среза
файлы: docs/install-plan.md tasks/install-plan.md

## Проверки
- Только чтение профиля (0 изменений): сверить git status профиля до/после, если он в git
- node scripts/guard.mjs --strict
