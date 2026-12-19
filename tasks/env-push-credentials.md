# Задача: пуш в origin невозможен - нет credential helper/токена в среде

Status: TRIAGE (генерируется, не править руками)
Created: 2026-12-15
Карточка: k3989

## Проблема
15.12.2026, оркестратор: `git push origin main` падает:
`git: 'credential-manager' is not a git command` + `could not read Username for 'https://github.com'`.
Диагностика: `credential.helper=manager` в конфиге, но бинарника `git-credential-manager` нет в PATH и в Git for Windows;
`~/.git-credentials` нет; `GH_TOKEN`/`GITHUB_TOKEN` нет в окружении и .env; `gh` не установлен; SSH-ключей нет.
В Windows Credential Manager креды для github сохранены, но без helper их не использует git.
Следствие: локальный main впереди origin на 14 коммитов; Done-гейт (`guard --closing-card`) требует approve-коммит в origin и зелёный CI - карточки в Review не закрываются.

## Что сделать
1. Владелец решает, как вернуть штатный пуш: установить git-credential-manager, дать токен или пушить вручную.
2. После пуша - пересобрать `node scripts/ci-status.mjs` и закрыть Review-карточки по флоу.

## Проверки
- `git push origin main` без ошибок кредов
- `git log --oneline origin/main..main | wc -l` -> 0
