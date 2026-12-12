# Задача: мёртвые порты list-макетов

Status: DONE
Closed: 2026-12-12
Created: 2026-12-12
Closed:
Источник: разбор coder-a (S6 k1736) и reviewer-1, 12.12.2026.

## Факты
- RecipesWebView.tsx (127 строк) импортируется только своим тестом (48 строк, 4 теста).
- RecipesMobile.tsx (45 строк) не импортируется нигде и без теста.
- recipes-web.css грузится только из RecipesWebView, но содержит ГЛОБАЛЬНЫЕ правила (.toolbar .search-wrap .search, семейство input.search), которые протекают на другие экраны (в S3 перебивали фон поиска).

## Подзадачи
- [x] 1. Аудит: какие правила recipes-web.css реально применяются на живых экранах (grep селекторов + замер).
- [x] 2. Перенести нужные глобальные правила к настоящему владельцу, остальное удалить.
- [x] 3. Удалить RecipesWebView, RecipesMobile и их тесты.
- [x] 4. Прогон паритета по затронутым экранам до/после, полный набор, typecheck.
## Заметки
- Карточка: k1846

## Результаты (заполнить при закрытии)

### k1846, coder-b2, 12.12.2026

**Вердикт: СДЕЛАНО.** RecipesWebView (импортировался только своим тестом), RecipesMobile (не импортировался нигде) и recipes-web.css удалены.

**Аудит recipes-web.css (подзадача 1)**
- Файл грузился единственным импортом из `RecipesWebView.tsx:6`; сам RecipesWebView не входит в прод-граф (импорт только из теста). Проверка сборкой: в `dist/assets/*.css` нет ни одного его уникального селектора (`.recipes-toolbar`, `.recipes-panel`) → в приложении эти правила не применялись.
- Классы, которые он стилизует, у живых экранов есть, но с другими владельцами: `.toolbar`/`.search-wrap`/`.search` (web-shell.css, recipes-market.css, stage-parity.css), `.dd*` (recipes-market.css, integrations-web.css, add-meal-modal.css), `.rowitem` (resolution.css скопировал геометрию, integrations-web.css), `.page-head h1`/`.head-actions .btn` (web-shell.css).
- Защитные комментарии/переопределения против него в живом CSS: `recipes-market.css:164`, `stage-parity.css:61`, `resolution.css:612-615`. После удаления не нужны, но безвредны; не трогал (вне среза).
- Переносить нечего: ни одно правило не было единственным владельцем живого стиля.

**Удалено (4 файла)**
- `src/pages/RecipesWebView.tsx` (127 строк)
- `src/pages/RecipesWebView.test.tsx` (48 строк, в файле было 3 теста, а не 4)
- `src/pages/mobile/RecipesMobile.tsx` (45 строк)
- `src/styles/recipes-web.css` (75 строк)

**Числа до/после**
| Проверка | До | После |
|---|---|---|
| `npm test` | **257 файлов / 2096 тестов passed** | **256 файлов / 2093 теста passed** (ровно −3 теста удалённого файла) |
| `npm run typecheck:all` | exit 0 | **exit 0** |
| `npm run build` (CSS-бандлы) | RecipesPage 21982 B, index 282627 B | **те же sha256** (2f6ac0ef…, 18cd67cd…) — прод-бандл не изменился |
| паритет `--screen market` | **0 пропусков / 0 расхождений / 0 наложений**, exit 0 | **0/0/0**, exit 0 |
| полигон | — | `--reset` → **эталон: ДА** |

**Lint**: `npm run lint` красный по легаси, не по этой карточке: **24 errors / 189 warnings, все в `scripts/**`** (no-useless-assignment, no-unused-vars и т.п.). В неизменённой копии worktree: 26 errors / 192 warnings, тот же `eslint-suppressions.json` (sha ad647bbc…) → «предсуществующее, мои файлы чистые» (удалённые файлы линтить нечего).

**Цепочка мёртвого кода, которая осталась (рекомендация)**
- `src/pages/mobile/RecipeListRow.tsx` после удаления RecipesMobile не импортируется нигде.
- `RecipesPageVm` (`src/pages/RecipesPage.tsx:26`) больше не используется.
Не удалял: за пределами списка файлов карточки.

**Не проверял / не применимо**: интерактив UI не изменился (удалён мёртвый код) → не применимо; бэкенд не трогал; новых файлов нет → `coverage.include` не меняется.
