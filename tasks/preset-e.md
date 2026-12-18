# Задача: E - preset режима оркестратора и упаковка

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-18
Карточка: k4844
Источник: tasks/orchestrator-plugin-epic.md §5.2 и §18 (срез E), Приложение L.1/L.8.

## Что сделать
1. Описание пресета orchestrator (файл конфигурации в dsh-orchestrator): плагин в plugins, persona v2 - тонкий bootstrap: работать только инструментами плагина (card_*, flow_event, setting_*, pool_*, release_*), доску/пул/настройки не трогать shell-ом; спавн просить через spawn_request (решает сервис); настройки менять только по явной команде владельца с ownerInstruction; Соул читать через soul_show в начале и по команде «обнови Соул»; shell - только для кода проекта, тестов и git вне доски.
2. Убрать из persona старые отсылки (process-config.json как источник пула, review-checkout, ручные CLI-цепочки).
3. README плагина: что это, установка (plugin_manager install_bundle), совместимость engines.dsh, режим, скриншот-слот.
4. Версия semver в package.json и dsh.compatibility.
5. Проверка: описание пресета проходит валидацию DSH (если есть), а diff в cordis.patch.yml профиля - только строка плагина в пресет (без слома остального).

## Файлы среза
файлы: skills/dsh-orchestrator/package.json skills/dsh-orchestrator/cordis.patch.yml skills/dsh-orchestrator/README.md tasks/preset-e.md

## Проверки
- node scripts/guard.mjs --strict
- Валидация пресета (если доступна в профиле)

## Результат (2026-12-18, coder-2v)

- Сверка путей среза: каталога `dsh-orchestrator/` нет ни в одном checkout; канон пакета - `skills/dsh-orchestrator/`
  (INSTALL.md, tasks/done/2026-12/dsh-orchestrator-mode.md:73-76). Правки сделаны в каноне:
  `skills/dsh-orchestrator/{cordis.patch.yml,package.json,README.md}`.
- `cordis.patch.yml`: persona v2 - тонкий bootstrap (card_*, flow_event, setting_*, pool_*, release_*;
  spawn_request вместо ручного спавна; ownerInstruction для настроек; soul_show(role=orchestrator));
  убраны process-config.json/process-settings.mjs, review-checkout, ручные CLI-цепочки и PTC-абзац;
  в `plugins` добавлена последняя запись `orchestrator-mode` → `@local/dsh-orchestrator`.
- `package.json`: 2.0.0, `engines.dsh` и `dsh.compatibility` (0.2.2-rc.5, profiles web/desktop), `files`.
- `README.md` (новый): что это, установка `plugin_manager install_bundle`, совместимость, режим, semver, слот скриншота.
- Профиль владельца НЕ мутировался (0 записей в ~/.dsh).
- Проверки: validate-k4844.py PASS (профиль vs пресет: +1 запись плагина, 0 иных изменений кроме persona);
  `node skills/dsh-orchestrator/scripts/check.mjs` exit 0 (10 ok); `node scripts/guard.mjs --strict` exit 0 (40 проверок).
- Не проверял: установку в профиль и живую сессию с пресетом (запрещено заданием), скриншот (слот).
