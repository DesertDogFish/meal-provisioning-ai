# Задача: CSP `connect-src` из окружения (без поломки APK)

Status: READY
Created: 2026-12-08
Closed:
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
- [ ] 1. Ввести единый параметр (например, `CSP_CONNECT_SRC`) и подстановку: `index.html` — Vite-трансформ, `nginx.conf` — envsubst-шаблон nginx-образа, `vercel.json` — явное значение. Приёмка: `npm run check:csp` проверяет итоговые значения.
- [ ] 2. Сохранить текущий default (`'self' https://meal-provisioning-ai.onrender.com`), чтобы прод не изменился молча.
- [ ] 3. Проверить docker-сборку с `CSP_CONNECT_SRC='self'` и с дефолтом: `nginx -t`, `curl -I`, приложение ходит в `/api`.
- [ ] 4. Проверить мобильный pull для web- и local-профилей: `pull-web.ps1` добавляет origin, CSP не конфликтует, вход в APK работает.
- [ ] 5. Обновить `.env.example`, `docker-compose.yml`, `ARCHITECTURE.md`.

## Заметки
- `http://` в local-профиле APK разрешён cleartext только debug-манифестом Android.
- Не трогать мобильный репозиторий без прямой просьбы владельца.

## Результаты (заполнить при закрытии)
