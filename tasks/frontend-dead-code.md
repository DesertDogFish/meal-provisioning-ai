# Задача: мёртвый фронтовый код и legacy-слой

Status: READY
Created: 2026-12-08
Closed:
Источник: `tasks/audit-round-2.md` + `tasks/design-parity-audit.md` (08.12.2026).

## Цель
Убрать код, который никто не импортирует, и legacy-CSS, который остался в каскаде после миграции дизайна.

## Факты (граф импортов `src/**` с учётом тестов, 08.12.2026)
Не импортируются нигде:
- `src/components/IntegrationSyncLogs.tsx` (заменён `SyncLogsTab`)
- `src/components/RecipeIngredientsEditor.tsx`
- `src/components/TripPersonTab.tsx` (по `tasks/done/2026-11/bugs-trip-shopping-stage.md` его уже удаляли — файл снова существует)
- `src/pages/TripReportPage.tsx` (по `tasks/done/2026-11/trip-workflow-redesign.md` удаляли)
- `src/utils/formatRub.ts`

Импортируется только своим тестом:
- `src/sync/ConflictResolver.ts` (в синке не используется; реальные конфликты идут через `conflictSignal`/`ConflictDialog`).

Legacy-CSS в каскаде: `fix5.css`, `fix7.css`, `nowrap-mobile.css`, `readability.css`, `mobile-revision.css`,
`trip-mobile-a/b.css` и др. При этом `web-shell.css` содержит **52** `!important` — признак борьбы с каскадом.

## Подзадачи
- [ ] 1. По каждому из 5 файлов: проверить планы (grep по `tasks/`) и удалить либо записать причину, почему оставлен.
- [ ] 2. `ConflictResolver.ts` + его тест: удалить или подключить к реальному пути 409.
- [ ] 3. Legacy-CSS: определить полностью перекрытые файлы и удалять по одному с прогоном e2e/скриншотов.
- [ ] 4. Снизить `!important` в `web-shell.css`, разобрав, какие legacy-правила он перебивает.
- [ ] 5. После удалений: `typecheck:all`, lint, vitest, build зелёные; coverage-гейт не упал.

## Заметки
- Удаление только по подтверждённому «нет импортов и нет планов»; чужие черновики в `design-lab` не трогать.
- Проверять наличие планов: `grep -r "ИмяФайла" tasks/`.

## Результаты (заполнить при закрытии)
