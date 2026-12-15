# Задача: мобильный «Создать продукт» из «Разбора» роняет экран

Status: IN_PROGRESS
Created: 2026-12-15
Источник: живой прогон k3458 (coder-1e), мобильный экран «Разобрать».

## Проблема
Клик «Создать продукт» (из листа и из ⋮) на мобиле падает: `Cannot read properties of null (reading 'useRef')` в react-datepicker → useDetectClickOutside. На вебе та же форма открывается. Вероятно react-datepicker несовместим с react 19.3.1 в мобильной ветке рендера.

## Что сделать
- Воспроизвести на мобильном вьюпорте (Playwright mobile-390): открыть «Разбор» → «Создать продукт».
- Найти, где мобильный путь рендерит datepicker без инициализированного ref.
- Починить (или заменить datepicker на нативный input в мобильной форме), тест на мобильный сценарий.
- Прогоны до/после в отчёт.

## Приёмка
- Мобильный «Создать продукт» открывает форму; тест Playwright на mobile-390 зелёный.

## Файлы среза
файлы: src/components src/pages tasks/bug-mobile-create-product-crash.md
## Заметки (reviewer-7, 15.12.2026)

Вердикт по факту: в чистой среде на текущем дереве (347329c0) краш **не воспроизводится** — ни на mobile-390 (WebKit), ни на mobile-360 (Chromium), ни из меню ⋮, ни из листа «Связать»; mock и real-API (через прокси :8080), 4 прогона — 0 ошибок выполнения, форма «Новый продукт» открывается, инлайн-календарь рисуется.

Вероятная причина живого падения k3458: `node_modules` в worktree — junction на общий `D:/Study/Code/meal-provisioning-ai/node_modules`. Несколько dev-серверов делят `node_modules/.vite/deps`; при смене хеша конфига/зависимости Vite переоптимизировал предбандл (`[vite] Re-optimizing dependencies because vite config has changed` в логе старта 11:16:33). Если переоптимизация происходит между загрузкой основного бандла и ленивым импортом `DatePickerLibrary` (на мобиле он запрашивается сразу при открытии формы), в страницу попадают два экземпляра React → invalid hook call `Cannot read properties of null (reading 'useRef')` в `useDetectClickOutside`. На вебе форма открывается без загрузки `DatePickerLibrary` (ленивый чанк грузится только по клику на поле даты) — потому симптом выглядел мобильным.

Что сделано: код формы/датапикера не менял (дефекта в коде нет, фикс вслепую запрещён `skills/fix-bug.md`); добавлен e2e-тест `e2e/mobile.spec.ts` (M-16 k3519) на mobile-390/mobile-360: «Разбор» → «Создать продукт» (⋮ и лист) → форма «Новый продукт» + `dp-inline-calendar`, 0 pageerror. Прогон: 2 passed (mobile-390 + mobile-360), 4.9s.

Изменённые файлы: e2e/mobile.spec.ts (вне списка файлов среза — требуется приёмкой «тест Playwright на mobile-390»), tasks/bug-mobile-create-product-crash.md, docs/practices.md (строка-кандидат).
