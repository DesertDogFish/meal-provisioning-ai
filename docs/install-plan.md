# План установки режима «Оркестратор» в профиль DSH desktop

Снято: 2026-12-18 · карточка k5027 · профиль `C:\Users\Oleg\.dsh\profiles\desktop` ·
DSH 0.2.2-rc.5. Документ описывает установку; профиль не менялся (только чтение).

## 1. Фактическое состояние

| Что | Факт | Чем проверено |
|---|---|---|
| DSH | 0.2.2-rc.5 | `dsh.cmd --version` |
| Пресет `orchestrator` | вставлен напрямую в `cordis.patch.yml` профиля, строки 430–593 | чтение файла |
| Строка `orchestrator-mode` → `@local/dsh-orchestrator` | отсутствует | в профиле 0 вхождений; в каноне `skills/dsh-orchestrator/cordis.patch.yml` — последняя запись `plugins` |
| Пакет `@local/dsh-orchestrator` | не установлен и отсутствует на диске | `package.json` профиля (25 зависимостей), `pnpm-lock.yaml`, `node_modules/@local` (только `dsh-lan-access`), поиск по `~/.dsh` и `D:\Study\Code` — 0 совпадений |
| Бандл `@local/dsh-orchestrator-preset` | не установлен | `plugin_manager list_bundles` (49 бандлов) |
| Скил `dsh-orchestrator` | установлен глобально | `C:\Users\Oleg\.dsh\skills\dsh-orchestrator` |
| Профиль в git | нет | `git -C <профиль> rev-parse` → `not a git repository` |
| Store БД проекта | `.dsh/orchestrator.db`, `user_version=4`, 30 карточек, 114 событий, 15 таблиц, 241 664 Б | read-only запрос `node:sqlite` |
| `selectedDefault` реестра пресетов | `ops-ptc` | `cordis.patch.yml:428` |

Профильный пресет содержит 34 записи `plugins`; в каноне — 35. Единственная недостающая:
`orchestrator-mode -> @local/dsh-orchestrator`. Остальные записи совпадают по id и имени.

**Вывод:** установка в один шаг невозможна. Главный блокер — пакет
`@local/dsh-orchestrator`: его исходников/сборки нет ни в одном checkout на этой машине.
Строку `orchestrator-mode` без пакета добавлять нельзя: пресет станет неактивным
(ошибка разрешения модуля), и сессия «Оркестратор» не соберётся.

## 2. Что устанавливается

1. **Host-плагин `@local/dsh-orchestrator`** (по Приложению L.1 спеки
   `tasks/orchestrator-plugin-epic.md`): `index.js` (инструменты `card_*`, `flow_event`,
   `setting_*`, `pool_*`, `release_*`, `spawn_request`, `soul_show`, сервисы и store),
   `client.js` (панель), `cordis.patch.yml`, локали, иконка. Это и есть «плагин».
2. **Бандл пресета `@local/dsh-orchestrator-preset`** — канон в
   `skills/dsh-orchestrator/` (`cordis.patch.yml` + `package.json`).
3. **Содержимое режима** (скил `dsh-orchestrator` + `references/`) — уже стоит в
   `~/.dsh/skills`; обновляется отдельно через `scripts/check.mjs --install`.
4. **Зависимости:** DSH 0.2.2-rc.5 (совпадает с `engines.dsh`), pnpm от лаунчера DSH,
   собственные зависимости плагина (ставит `plugin_manager`), при необходимости
   `ORCH_SECRET_KEY` для шифрования `secret.*`. У пакета пресета зависимостей нет.

## 3. Предусловия

- [ ] Full access в DSH: `plugin_manager` без него требует approval на каждый вызов.
- [ ] Исходники/артефакт `@local/dsh-orchestrator` доступны (сейчас **блокер**).
- [ ] DSH Desktop можно перезапустить; все сессии профиля затронутся.
- [ ] Тихий момент: нет долгих прогонов тестов и сабагентов, которые убьёт рестарт.
- [ ] Свободное место и pnpm; профиль не в git, поэтому бэкап обязателен.
- [ ] Решение владельца, нужен ли «Оркестратор» дефолтным пресетом (`selectedDefault`).

## 4. Шаг 0. Снимок и бэкап (единственный откат: профиль не в git)

Сначала зафиксировать числа:

```powershell
$p = 'C:\Users\Oleg\.dsh\profiles\desktop'
Get-ChildItem "$p\cordis.patch.yml", "$p\package.json", "$p\pnpm-lock.yaml" |
  Select-Object Name, Length, LastWriteTime
# ожидаемо: cordis.patch.yml ~22461 Б, package.json ~1824 Б, pnpm-lock.yaml ~117751 Б
```

Затем — копии с меткой времени (профиль не в git, откат только из бэкапа):

```powershell
$ts = Get-Date -Format 'yyyyMMdd-HHmmss'
Copy-Item "$p\cordis.patch.yml" "$p\cordis.patch.yml.bak-k5027-$ts"
Copy-Item "$p\package.json"     "$p\package.json.bak-k5027-$ts"
Copy-Item "$p\pnpm-lock.yaml"   "$p\pnpm-lock.yaml.bak-k5027-$ts"
```

БД store копировать **при остановленном DSH** (в WAL копия «на живую» может быть битой):

```powershell
Copy-Item 'D:\Study\Code\meal-provisioning-ai\.dsh\orchestrator.db' "D:\Study\Code\meal-provisioning-ai\.dsh\orchestrator.db.bak-k5027-$ts"
```

В профиле уже лежат старые бэкапы (`cordis.patch.yml.bak-orchestrator-*`,
`package.json.bak-*`) — они не заменяют свежий снимок перед установкой.

Дальше блоки PowerShell могут выполняться в разных сессиях: `$p` и `$ts` в каждом блоке
задавать заново (значение `$ts` — метка из шага 0).

## 5. Шаг 1. Сборка и проверка артефактов

### 5.1. Бандл пресета (готов)

```powershell
cd D:\Study\Code\meal-provisioning-ai\skills\dsh-orchestrator
node scripts/check.mjs
# ожидаемо: 10 ok, «режим оркестратора: проверки пройдены»

npm pack --dry-run --json
# ожидаемо: 3 файла (README.md, cordis.patch.yml, package.json), packed size ~5983 Б

npm pack --pack-destination "$env:TEMP"
# ожидаемо: $env:TEMP\local-dsh-orchestrator-preset-2.0.0.tgz
```

Пакет `private: true` — `npm publish` не нужен; `npm pack` просто фиксирует артефакт.

### 5.2. Host-плагин (сейчас нечего собирать)

Исходников на машине нет: поиск по `~/.dsh`, `C:\Users\Oleg\Documents` и всем
checkout `D:\Study\Code` не нашёл пакета `@local/dsh-orchestrator`; в
`node_modules` профиля его тоже нет. Когда владелец даст каталог исходников:

```powershell
cd <каталог-исходников-плагина>
pnpm install            # или npm ci - по манифесту пакета
pnpm run build          # собрать client.js, если он собирается
pnpm test               # тесты плагина
npm pack --dry-run --json
# в составе обязаны быть: index.js, client.js, cordis.patch.yml, locale/*.json, icon
npm pack --pack-destination "$env:TEMP"
# ожидаемо: $env:TEMP\local-dsh-orchestrator-<версия>.tgz
```

Если скрипта сборки нет, пакет пакуется как есть. **До успешной установки этого
пакета шаг 3 не выполнять.**

## 6. Шаг 2. Установка пакета плагина в профиль

Через `plugin_manager` в сессии с Full access (или страница Plugins в DSH):

```text
plugin_manager { action: "install_bundle", target: "C:\\Users\\Oleg\\AppData\\Local\\Temp\\local-dsh-orchestrator-<версия>.tgz" }
```

Варианты `target`:
- **tarball** (рекомендуется для стабильной установки): профиль получает копию пакета;
- **абсолютный каталог** (для разработки): профиль получает `link:` на checkout — правки
  видны сразу, но перенос/удаление каталога ломает профиль, а после пересборки нужен рестарт;
- имя пакета из реестра, если пакет опубликован.

Ожидаемый результат: `application: applied` или `restart-required`, без `error`.
Если вернулся `pendingBuilds` — build-скрипты ставятся только с явного разрешения владельца
(`approvedBuilds`). Проверка сразу после установки:

```text
plugin_manager { action: "list_bundles" }    // появился бандл плагина
plugin_manager { action: "list_plugins" }    // строки плагина enabled/active (или после рестарта)
```

## 7. Шаг 3. Строка в пресете orchestrator

### Вариант A (рекомендуется): дописать одну строку в существующий пресет

В `cordis.patch.yml` профиля пресет уже есть. После последней записи `plugins`
(`tool-plugin-market`, строки 591–593) добавить с тем же отступом (10 пробелов):

```yaml
          - id: orchestrator-mode
            name: '@local/dsh-orchestrator'
```

Почему A: бандл пресета вставляет тот же `preset-orchestrator` (`- insert:`), что уже лежит
в профиле напрямую (строки 430–593). Два `insert` с одним id дают дубль: поведение загрузчика
(ошибка или перекрытие) **не проверено**, а ошибка ломает сессию пресета. Плюс A — минимальный
дифф: одна запись, как в каноне.

Перед правкой: бэкап из шага 0, затем проверить, что меняется ровно одна запись:

```powershell
$p = 'C:\Users\Oleg\.dsh\profiles\desktop'
Copy-Item "$p\cordis.patch.yml" "$p\cordis.patch.yml.bak-k5027-before-row"
# после правки:
git diff --no-index "$p\cordis.patch.yml.bak-k5027-before-row" "$p\cordis.patch.yml"
# ожидаемо: только две добавленные строки
```

### Вариант B (штатный plugin_manager, только если A отклонён)

1. Бэкап.
2. Удалить из профиля блок прямого пресета (строки 430–593) — руками, после бэкапа.
3. `plugin_manager { action: "install_bundle", target: "D:\\Study\\Code\\meal-provisioning-ai\\skills\\dsh-orchestrator" }`
   (или tarball из 5.1).
4. Проверить `list_plugins`: `preset-orchestrator` один, без дубля.

Вариант B меняет больше строк и требует удаления рабочего пресета; применять только
если A действительно не работает.

## 8. Шаг 4. Выбор пресета и перезапуск

- Settings → режимы → «Оркестратор» (или `selectedDefault` реестра, если владелец хочет
  сделать его дефолтом; сейчас там `ops-ptc`).
- Полностью перезапустить DSH Desktop. HMR может применить конфиг, но клиентский бандл
  плагина после замены пакета требует рестарта (документация DSH: replacing an installed
  package requires restart to load a fresh JavaScript module generation).

## 9. Шаг 5. Проверка (приёмка)

- [ ] `plugin_manager list_bundles` содержит бандл плагина (было 49 бандлов).
- [ ] `plugin_manager list_plugins` содержит `include:orchestrator-mode`, `enabled: true`,
      `fiberPhase: active` (было 232 записи).
- [ ] Новая сессия с пресетом «Оркестратор»: в каталоге инструментов есть `card_*`,
      `flow_event`, `setting_*`, `pool_*`, `release_*`, `spawn_request`, `soul_show`.
      Дешёвая проверка: попросить модель вызвать read-only `pool_list` или `soul_show`.
- [ ] Панель режима открывается (боковая/полная), без ошибок в консоли.
- [ ] БД: `.dsh/orchestrator.db` открывается, `user_version` 4 или выше; при миграции есть
      свежий бэкап; ошибка «БД новее кода» означает откат кода, а не БД.
- [ ] Старые скрипты доски работают: `node scripts/guard.mjs --strict` в проекте.
- [ ] Дифф профиля ожидаемый: `package.json` + зависимость, `cordis.patch.yml` + 2 строки,
      `pnpm-lock.yaml` изменён; лишних строк нет.
- [ ] Числа до/после записаны в карточку.

Логи активации: ошибка строки видна в `plugin_manager` (diagnostic) и в логе DSH; при
`failed` пресет не собирается до починки.

## 10. Шаг 6. Откат

1. Остановить DSH.
2. Если приложение запущено: `plugin_manager { action: "remove_bundle", target: "@local/dsh-orchestrator" }`
   (и `@local/dsh-orchestrator-preset`, если ставился вариант B).
3. Восстановить файлы из бэкапа:
   ```powershell
   $p = 'C:\Users\Oleg\.dsh\profiles\desktop'; $ts = '<метка из шага 0>'
   Copy-Item "$p\cordis.patch.yml.bak-k5027-$ts" "$p\cordis.patch.yml" -Force
   Copy-Item "$p\package.json.bak-k5027-$ts"     "$p\package.json" -Force
   Copy-Item "$p\pnpm-lock.yaml.bak-k5027-$ts"   "$p\pnpm-lock.yaml" -Force
   ```
4. Если плагин успел мигрировать БД и нужен старый код — восстановить `orchestrator.db`
   из бэкапа (downgrade схемой запрещён, откат только файлом).
5. Запустить DSH, проверить: строки `orchestrator-mode` нет, пресет снова в исходном виде,
   старые скрипты доски работают.

Бэкап — единственный надёжный откат: профиль не в git, а CLI не управляет desktop-профилем
(`dsh --profile desktop --dump-config` → «profile desktop is managed exclusively by the
Electron application»).

## 11. Риски

| Риск | Влияние | Смягчение |
|---|---|---|
| `@local/dsh-orchestrator` отсутствует | строка `orchestrator-mode` не активируется, пресет не собирается | сначала собрать/установить пакет, проверить `list_plugins`, только потом строку |
| Версия DSH ≠ `engines.dsh` (0.2.2-rc.5) | установка блокируется, после обновления DSH может сломаться | сверить `dsh.cmd --version` (CLI лежит в `resources\runtime\cli\bin`) перед установкой; держать `dsh.compatibility` в актуальном виде |
| Дубль `preset-orchestrator` (прямой + бандл) | ошибка загрузки или неопределённый победитель | вариант A; при B удалять прямой блок после бэкапа и проверять загрузку |
| Клиентский бандл не обновился | панель старая/пустая, инструменты не видны в UI | рестарт DSH, жёсткая перезагрузка страницы, проверка `client` в составе пакета |
| Миграция/даунгрейд БД | потеря данных store | бэкап при остановленном DSH; schema forward-only; при откате восстанавливать файл |
| Порт/bind data-интерфейса | конфликт с DSH 58206, бэкендом 8080, фронтом 5173; доступ снаружи без токена | по умолчанию loopback; при не-loopback bind включить `access.dataAuth` и токен `X-Orchestrator-Token` |
| Секреты без ключа | `secret.*` в открытом виде с предупреждением | задать `ORCH_SECRET_KEY`/`DSH_SECRET_KEY` до первого запуска |
| Профиль не в git и управляется Electron | нет `git checkout` и CLI-отката | бэкап файлов из шага 0; правки только через UI/plugin_manager |
| Установка каталогом (link) | перенос/удаление checkout ломает профиль | ставить tarball; каталог — только для разработки |
| Рестарт влияет на все сессии | теряются текущие сабагенты/джобы | тихий момент, предупредить |
| Старая копия скила | режим читает устаревшие инструкции | `node skills/dsh-orchestrator/scripts/check.mjs --install ~/.dsh/skills/dsh-orchestrator --dry-run`, затем установка |

## 12. Что не проверено

- Реальная установка, рестарт и живая сессия с пресетом — запрещены заданием (профиль не менять).
- Приём `target` в виде tarball в UI/инструменте — документация `plugin-manager` говорит, что
  спека поддерживает tarball; в этой машине не проверял.
- Поведение загрузчика при двух `insert` с одинаковым `preset-orchestrator`.
- Совместимость после будущего обновления DSH: сейчас версии совпадают.
- Место, откуда владелец возьмёт исходники `@local/dsh-orchestrator` (в checkout их нет).
