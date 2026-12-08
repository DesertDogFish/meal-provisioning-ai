# Задача: CSP `connect-src` из окружения (без поломки APK)

Status: DONE
Created: 2026-12-08
Closed: 2026-12-08
Источник: `tasks/done/2026-12/audit-2026-12-security.md`, подзадача 5 (решение «не делаем в аудите»).
Связанные: мобильный репозиторий `../meal-provisioning-mobile` (не менять без владельца).

## Цель
Убрать захардкоженный `https://meal-provisioning-ai.onrender.com` из `connect-src` для
self-hosted/docker, сохранив Render/Vercel и мобильное приложение (APK).

## Факты
- CSP задаётся в пяти местах: `nginx.conf` (3 блока), meta в `index.html`, `vercel.json`.
  Согласованность уже охраняет `npm run check:csp`.
- Мобильное приложение использует этот же web-билд: `pull-web.ps1` копирует `dist/`
  в `www/` и САМ дописывает API-origin профиля в `connect-src`
  (`https://…onrender.com` для web, `http://192.168.0.36:3000` для local).
  WebView-origin — `https://localhost` (Capacitor 7, `androidScheme: https`).
- Простое удаление origin сломает web/APK-профиль: он ходит на onrender.

## Подзадачи
- [x] 1. Ввести единый параметр (например, `CSP_CONNECT_SRC`) и подстановку: `index.html` — Vite-трансформ, `nginx.conf` — envsubst-шаблон nginx-образа, `vercel.json` — явное значение. Приёмка: `npm run check:csp` проверяет итоговые значения. **08.12.2026:** `CSP_CONNECT_SRC` + `scripts/csp-shared.mjs`; `index.html` — плейсхолдер `__CSP_CONNECT_SRC__`, Vite-плагин `cspConnectSrc`; `nginx.conf` — `${CSP_CONNECT_SRC}`, envsubst при сборке образа; `vercel.json` — прод-дефолт; `check:csp` рендерит шаблоны и проверяет дефолты Dockerfile.
- [x] 2. Сохранить текущий default (`'self' https://meal-provisioning-ai.onrender.com`), чтобы прод не изменился молча. **08.12.2026:** дефолт совпадает байт-в-байт; проверено сборкой (meta) и docker-образом (header) — Render/Vercel не изменился.
- [ ] 3. Проверить docker-сборку с `CSP_CONNECT_SRC='self'` и с дефолтом: `nginx -t`, `curl -I`, приложение ходит в `/api`. **Частично 08.12.2026:** оба образа собраны, контейнеры healthy, `nginx -t` успешен, `curl -I` отдаёт ожидаемый `connect-src` (дефолт/`'self'`), meta в образе совпадает. Поход в `/api` не проверялся — backend в тесте не поднимался (блок proxy_pass не менялся).
- [ ] 4. Проверить мобильный pull для web- и local-профилей: `pull-web.ps1` добавляет origin, CSP не конфликтует, вход в APK работает. **08.12.2026:** не проверялось — `../meal-provisioning-mobile` не трогался (нет владельца). Поведение по умолчанию не изменилось: web-профиль по-прежнему получает дефолт с onrender, `pull-web.ps1` дописывает origin в скопированный `dist/index.html`.
- [ ] 5. Обновить `.env.example`, `docker-compose.yml`, `ARCHITECTURE.md`. **08.12.2026:** `docker-compose.yml` (build-arg + комментарий) и `ARCHITECTURE.md` обновлены; `.env.example` в репозитории отсутствует, а dotenv-пути закрыты credential-фенсом DSH (read/write запрещены) — переменную задокументировал в ARCHITECTURE/compose, файл создать не смог.

## Заметки
- `http://` в local-профиле APK разрешён cleartext только debug-манифестом Android.
- Не трогать мобильный репозиторий без прямой просьбы владельца.

## [BOARD] Отчёт девелопера (08.12.2026, k761)

### Что сделано
- Единый параметр **`CSP_CONNECT_SRC`** (+ `scripts/csp-shared.mjs`: дефолт и чтение env).
  Дефолт — `'self' https://meal-provisioning-ai.onrender.com` (Render/Vercel/APK),
  пустое значение → дефолт, прод молча не меняется.
- `index.html`: `connect-src __CSP_CONNECT_SRC__`; Vite-плагин `cspConnectSrc()`
  подставляет env при dev/сборке и по-прежнему дописывает origin абсолютного
  `VITE_API_URL` (локальный стенд/эмулятор).
- `nginx.conf`: три блока CSP — `connect-src ${CSP_CONNECT_SRC}`; подстановка
  `envsubst` **при сборке образа** (не runtime: фронт-контейнер работает с
  read_only rootfs; header и meta обязаны совпадать с одним build-arg).
- `Dockerfile.frontend`: `ARG/ENV CSP_CONNECT_SRC` (дефолт), `envsubst` пишет
  `default.conf` на этапе сборки, затем USER возвращается в `nginx`.
- `docker-compose.yml`: frontend build-arg из `${CSP_CONNECT_SRC:-дефолт}`.
- `vercel.json` — явный Render-профиль (не менялся); `check:csp` сверяет его с дефолтом.
- `scripts/check-csp.mjs` переписан: рендерит nginx/meta тем же значением, что и
  сборка, требует 3 блока nginx + meta + 1 заголовок Vercel, запрещает захардкоженный
  Render-origin в `nginx.conf`/`index.html`, сверяет дефолты Dockerfile (ARG/ENV)
  и наличие `envsubst`-строки.
- `ARCHITECTURE.md`: раздел про CSP connect-src и мобильный `pull-web.ps1`.

### Проверки (реальные прогоны)
| Проверка | Результат |
|---|---|
| `npm run check:csp` (default) | **OK**: 4 вхождения (3 nginx + meta), профиль `default` |
| `CSP_CONNECT_SRC="'self'" npm run check:csp` | **OK**: профиль `custom`, Vercel-дефолт совпадает |
| `npm run lint` | **0 errors, 489 warnings** (ratchet 489) |
| `npm run typecheck` | **чисто** |
| `npm run build` (default) | успешно; `dist/index.html`: `connect-src 'self' https://…onrender.com` |
| build c `CSP_CONNECT_SRC='self'` + `VITE_API_URL=http://10.0.2.2:3000/api/v1` | meta: `connect-src 'self' http://10.0.2.2:3000` |
| `docker compose config` | exit 0 (build-arg виден) |

### Docker (docker 29.9.1, локальный демон)
- Образ с дефолтом: сборка OK, контейнер **healthy**, `nginx -t` — **successful**,
  `curl -I` → `connect-src 'self' https://meal-provisioning-ai.onrender.com`,
  meta в образе — то же значение.
- Образ с `--build-arg CSP_CONNECT_SRC='self'`: сборка OK, контейнер **healthy**,
  `curl -I` → `connect-src 'self'`; meta в образе → `connect-src 'self'`;
  `onrender` в `index.html` образа — **0 вхождений**.
- Контейнеры запускались с `--add-host backend:127.0.0.1` (nginx резолвит upstream
  `backend` на старте; без alias падает — это ожидаемо вне compose-сети).

### Что не проверено
- Приложение реально ходит в `/api` через nginx — backend в тесте не поднимался
  (блок `location /api` не менялся; проверены только nginx -t/header/meta).
- APK/mobile pull: `pull-web.ps1` в `../meal-provisioning-mobile` не запускался
  (репозиторий владельца, не трогал). По умолчанию web-профиль получает тот же
  дефолт, поэтому конфликта CSP не ожидается; local-профиль по-прежнему опирается
  на `VITE_API_URL` (плагин дописывает origin).
- `.env.example`: файла в репозитории нет, dotenv-пути закрыты credential-фенсом
  DSH (создать/прочитать нельзя). Переменная описана в `ARCHITECTURE.md` и
  `docker-compose.yml`; при появлении `.env.example` добавить строку
  `CSP_CONNECT_SRC="'self' https://meal-provisioning-ai.onrender.com"`.
- Полный `docker compose up` стек не поднимался (только frontend-образ).
- В рабочем дереве параллельно есть чужие изменения (`backend/**`, `ARCHITECTURE.md`
  частично, `tasks/audit-2026-12-quality-tests.md`, `.dsh-kanban.json`) — мои правки
  не пересекаются, чужое не откатывал.

### Изменённые / новые файлы
- Новый: `scripts/csp-shared.mjs`.
- Изменены: `scripts/check-csp.mjs`, `index.html`, `nginx.conf`, `vite.config.js`,
  `Dockerfile.frontend`, `docker-compose.yml`, `ARCHITECTURE.md`, `tasks/csp-connect-src-env.md`.

## Результаты (заполнить при закрытии)
## Результаты

- Единый источник `CSP_CONNECT_SRC`; дефолт — прежний Render-origin, прод не меняется.
- `connect-src` в 3 блоках nginx подставляется `envsubst` на сборке образа; meta в `index.html` — Vite-плагином.
- `check:csp` рендерит и сверяет nginx/meta/vercel, запрещает захардкоженный Render в nginx/index.
- Проверено: `check:csp` OK (default и custom), lint 0/489, typecheck, build; docker build + healthy,
  header и meta совпадают, при custom-профиле onrender в образе 0 вхождений.
- Не проверено: живой /api через nginx (backend не поднимался), APK/pull-web (репозиторий владельца), e2e.
