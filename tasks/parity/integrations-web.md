# Задача: веб «Интеграции» с нуля по integrations-web.html (k1191)

Status: IN_PROGRESS
Created: 2026-12-08

## Сделано в этой итерации
- `src/components/integrations/IntegrationsTabs.tsx` — **27** строк: вкладки `.subtabs`
  (Настройка / Журнал синков / Импорт каталога / Импорт продуктов), `role=tab`,
  `aria-selected`, testid `integrations-tab-*`.
- `src/styles/integrations-web.css` — **40** строк: `.subtabs` (36px, r12, шадоу активного),
  `.panel`, `.section-label`, `.rowitem` 60, `.hint`, `.badge.ok`, `.import-body`,
  `.drop-zone`, `.import-stats`/`.kv` — по `web-app.css` шаблона.
- `src/pages/IntegrationsPage.tsx`: импорт компонента + CSS; старый блок `.seg` заменён на
  `<IntegrationsTabs/>` (старая разметка удалена).
- `scripts/parity/full-diff.mjs`: добавлен экран `integrations`
  (`integrations-web.html`, `/integrations`, 1440, auth).

## Прогон (backend :8080 + :5173)
`node scripts/parity/full-diff.mjs --screen integrations`:
макет **19** / приложение **22**, сопоставлено **14**, **расхождений 23**.
- `npm run typecheck` — ошибок по интеграциям нет;
- `npm run build` — **✓ built in 1.60s**.

### Реальные (не-данные) расхождения
| Элемент | Макет | Приложение |
|---|---|---|
| `div «Источники цен» / «Расписание» / «Ручная загрузка ЕМИСС»` | section-label 1100×17 11.5/700 | нет — старая панель настроек осталась |
| `button «каждые 60 мин»` | 149×44 | нет |
| `button «Синхронизировать»` | 151×32 | нет |
| `h3 «Загрузить выгрузку ЕМИСС вручную»` | — | лишний: старая секция |
| список походов в сайдбаре | — | 2 строки (`k1301`) |


## Итерация 2 (секции шаблона)

Новые файлы:
- `src/pages/integrations/IntegrationsSettingsPanels.tsx` — **109** строк: секции
  «Источники цен» (rowitem + Подключить/Отключить 32), «Расписание» (rowitem «Интервал» +
  `.dd-btn` 44 «каждые 60 мин», rowitem «Синхронизировать сейчас» + btn-soft 32 «Синхронизировать»),
  «Ручная загрузка ЕМИСС» (import-body: Выбрать файл/Прогрузить 32, badge, hint).
- `src/styles/integrations-web.css` дополнен `.dd/.dd-btn/.dd-menu/.dd-item`.

`IntegrationsPage.tsx`: `<EmisSettingsTab/>` больше не рендерится (лишний `h3` ушёл),
вместо него `<IntegrationsSettingsPanels/>` с теми же пропсами/handlers.

### Прогон
`full-diff --screen integrations`: макет **19** / приложение **23**, сопоставлено **18**,
**расхождений 7** (было 23). `npm run build` — **✓ 1.59s**.

Остаток:
- `button «Отключить»` 98×32 — в приложении «Подключить» (интеграция не подключена — состояние данных);
- `button «Импорт продуктов»` 147×36 — 4-я вкладка, в макете 3 (реальная фича, скрывать не стал);
- 3 строки походов в сайдбаре (k1301).

### Не сделано
`useIntegrationsPage.ts` не выделен, контейнер всё ещё ~360 строк, `SyncLogPanel`/`CatalogImportPanel`
не созданы (журнал и импорт остаются на `SyncLogsTab`/`CatalogImportTab`).

## Не сделано (честно)
Полной пересборки нет: `IntegrationsPage.tsx` остался **384 строки**, контейнер не <120,
`EmisSettingsTab` не разложен на секции. Сделан только chrome (шапка+вкладки) и стили.
Следующий шаг — вынести логику в `useIntegrationsPage.ts`, а панели в
`components/integrations/`: `SourcesPanel` (источники), `SchedulePanel` (интервал + ручной синк),
`EmisUploadPanel` (файл/прогрузка), `SyncLogPanel` (журнал: шапка 12/700 uppercase, строки),
`CatalogImportPanel` (шаблон/дроп-зона/статистика), `IntegrationsWebView` (<120 строк) —
и только потом гнать diff до 0 не-данных.
