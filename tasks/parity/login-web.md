# Задача: Веб: вход (/login)

Status: IN_PROGRESS
Created: 2026-12-08
Closed:
Mock: `provisions/design-lab/login-web.html`
Route: `/login`
Files: src/pages/LoginPage.tsx, src/styles/web-shell.css

## Что сделать
Полный рефакторинг экрана под макет: разметка, все цвета (только токены макета, без hex мимо палитры),
шрифты и размеры, отступы, радиусы, тени, градиенты, SVG-иконки, фоны, вуали/оверлеи, z-index, состояния
(hover/active/focus/disabled/loading/empty/error/offline) и позиционирование.

## Правила
- От старого дизайна не остаётся ничего: старые классы/компоненты/ветки удаляются, а не скрываются.
- Каждый элемент макета сверяется по смыслу: зачем он, какой текст, какие размеры.
- Чего нет в макете — УДАЛЯЕТСЯ. Каждый удалённый элемент записываем в раздел «Удалено (на ревью)»: что это, где было, что делало, почему удалено (владелец решит, возвращать ли).
- Плавающие элементы (fab, тосты, панели) проверять на перекрытия и safe-area.
- Приёмка: DOM-замеры ключевых блоков «макет / приложение», grep старых классов = 0, lint/typecheck/test/build.

## Отчёт
Экран переписан целиком: `src/pages/LoginPage.tsx` + новый `src/pages/login.css`.

### Макет / приложение (ключевые блоки)
| Блок | Макет login-web.html | Приложение |
|---|---|---|
| фон | `bg-0`, арт + вуаль 48/74/90 | `.auth-page` + `.auth-art` + `.auth-veil` (48/74/90) |
| контент | max 420, центр, padding 24 | `.auth-content` max-width 420, padding 24 |
| бренд | марка 44×44 r12 `grad-brand` + glow, заголовок 22/700 display | `.auth-mark` 44×44 r12 `--grad-brand`+`--shadow-glow`, `.auth-title` 22/700 `--font-display` |
| карточка | `panel` pad 22, r16, shadow-1 | `.auth-card` pad 22, r16, `--bg-1`, `--line`, `--shadow-1` |
| табы | `seg`, 2 колонки, mb16 | `.auth-tabs` grid 1fr 1fr, mb16, кнопка 36 |
| поля | 44, r12, `bg-2`, border `line-strong` | `.auth-field input` 44, r12, `--bg-2`, `--line-strong` |
| кнопка | 44 (мобайл 48), ширина 100% | `.auth-submit` 44, мобайл 48, `--grad-brand` |
| ошибка | `badge warn` | `.auth-error` (`--warning`) |
| подсказка | `panel-sub` 13/1.5 | `.auth-hint` 13 |

### Гейты
- grep старых классов в `LoginPage.tsx`: `login-(input|eye|panel|tabs|title|mark|subtitle|pass)` → **0**;
- `npm run typecheck:all` → OK; `npm run lint` → **0 errors**;
- `vitest src/pages/LoginPage.test.tsx` → **18/18 passed**;
- `npm run build` → **✓ built in 1.56s**;
- полный `npm test` → 200/203 файлов, 1617/1622 passed; 5 упавших — `TripDetailPage.backgroundReload`,
  `TripDetailPage.recipeSheet`, `TripDetailComponentsTabs` (незакоммиченная правка dev-web, к логину не относится).

## Удалено (на ревью)
- **`BrandMark`** (SVG-лого в плашке 44×44): в макете марка — залитый `grad-brand` квадрат 44×44 r12.
- **`Button`** (общий компонент) для submit: макет рисует свою primary-кнопку 44/48;
  состояние загрузки — текст «Проверяем…» + `disabled`.
- **`lucide-react` Eye/EyeOff**: в макете глаз — текстовый «Показать/Скрыть» (`.auth-eye`).
- **старые классы** `login-art/-veil/-content/-mark/-title/-subtitle/-panel/-tabs/-input/-eye/-pass`:
  заменены на `auth-*`; стили в `atmosphere.css` оставлены для других экранов (не трогал).
- **карточка-приветствие сессии** (большая панель + кнопка «Войти»): в макете строка
  «Вы вошли как … · продолжить»; осталась компактная карточка с greeting и «Продолжить».
- **баннер офлайна** `data-testid="login-offline"`: в макете его нет; ошибка идёт в `.auth-error`
  при отправке без сети.
- **Tailwind-обёртки и inline-стили** (`space-y-4`, `grid-cols-2`, `px-4 py-3 rounded-lg`):
  заменены структурой `.auth-fields/.auth-field/.auth-error` и CSS-файлом.

Сохранено (есть в макете): демо-подсказка «ivan@example.com · proviant123», пароль ≥8,
`role=alert`, `aria-hidden` декоративных слоёв, тест-ids `login-greeting`/`login-enter`.