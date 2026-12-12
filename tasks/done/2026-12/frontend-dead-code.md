# Задача: мёртвый фронтовый код (бриф для сабагента)

Status: DONE
Created: 2026-12-08
Closed: 2026-12-12
Источник: `tasks/audit-round-2.md` + `tasks/design-parity-audit.md` (08.12.2026).
[BOARD] Карточку передаёт владелец; агент работает по этому файлу.

## Цель (одна, проверяемая)
Удалить 6 файлов фронта, которые не импортируются живым кодом, и подтвердить, что
`typecheck:all`, `lint`, `test`, `build` остаются зелёными. Поведение приложения НЕ меняется.

## Почему файлы мертвы (проверено 08.12.2026 графом импортов с учётом тестов)
| Файл | Почему безопасно |
|---|---|
| `src/components/IntegrationSyncLogs.tsx` | заменён на `SyncLogsTab`; в `src` только комментарии |
| `src/components/RecipeIngredientsEditor.tsx` | только комментарии в `ProductAddRow`/`MealCompositionModalView` |
| `src/components/TripPersonTab.tsx` | ни одной ссылки (ранее уже удалялся) |
| `src/pages/TripReportPage.tsx` | маршрут `/trips/:id/report` ведёт на `ReportRedirect`; упоминания только в комментариях |
| `src/utils/formatRub.ts` | шим `export { formatRub } from './format'`; ВСЕ живые импорты идут из `utils/format.ts` |
| `src/sync/ConflictResolver.ts` + `ConflictResolver.test.ts` | файл используется только своим тестом |

## Шаги (выполнять по порядку)

### 0. Убедиться, что нет живых ссылок
Из корня репозитория:
```powershell
git grep -n "utils/formatRub" -- src          # ожидаем: пусто
git grep -n "IntegrationSyncLogs" -- src      # только комментарии (файл SyncLogsTab.tsx)
git grep -n "RecipeIngredientsEditor" -- src  # только комментарии
git grep -n "TripPersonTab" -- src            # только сам файл
git grep -n "TripReportPage" -- src           # только комментарии
git grep -n "ConflictResolver" -- src         # только сам файл и его тест
```
Если появился реальный импорт (`import ... from '.../Имя'`) или строка маршрута — СТОП, не удалять, написать в отчёт.

### 1. Удалить файлы
```powershell
git rm src/components/IntegrationSyncLogs.tsx src/components/RecipeIngredientsEditor.tsx src/components/TripPersonTab.tsx src/pages/TripReportPage.tsx src/utils/formatRub.ts src/sync/ConflictResolver.ts src/sync/ConflictResolver.test.ts
```

### 2. Гейты (все должны пройти)
```powershell
npm run typecheck:all
npm run lint
npm run test
npm run build
```
Ожидаемо: typecheck 0 ошибок; lint 0 errors (warnings в пределах ratchet 804); vitest все зелёные
(число тестов станет меньше ровно на тесты удалённого `ConflictResolver.test.ts`); build OK.

### 3. Отчёт (в задачу или карточку)
```
Удалено: 7 файлов (список).
Гейты: typecheck OK | lint N warnings / 0 errors | vitest X/Y passed | build OK.
Не проверено: e2e в браузере.
```

## НЕ трогать
- `src/api/mock*.ts` (зона владельца), `provisions/**`, `tasks/done/**`, `.dsh-kanban.json`;
- `scripts/android/verify-offline.mjs` (чужая незакоммиченная правка);
- никакого рефакторинга рядом, переименований, `eslint --fix` по всему репозиторию.

## Откат
Пока нет коммита: `git restore --source=HEAD --staged --worktree <пути>`.

## Запрещено
- Коммитить/пушить без прямой просьбы.
- Удалять что-то кроме перечисленных 7 файлов или менять логику приложения.
- Писать «готово» без вывода гейтов (R6).

## Результаты (заполнить при закрытии)
Удалено: 7 файлов (`git rm`, в индекс, без коммита):
- `src/components/IntegrationSyncLogs.tsx`
- `src/components/RecipeIngredientsEditor.tsx`
- `src/components/TripPersonTab.tsx`
- `src/pages/TripReportPage.tsx`
- `src/utils/formatRub.ts`
- `src/sync/ConflictResolver.ts`
- `src/sync/ConflictResolver.test.ts`

Grep-подтверждение (живых импортов НЕ найдено):
- `from '…/{IntegrationSyncLogs|RecipeIngredientsEditor|TripPersonTab|formatRub}'` — ни одного;
- `TripReportPage` — только комментарии; маршрут `/trips/:id/report` ведёт на `ReportRedirect`;
- `ConflictResolver` — единственная ссылка в его же тесте (`ConflictResolver.test.ts`).

Гейты (реальный прогон 08.12.2026):
- `npm run typecheck:all` → **OK, 0 ошибок** (exit 0);
- `npm run lint` → **0 errors, 487 warnings** (exit 0);
- `npm test` → **202 файла, 1613 passed, 0 failed** (exit 0);
- `npm run build` → **✓ built in 4.78s** (exit 0).

Не проверено: e2e в браузере.

Проверка оркестратора 12.12.2026 (закрытие): все 7 файлов отсутствуют в дереве, удаление вошло в коммит `c3c4732d`; `npm run typecheck` → exit 0; `npm run build` → `✓ built in 1.75s` (exit 0, 2 старых CSS-предупреждения). Полный vitest не перезапускался — числа выше от 08.12.2026.

Примечание: в `git status` параллельно видны чужие удаления/правки (AddMealModal, SyncSection,
`.dsh-kanban.json` и др.) — это работа dev-web, я её не трогал; мои изменения — только 7 файлов выше.
