# Задача: бандл плагина

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k5035
Повод: план установки (k5027) - пакета @local/dsh-orchestrator нет; первый шаг - собрать бандл.

## Что сделать
1. Определить канон каталога плагина (сейчас skills/dsh-orchestrator/ - только конфиг и скрипты; хост-код плагина ещё не создан): создать `dsh-orchestrator/` с `package.json`:
   - `name: @local/dsh-orchestrator`, `version: 2.0.0`, `main: index.js`, `exports: { ".": "./index.js", "./client": "./client.js" }`, `files`, `engines.dsh: 0.2.2-rc.5`, `dsh.client.platform: web`;
   - заглушка `index.js` (экспорт apply) и `client.js` (пустой бандл) чтобы пакет валидировался.
2. `npm pack` - tarball собирается, `tar -tzf` показывает нужные файлы.
3. НЕ устанавливать в профиль (это делает владелец).
4. Записать в docs/install-plan.md уточнение (если путь иначе).
5. Тест/проверка: скрипт `node --check` на index.js/client.js, npm pack exit 0.

## Файлы среза
файлы: dsh-orchestrator/package.json dsh-orchestrator/index.js dsh-orchestrator/client.js tasks/plugin-bundle.md

## Проверки
- npm pack (в dsh-orchestrator) exit 0
- node --check index.js; node --check client.js
- node scripts/guard.mjs --strict
